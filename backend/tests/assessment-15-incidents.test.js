"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  RentalLifecycleEngine,
  LifecycleError
} = require("../src/lifecycle/rental-lifecycle");

const integration = require("../src/integrations/integration-service");
const { hasActiveLeaseConflict } = require("../src/routes/resource-router");

function approvedApplication(engine, unitId = "UNIT-A15", applicant = "TENANT-A15") {
  const inquiry = engine.createInquiry({
    organizationId: "ORG-A15",
    propertyId: "PROPERTY-A15",
    unitId,
    applicantUserId: applicant
  });

  const application = engine.createApplication({ inquiryId: inquiry.id });
  engine.reviewApplication(application.id, "BROKER-A15");
  return engine.approveApplication(application.id, "OWNER-A15");
}

function activeLease(engine, unitId = "UNIT-A15") {
  const application = approvedApplication(engine, unitId);
  const draft = engine.createLease({
    applicationId: application.id,
    startDate: "2027-01-01",
    endDate: "2027-04-01",
    monthlyRent: 25000,
    securityDeposit: 50000
  });
  return engine.activateLease(draft.id, "OWNER-A15");
}

function identity(userId, role = "administrator", organizationId = "ORG-A15") {
  return { auth: { userId, role, organizationId } };
}

test("A15 incident 1: availability cannot be restored while an active unit lease exists", () => {
  const store = require("../src/data/store");
  store.resetForTests();

  store.create("units", {
    id: "UNIT-AVAIL-A15",
    propertyId: "PS-1001",
    unitNumber: "A-15",
    status: "Occupied",
    organizationId: "ORG-A15"
  });

  store.create("leases", {
    id: "LEASE-AVAIL-A15",
    unitId: "UNIT-AVAIL-A15",
    status: "Active",
    organizationId: "ORG-A15"
  });

  assert.equal(
    hasActiveLeaseConflict("units", {
      id: "UNIT-AVAIL-A15",
      propertyId: "PS-1001"
    }, "Available"),
    true
  );

  assert.equal(
    hasActiveLeaseConflict("units", {
      id: "UNIT-AVAIL-A15",
      propertyId: "PS-1001"
    }, "Maintenance"),
    false
  );

  store.resetForTests();
});

test("A15 incident 1: property cannot be marked available while a child unit is actively leased", () => {
  const store = require("../src/data/store");
  store.resetForTests();

  const unit = store.create("units", {
    propertyId: "PS-1001",
    unitNumber: "P-15",
    status: "Occupied",
    organizationId: "ORG-A15"
  });

  store.create("leases", {
    unitId: unit.id,
    status: "Active",
    organizationId: "ORG-A15"
  });

  assert.equal(
    hasActiveLeaseConflict("properties", { id: "PS-1001" }, "Available"),
    true
  );

  store.resetForTests();
});

test("A15 incident 2: duplicate application conversion is rejected without creating another record", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-A15",
    propertyId: "PROPERTY-A15",
    unitId: "UNIT-DUP-A15",
    applicantUserId: "TENANT-DUP-A15"
  });

  const first = engine.createApplication({ inquiryId: inquiry.id });
  const before = engine.applications.size;
  const auditBeforeDuplicateAttempt = engine.getAuditEvents().length;

  assert.throws(
    () => engine.createApplication({ inquiryId: inquiry.id }),
    error => error instanceof LifecycleError &&
      error.code === "INVALID_TRANSITION"
  );

  assert.equal(engine.applications.size, before);
  assert.equal(engine.applications.has(first.id), true);
  assert.equal(
    engine.getAuditEvents().length,
    auditBeforeDuplicateAttempt
  );
});

test("A15 incident 3: payment overrun leaves rent ledger unchanged", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);

  const schedules = engine.rentSchedules.get(lease.id);
  assert.ok(schedules.length > 0);

  const installment = schedules[0];
  const before = { ...installment };
  const auditBefore = engine.getAuditEvents().length;

  assert.throws(
    () => engine.recordRentPayment(
      lease.id,
      installment.id,
      installment.amountDue + 1,
      "A15-OVERPAYMENT-REFERENCE"
    ),
    error => error instanceof LifecycleError &&
      error.code === "OVERPAYMENT"
  );

  assert.deepEqual(installment, before);
  assert.equal(engine.getAuditEvents().length, auditBefore);
});

test("A15 incident 3: duplicate full installment payment is rejected", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);
  const installment = engine.rentSchedules.get(lease.id)[0];

  engine.recordRentPayment(
    lease.id,
    installment.id,
    installment.amountDue,
    "A15-VALID-PAYMENT"
  );

  const paidSnapshot = { ...installment };

  assert.throws(
    () => engine.recordRentPayment(
      lease.id,
      installment.id,
      installment.amountDue,
      "A15-DUPLICATE-PAYMENT"
    ),
    error => error instanceof LifecycleError &&
      error.code === "DUPLICATE_PAYMENT"
  );

  assert.deepEqual(installment, paidSnapshot);
});

test("A15 incident 4: same-organization document cannot be read by a different non-admin user", () => {
  integration.resetIntegrationState();

  const uploader = identity("DOCUMENT-UPLOADER-A15", "property_owner");
  const otherUser = identity("UNRELATED-USER-A15", "active_tenant");

  const created = integration.createObject(
    uploader,
    {
      filename: "private-lease-a15.pdf",
      mimeType: "application/pdf",
      contentBase64: Buffer.from("synthetic lease document").toString("base64")
    }
  );

  assert.ok(created.id);

  assert.equal(
    integration.getObject(otherUser, created.id),
    null
  );

  assert.ok(
    integration.getObject(uploader, created.id)
  );

  assert.ok(
    integration.getObject(
      identity("ADMIN-A15", "administrator"),
      created.id
    )
  );
});

