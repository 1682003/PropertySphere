const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/db/pool");

test("PostgreSQL schema enforces rental lifecycle integrity", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Create two independent organizations.
    const orgResult = await client.query(`
      INSERT INTO organizations (name)
      VALUES ('Assessment 03 Test Organization A'),
             ('Assessment 03 Test Organization B')
      RETURNING id, name
    `);

    const orgA = orgResult.rows[0].id;
    const orgB = orgResult.rows[1].id;

    // Create a user in organization A.
    const userResult = await client.query(
      `INSERT INTO users
       (organization_id, email, full_name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [orgA, `db-test-${Date.now()}@example.test`, "Test Owner", "owner"]
    );

    const ownerId = userResult.rows[0].id;

    // Create a property and unit in organization A.
    const propertyResult = await client.query(
      `INSERT INTO properties
       (organization_id, title, property_type, address_line, city)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [orgA, "Integration Test Property", "Apartment", "Test Road", "Indore"]
    );

    const propertyId = propertyResult.rows[0].id;

    const unitResult = await client.query(
      `INSERT INTO units
       (organization_id, property_id, unit_number, bedrooms)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [orgA, propertyId, "A-101", 2]
    );

    const unitId = unitResult.rows[0].id;

    // Verify a valid organization-scoped ownership relationship.
    await client.query(
      `INSERT INTO property_owners
       (organization_id, property_id, owner_user_id, ownership_percentage)
       VALUES ($1, $2, $3, 100)`,
      [orgA, propertyId, ownerId]
    );

    // Verify cross-organization ownership is rejected.
    await client.query("SAVEPOINT cross_org_check");

    let crossOrgRejected = false;

    try {
      await client.query(
        `INSERT INTO property_owners
         (organization_id, property_id, owner_user_id, ownership_percentage)
         VALUES ($1, $2, $3, 100)`,
        [orgB, propertyId, ownerId]
      );
    } catch (error) {
      crossOrgRejected = error.code === "23503";
    }

    await client.query("ROLLBACK TO SAVEPOINT cross_org_check");
    assert.equal(crossOrgRejected, true, "Cross-organization ownership must be rejected");

    // Insert the first active lease.
    await client.query(
      `INSERT INTO leases
       (organization_id, unit_id, start_date, end_date,
        monthly_rent, security_deposit, status)
       VALUES ($1, $2, DATE '2027-01-01', DATE '2027-12-31',
               18000, 36000, 'active')`,
      [orgA, unitId]
    );

    // An overlapping active lease must be rejected.
    await client.query("SAVEPOINT overlap_check");

    let overlapRejected = false;

    try {
      await client.query(
        `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
         VALUES ($1, $2, DATE '2027-06-01', DATE '2028-05-31',
                 19000, 38000, 'active')`,
        [orgA, unitId]
      );
    } catch (error) {
      overlapRejected = error.code === "23P01";
    }

    await client.query("ROLLBACK TO SAVEPOINT overlap_check");

    assert.equal(
      overlapRejected,
      true,
      "Overlapping active leases must be rejected by PostgreSQL"
    );

    // Adjacent half-open date ranges must be accepted.
    await client.query(
      `INSERT INTO leases
       (organization_id, unit_id, start_date, end_date,
        monthly_rent, security_deposit, status)
       VALUES ($1, $2, DATE '2027-12-31', DATE '2028-12-31',
               18500, 37000, 'active')`,
      [orgA, unitId]
    );

    const leaseCount = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM leases
       WHERE organization_id = $1 AND unit_id = $2`,
      [orgA, unitId]
    );

    assert.equal(leaseCount.rows[0].count, 2);

    // Verify a nonexistent unit cannot be referenced by a lease.
    await client.query("SAVEPOINT invalid_fk_check");

    let foreignKeyRejected = false;

    try {
      await client.query(
        `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
         VALUES ($1, gen_random_uuid(), DATE '2029-01-01',
                 DATE '2029-12-31', 10000, 10000, 'draft')`,
        [orgA]
      );
    } catch (error) {
      foreignKeyRejected = error.code === "23503";
    }

    await client.query("ROLLBACK TO SAVEPOINT invalid_fk_check");

    assert.equal(
      foreignKeyRejected,
      true,
      "A lease referencing a nonexistent unit must be rejected"
    );

    console.log("Verified: organization-scoped ownership");
    console.log("Verified: cross-organization ownership rejected");
    console.log("Verified: overlapping active lease rejected");
    console.log("Verified: adjacent lease date range accepted");
    console.log("Verified: invalid unit foreign key rejected");

    await client.query("ROLLBACK");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

test("PostgreSQL schema exposes required property management tables", async () => {
  const result = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
  `);

  const tables = new Set(result.rows.map(row => row.table_name));

  const required = [
    "organizations",
    "users",
    "properties",
    "property_owners",
    "units",
    "listings",
    "inquiries",
    "visits",
    "applications",
    "leases",
    "lease_occupants",
    "rent_schedules",
    "deposits",
    "payments",
    "maintenance_requests",
    "documents",
    "audit_events",
    "schema_migrations"
  ];

  for (const table of required) {
    assert.ok(tables.has(table), `Missing required table: ${table}`);
  }

  assert.equal(tables.size >= required.length, true);
});

test("PostgreSQL migration history contains initial schema migration", async () => {
  const result = await pool.query(
    `SELECT version
     FROM schema_migrations
     WHERE version = $1`,
    ["001_initial_property_schema.sql"]
  );

  assert.equal(result.rowCount, 1);
});

test("PostgreSQL lease overlap exclusion constraint exists", async () => {
  const result = await pool.query(
    `SELECT conname
     FROM pg_constraint
     WHERE conname = $1`,
    ["leases_no_overlapping_active_periods"]
  );

  assert.equal(result.rowCount, 1);
});