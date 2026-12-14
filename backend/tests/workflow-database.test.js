const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const pool = require("../src/db/pool");

async function createFixture(client) {
  const suffix = crypto.randomUUID();

  const organizations = await client.query(
    `INSERT INTO organizations (name)
     VALUES ($1), ($2)
     RETURNING id`,
    [`Workflow Org A ${suffix}`, `Workflow Org B ${suffix}`]
  );

  const orgA = organizations.rows[0].id;
  const orgB = organizations.rows[1].id;

  const users = await client.query(
    `INSERT INTO users (organization_id, email, full_name, role)
     VALUES
       ($1, $3, 'Workflow Owner', 'owner'),
       ($1, $4, 'Workflow Tenant', 'tenant'),
       ($2, $5, 'Other Organization User', 'owner')
     RETURNING id, organization_id`,
    [
      orgA,
      orgB,
      `owner-${suffix}@example.test`,
      `tenant-${suffix}@example.test`,
      `other-${suffix}@example.test`
    ]
  );

  const ownerId = users.rows[0].id;
  const tenantId = users.rows[1].id;
  const otherUserId = users.rows[2].id;

  const properties = await client.query(
    `INSERT INTO properties
       (organization_id, title, property_type, address_line, city)
     VALUES
       ($1, 'Workflow Property A', 'Apartment', 'Test Road A', 'Indore'),
       ($2, 'Workflow Property B', 'Apartment', 'Test Road B', 'Bhopal')
     RETURNING id, organization_id`,
    [orgA, orgB]
  );

  const propertyA = properties.rows[0].id;
  const propertyB = properties.rows[1].id;

  const units = await client.query(
    `INSERT INTO units
       (organization_id, property_id, unit_number, bedrooms)
     VALUES
       ($1, $2, 'WF-A-101', 2),
       ($3, $4, 'WF-B-101', 2)
     RETURNING id, organization_id`,
    [orgA, propertyA, orgB, propertyB]
  );

  const unitA = units.rows[0].id;
  const unitB = units.rows[1].id;

  const listings = await client.query(
    `INSERT INTO listings
       (organization_id, property_id, unit_id, listing_type, asking_price, status)
     VALUES
       ($1, $2, $3, 'rent', 18000, 'published'),
       ($4, $5, $6, 'rent', 22000, 'published')
     RETURNING id, organization_id`,
    [orgA, propertyA, unitA, orgB, propertyB, unitB]
  );

  return {
    orgA,
    orgB,
    ownerId,
    tenantId,
    otherUserId,
    propertyA,
    propertyB,
    unitA,
    unitB,
    listingA: listings.rows[0].id,
    listingB: listings.rows[1].id
  };
}