test("A15 incident 4: document from another organization remains inaccessible", () => {
  integration.resetIntegrationState();

  const created = integration.createObject(
    identity("UPLOADER-ORG-A15", "property_owner", "ORG-A15"),
    {
      filename: "org-private-a15.pdf",
      mimeType: "application/pdf",
      contentBase64: Buffer.from("synthetic organization document").toString("base64")
    }
  );

  assert.equal(
    integration.getObject(
      identity("ADMIN-OTHER-A15", "administrator", "ORG-OTHER-A15"),
      created.id
    ),
    null
  );
});

test("A15 incident 5: failed lease activation does not mutate draft lease or rent ledger", () => {
  const engine = new RentalLifecycleEngine();
  const application = approvedApplication(engine, "UNIT-FAIL-A15");

  const draft = engine.createLease({
    applicationId: application.id,
    startDate: "2027-01-01",
    endDate: "2027-04-01",
    monthlyRent: 22000,
    securityDeposit: 44000
  });

  // Simulate a stale/invalidated approval discovered at activation time.
  // This deliberately injects an invalid application state to exercise
  // the activation guard without bypassing the public lifecycle API.
  const storedApplication = engine.applications.get(application.id);
  storedApplication.status = "rejected";

  const before = { ...draft };
  const rentSchedulesBefore = engine.rentSchedules.size;
  const auditBefore = engine.getAuditEvents().length;

  assert.throws(
    () => engine.activateLease(draft.id, "OWNER-A15"),
    error => error instanceof LifecycleError &&
      error.code === "APPLICATION_NOT_APPROVED"
  );

  assert.deepEqual(draft, before);
  assert.equal(engine.rentSchedules.size, rentSchedulesBefore);
  assert.equal(engine.getAuditEvents().length, auditBefore);
});

test("A15 incident 5: overlapping lease activation is rejected without partial activation", () => {
  const engine = new RentalLifecycleEngine();

  const firstApplication = approvedApplication(
    engine,
    "UNIT-OVERLAP-A15",
    "TENANT-FIRST-A15"
  );

  const secondApplication = approvedApplication(
    engine,
    "UNIT-OVERLAP-A15",
    "TENANT-SECOND-A15"
  );

  const firstDraft = engine.createLease({
    applicationId: firstApplication.id,
    startDate: "2027-01-01",
    endDate: "2027-04-01",
    monthlyRent: 22000,
    securityDeposit: 44000
  });

  const secondDraft = engine.createLease({
    applicationId: secondApplication.id,
    startDate: "2027-02-01",
    endDate: "2027-05-01",
    monthlyRent: 24000,
    securityDeposit: 48000
  });

  engine.activateLease(firstDraft.id, "OWNER-A15");

  const before = { ...secondDraft };
  const rentSchedulesBefore = engine.rentSchedules.size;
  const auditBefore = engine.getAuditEvents().length;

  assert.throws(
    () => engine.activateLease(secondDraft.id, "OWNER-A15"),
    error => error instanceof LifecycleError &&
      error.code === "LEASE_OVERLAP"
  );

  assert.deepEqual(secondDraft, before);
  assert.equal(engine.rentSchedules.size, rentSchedulesBefore);
  assert.equal(engine.getAuditEvents().length, auditBefore);
});
test("A15 incident 5: lease dates reject invalid or zero-length intervals", () => {
  const engine = new RentalLifecycleEngine();
  const application = approvedApplication(engine, "UNIT-DATE-A15");

  assert.throws(
    () => engine.createLease({
      applicationId: application.id,
      startDate: "2027-04-01",
      endDate: "2027-04-01",
      monthlyRent: 20000,
      securityDeposit: 0
    }),
    LifecycleError
  );
});


test("A15 incident 1: authenticated PATCH endpoint rejects restoring property availability during an active child-unit lease", async () => {
  const request = require("supertest");
  const jwt = require("jsonwebtoken");
  const { app } = require("../src/app");
  const store = require("../src/data/store");

  const organizationId = "ORG-A15-HTTP";
  const administratorId = "ADMIN-A15-HTTP";

  store.resetForTests();

  const property = store.findById("properties", "PS-1001");

  store.update("properties", property.id, {
    ...property,
    organizationId,
    ownerUserId: administratorId
  });

  const unit = store.create("units", {
    organizationId,
    propertyId: property.id,
    status: "Rented"
  });

  store.create("leases", {
    organizationId,
    unitId: unit.id,
    status: "active"
  });

  const accessToken = jwt.sign(
    {
      sub: administratorId,
      organizationId,
      role: "administrator",
      email: "a15-admin@example.test"
    },
    process.env.JWT_ACCESS_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "5m",
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE
    }
  );

  const response = await request(app)
    .patch(`/api/v1/properties/${property.id}`)
    .set("Authorization", `Bearer ${accessToken}`)
    .send({ status: "Available" });

  assert.equal(response.status, 409);
  assert.equal(
    response.body.error.code,
    "ACTIVE_LEASE_AVAILABILITY_CONFLICT"
  );

  const unchangedProperty = store.findById("properties", property.id);

  assert.equal(unchangedProperty.status, "Available");
  assert.equal(unchangedProperty.organizationId, organizationId);
});
