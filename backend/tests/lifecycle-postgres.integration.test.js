const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { app } = require("../src/app");
const pool = require("../src/db/pool");

test("PostgreSQL lifecycle HTTP flow: authorization, approval, lease, payments and ledger", async () => {
  const suffix = crypto.randomUUID();
  const password = "PropertySphere-Lifecycle-Test-2026!";
  const emails = {
    owner: `life-owner-${suffix}@example.test`,
    tenant: `life-tenant-${suffix}@example.test`,
    outsider: `life-outsider-${suffix}@example.test`
  };

  let orgId;
  let ownerId;
  let tenantId;
  let outsiderId;
  let propertyId;
  let unitId;
  let listingId;
  let applicationId;
  let leaseId;
  let ownerToken;
  let tenantToken;
  let outsiderToken;

  try {
    const org = await pool.query(
      "INSERT INTO organizations(name) VALUES($1) RETURNING id",
      [`Lifecycle Integration ${suffix}`]
    );
    orgId = org.rows[0].id;

    const passwordHash = await bcrypt.hash(password, 10);
    const users = await pool.query(
      `INSERT INTO users
        (organization_id,email,full_name,role,password_hash)
       VALUES
        ($1,$2,'Lifecycle Owner','property_owner',$5),
        ($1,$3,'Lifecycle Tenant','active_tenant',$5),
        ($1,$4,'Lifecycle Outsider','property_owner',$5)
       RETURNING id,email,role`,
      [orgId, emails.owner, emails.tenant, emails.outsider, passwordHash]
    );

    ownerId = users.rows[0].id;
    tenantId = users.rows[1].id;
    outsiderId = users.rows[2].id;

    const property = await pool.query(
      `INSERT INTO properties
        (organization_id,title,property_type,address_line,city)
       VALUES($1,'Lifecycle Test Property','Apartment','Integration Road','Indore')
       RETURNING id`,
      [orgId]
    );
    propertyId = property.rows[0].id;

    await pool.query(
      `INSERT INTO property_owners(organization_id,property_id,owner_user_id)
       VALUES($1,$2,$3)`,
      [orgId, propertyId, ownerId]
    );

    const unit = await pool.query(
      `INSERT INTO units(organization_id,property_id,unit_number,bedrooms)
       VALUES($1,$2,$3,2) RETURNING id`,
      [orgId, propertyId, `LIFE-${suffix.slice(0,8)}`]
    );
    unitId = unit.rows[0].id;

    const listing = await pool.query(
      `INSERT INTO listings
        (organization_id,property_id,unit_id,listing_type,asking_price,status)
       VALUES($1,$2,$3,'rent',18000,'published')
       RETURNING id`,
      [orgId, propertyId, unitId]
    );
    listingId = listing.rows[0].id;

    const application = await pool.query(
      `INSERT INTO applications
        (organization_id,listing_id,applicant_user_id,applicant_name,status)
       VALUES($1,$2,$3,'Lifecycle Tenant','submitted')
       RETURNING id`,
      [orgId, listingId, tenantId]
    );
    applicationId = application.rows[0].id;

    const login = async (email) => {
      const response = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response.body.data.accessToken;
    };

    ownerToken = await login(emails.owner);
    tenantToken = await login(emails.tenant);
    outsiderToken = await login(emails.outsider);

    // Outsider must not review an application for an unassigned property.
    const deniedReview = await request(app)
      .post(`/api/v1/lifecycle/applications/${applicationId}/review`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({ decision: "approved" });

    assert.equal(deniedReview.status, 403);

    // Owner approves the application.
    const review = await request(app)
      .post(`/api/v1/lifecycle/applications/${applicationId}/review`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ decision: "approved" });

    assert.equal(review.status, 200, JSON.stringify(review.body));
    assert.equal(review.body.data.status, "approved");

    // Activate lease and create monthly rent schedules.
    const leaseResponse = await request(app)
      .post("/api/v1/lifecycle/leases")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        applicationId,
        unitId,
        startDate: "2027-01-01",
        endDate: "2027-04-01",
        monthlyRent: 18000,
        securityDeposit: 36000
      });

    assert.equal(leaseResponse.status, 201, JSON.stringify(leaseResponse.body));
    assert.equal(leaseResponse.body.data.status, "active");
    assert.equal(leaseResponse.body.data.rentSchedulesCreated, 3);
    leaseId = leaseResponse.body.data.id;

    const schedules = await pool.query(
      `SELECT id,due_date,amount_due,amount_paid,status
       FROM rent_schedules
       WHERE organization_id=$1 AND lease_id=$2
       ORDER BY due_date`,
      [orgId, leaseId]
    );

    assert.equal(schedules.rowCount, 3);
    assert.equal(Number(schedules.rows[0].amount_due), 18000);

    const scheduleId = schedules.rows[0].id;

    // Tenant can read their own ledger.
    const tenantLedger = await request(app)
      .get(`/api/v1/lifecycle/leases/${leaseId}/ledger`)
      .set("Authorization", `Bearer ${tenantToken}`);

    assert.equal(tenantLedger.status, 200, JSON.stringify(tenantLedger.body));
    assert.equal(tenantLedger.body.data.schedules.length, 3);

    // Unrelated owner cannot read the lease.
    const deniedLedger = await request(app)
      .get(`/api/v1/lifecycle/leases/${leaseId}/ledger`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    assert.equal(deniedLedger.status, 403);

    // First partial rent payment.
    const paymentPayload = {
      rentScheduleId: scheduleId,
      amount: 5000,
      method: "integration-test"
    };

    const firstPayment = await request(app)
      .post(`/api/v1/lifecycle/leases/${leaseId}/rent-payments`)
      .set("Authorization", `Bearer ${tenantToken}`)
      .set("Idempotency-Key", `life-${suffix}`)
      .send(paymentPayload);

    assert.equal(firstPayment.status, 201, JSON.stringify(firstPayment.body));
    assert.equal(Number(firstPayment.body.remainingBalance), 13000);

    // Same key and same payload must replay without a second payment.
    const replay = await request(app)
      .post(`/api/v1/lifecycle/leases/${leaseId}/rent-payments`)
      .set("Authorization", `Bearer ${tenantToken}`)
      .set("Idempotency-Key", `life-${suffix}`)
      .send(paymentPayload);

    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.idempotentReplay, true);

    // Same key with different amount must conflict.
    const conflict = await request(app)
      .post(`/api/v1/lifecycle/leases/${leaseId}/rent-payments`)
      .set("Authorization", `Bearer ${tenantToken}`)
      .set("Idempotency-Key", `life-${suffix}`)
      .send({ ...paymentPayload, amount: 6000 });

    assert.equal(conflict.status, 409);

    // Payment above outstanding balance must be rejected.
    const overpayment = await request(app)
      .post(`/api/v1/lifecycle/leases/${leaseId}/rent-payments`)
      .set("Authorization", `Bearer ${tenantToken}`)
      .set("Idempotency-Key", `over-${suffix}`)
      .send({ rentScheduleId: scheduleId, amount: 18000 });

    assert.equal(overpayment.status, 422);

    const finalLedger = await request(app)
      .get(`/api/v1/lifecycle/leases/${leaseId}/ledger`)
      .set("Authorization", `Bearer ${tenantToken}`);

    assert.equal(finalLedger.status, 200);
    assert.equal(finalLedger.body.data.payments.length, 1);
    assert.equal(Number(finalLedger.body.data.schedules[0].amount_paid), 5000);

    const unitState = await pool.query(
      "SELECT status FROM units WHERE organization_id=$1 AND id=$2",
      [orgId, unitId]
    );
    assert.equal(unitState.rows[0].status, "occupied");

    console.log("Lifecycle PostgreSQL HTTP integration flow passed.");
  } finally {
    if (orgId) {
      await pool.query("DELETE FROM payments WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM rent_schedules WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM deposits WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM leases WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM applications WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM listings WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM property_assignments WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM property_owners WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM units WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM properties WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM refresh_tokens WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM authorization_events WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM users WHERE organization_id=$1", [orgId]);
      await pool.query("DELETE FROM organizations WHERE id=$1", [orgId]);
    }
  }
});