async function withTransaction(callback) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await callback(client);
  } finally {
    try {
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
}

async function expectForeignKeyViolation(client, savepoint, query, values) {
  await client.query(`SAVEPOINT ${savepoint}`);

  let errorCode = null;

  try {
    await client.query(query, values);
  } catch (error) {
    errorCode = error.code;
  }

  await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  await client.query(`RELEASE SAVEPOINT ${savepoint}`);

  assert.equal(
    errorCode,
    "23503",
    `Expected foreign key violation for ${savepoint}, got ${errorCode}`
  );
}

test("workflow database: valid application, lease, rent, deposit and payments", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const application = await client.query(
      `INSERT INTO applications
         (organization_id, listing_id, applicant_user_id, applicant_name, status)
       VALUES ($1, $2, $3, 'Workflow Tenant', 'approved')
       RETURNING id`,
      [f.orgA, f.listingA, f.tenantId]
    );

    const lease = await client.query(
      `INSERT INTO leases
         (organization_id, unit_id, application_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES ($1, $2, $3, DATE '2027-01-01', DATE '2028-01-01',
               18000, 36000, 'active')
       RETURNING id`,
      [f.orgA, f.unitA, application.rows[0].id]
    );

    const leaseId = lease.rows[0].id;

    const schedule = await client.query(
      `INSERT INTO rent_schedules
         (organization_id, lease_id, due_date, amount_due, amount_paid, status)
       VALUES ($1, $2, DATE '2027-02-01', 18000, 0, 'pending')
       RETURNING id`,
      [f.orgA, leaseId]
    );

    const scheduleId = schedule.rows[0].id;

    const deposit = await client.query(
      `INSERT INTO deposits
         (organization_id, lease_id, amount, status)
       VALUES ($1, $2, 36000, 'pending')
       RETURNING id`,
      [f.orgA, leaseId]
    );

    const depositId = deposit.rows[0].id;

    await client.query(
      `INSERT INTO payments
         (organization_id, lease_id, rent_schedule_id, amount,
          currency, external_reference, status, paid_at)
       VALUES ($1, $2, $3, 10000, 'INR', $4, 'paid', NOW())`,
      [f.orgA, leaseId, scheduleId, `rent-${crypto.randomUUID()}`]
    );

    await client.query(
      `UPDATE rent_schedules
       SET amount_paid = 10000, status = 'partial'
       WHERE organization_id = $1 AND lease_id = $2 AND id = $3`,
      [f.orgA, leaseId, scheduleId]
    );

    await client.query(
      `INSERT INTO payments
         (organization_id, lease_id, deposit_id, amount,
          currency, external_reference, status, paid_at)
       VALUES ($1, $2, $3, 36000, 'INR', $4, 'paid', NOW())`,
      [f.orgA, leaseId, depositId, `deposit-${crypto.randomUUID()}`]
    );

    await client.query(
      `UPDATE deposits
       SET status = 'received', received_at = NOW()
       WHERE organization_id = $1 AND lease_id = $2 AND id = $3`,
      [f.orgA, leaseId, depositId]
    );

    const result = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM applications WHERE id = $1) AS applications,
         (SELECT COUNT(*)::int FROM leases WHERE id = $2) AS leases,
         (SELECT COUNT(*)::int FROM rent_schedules WHERE id = $3) AS schedules,
         (SELECT COUNT(*)::int FROM deposits WHERE id = $4) AS deposits,
         (SELECT COUNT(*)::int FROM payments WHERE lease_id = $2) AS payments`,
      [application.rows[0].id, leaseId, scheduleId, depositId]
    );

    assert.equal(result.rows[0].applications, 1);
    assert.equal(result.rows[0].leases, 1);
    assert.equal(result.rows[0].schedules, 1);
    assert.equal(result.rows[0].deposits, 1);
    assert.equal(result.rows[0].payments, 2);

    const paidSchedule = await client.query(
      `SELECT amount_due, amount_paid, status
       FROM rent_schedules WHERE id = $1`,
      [scheduleId]
    );

    assert.equal(Number(paidSchedule.rows[0].amount_due), 18000);
    assert.equal(Number(paidSchedule.rows[0].amount_paid), 10000);
    assert.equal(paidSchedule.rows[0].status, "partial");

    const paidDeposit = await client.query(
      `SELECT status FROM deposits WHERE id = $1`,
      [depositId]
    );

    assert.equal(paidDeposit.rows[0].status, "received");
  });
});

test("workflow database: application cannot reference another organization's listing", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    await expectForeignKeyViolation(
      client,
      "cross_org_application",
      `INSERT INTO applications
         (organization_id, listing_id, applicant_user_id, applicant_name)
       VALUES ($1, $2, $3, 'Cross Org Applicant')`,
      [f.orgA, f.listingB, f.tenantId]
    );
  });
});

test("workflow database: lease cannot reference another organization's application", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const application = await client.query(
      `INSERT INTO applications
         (organization_id, listing_id, applicant_user_id, applicant_name, status)
       VALUES ($1, $2, $3, 'Other Tenant', 'approved')
       RETURNING id`,
      [f.orgB, f.listingB, f.otherUserId]
    );

    await expectForeignKeyViolation(
      client,
      "cross_org_lease_application",
      `INSERT INTO leases
         (organization_id, unit_id, application_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES ($1, $2, $3, DATE '2027-01-01', DATE '2028-01-01',
               18000, 36000, 'draft')`,
      [f.orgA, f.unitA, application.rows[0].id]
    );
  });
});

test("workflow database: rent schedules and deposits cannot reference another organization's lease", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const lease = await client.query(
      `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES ($1, $2, DATE '2027-01-01', DATE '2028-01-01',
               18000, 36000, 'draft')
       RETURNING id`,
      [f.orgB, f.unitB]
    );

    const leaseId = lease.rows[0].id;

    await expectForeignKeyViolation(
      client,
      "cross_org_schedule",
      `INSERT INTO rent_schedules
         (organization_id, lease_id, due_date, amount_due)
       VALUES ($1, $2, DATE '2027-02-01', 18000)`,
      [f.orgA, leaseId]
    );

    await expectForeignKeyViolation(
      client,
      "cross_org_deposit",
      `INSERT INTO deposits (organization_id, lease_id, amount)
       VALUES ($1, $2, 36000)`,
      [f.orgA, leaseId]
    );
  });
});

test("workflow database: payment cannot reference another organization's lease", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const lease = await client.query(
      `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES ($1, $2, DATE '2027-01-01', DATE '2028-01-01',
               18000, 36000, 'draft')
       RETURNING id`,
      [f.orgB, f.unitB]
    );

    const schedule = await client.query(
      `INSERT INTO rent_schedules
         (organization_id, lease_id, due_date, amount_due)
       VALUES ($1, $2, DATE '2027-02-01', 18000)
       RETURNING id`,
      [f.orgB, lease.rows[0].id]
    );

    await expectForeignKeyViolation(
      client,
      "cross_org_payment_lease",
      `INSERT INTO payments
         (organization_id, lease_id, rent_schedule_id, amount)
       VALUES ($1, $2, $3, 18000)`,
      [f.orgA, lease.rows[0].id, schedule.rows[0].id]
    );
  });
});

test("workflow database: payment cannot attach another lease's rent schedule", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const leases = await client.query(
      `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES
         ($1, $2, DATE '2027-01-01', DATE '2028-01-01', 18000, 36000, 'draft'),
         ($1, $3, DATE '2027-01-01', DATE '2028-01-01', 19000, 38000, 'draft')
       RETURNING id`,
      [f.orgA, f.unitA, f.unitA]
    );

    const leaseA = leases.rows[0].id;
    const leaseB = leases.rows[1].id;

    const schedule = await client.query(
      `INSERT INTO rent_schedules
         (organization_id, lease_id, due_date, amount_due)
       VALUES ($1, $2, DATE '2027-02-01', 19000)
       RETURNING id`,
      [f.orgA, leaseB]
    );

    await expectForeignKeyViolation(
      client,
      "wrong_lease_schedule",
      `INSERT INTO payments
         (organization_id, lease_id, rent_schedule_id, amount)
       VALUES ($1, $2, $3, 18000)`,
      [f.orgA, leaseA, schedule.rows[0].id]
    );
  });
});

test("workflow database: payment must reference exactly one payment target", async () => {
  await withTransaction(async (client) => {
    const f = await createFixture(client);

    const lease = await client.query(
      `INSERT INTO leases
         (organization_id, unit_id, start_date, end_date,
          monthly_rent, security_deposit, status)
       VALUES ($1, $2, DATE '2027-01-01', DATE '2028-01-01',
               18000, 36000, 'draft')
       RETURNING id`,
      [f.orgA, f.unitA]
    );

    const leaseId = lease.rows[0].id;

    const schedule = await client.query(
      `INSERT INTO rent_schedules
         (organization_id, lease_id, due_date, amount_due)
       VALUES ($1, $2, DATE '2027-02-01', 18000)
       RETURNING id`,
      [f.orgA, leaseId]
    );

    const deposit = await client.query(
      `INSERT INTO deposits (organization_id, lease_id, amount)
       VALUES ($1, $2, 36000)
       RETURNING id`,
      [f.orgA, leaseId]
    );

    await client.query("SAVEPOINT both_targets");

    let bothRejected = false;

    try {
      await client.query(
        `INSERT INTO payments
           (organization_id, lease_id, rent_schedule_id, deposit_id, amount)
         VALUES ($1, $2, $3, $4, 1000)`,
        [f.orgA, leaseId, schedule.rows[0].id, deposit.rows[0].id]
      );
    } catch (error) {
      bothRejected = error.code === "23514";
    }

    await client.query("ROLLBACK TO SAVEPOINT both_targets");
    await client.query("RELEASE SAVEPOINT both_targets");

    assert.equal(bothRejected, true);

    await client.query("SAVEPOINT no_target");

    let noTargetRejected = false;

    try {
      await client.query(
        `INSERT INTO payments (organization_id, lease_id, amount)
         VALUES ($1, $2, 1000)`,
        [f.orgA, leaseId]
      );
    } catch (error) {
      noTargetRejected = error.code === "23514";
    }

    await client.query("ROLLBACK TO SAVEPOINT no_target");
    await client.query("RELEASE SAVEPOINT no_target");

    assert.equal(noTargetRejected, true);
  });
});