"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  RentalLifecycleEngine,
  LifecycleError,
  APPLICATION_STATES,
  LEASE_STATES,
  MAINTENANCE_STATES,
  addMonths,
  dateRangesOverlap
} = require("../src/lifecycle/rental-lifecycle");

function approvedApplication(engine, unitId = "UNIT-1", applicant = "TENANT-1") {
  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "PROPERTY-1",
    unitId,
    applicantUserId: applicant
  });

  const application = engine.createApplication({
    inquiryId: inquiry.id
  });

  engine.reviewApplication(application.id, "BROKER-1");
  return engine.approveApplication(application.id, "OWNER-1");
}

function activeLease(engine, unitId = "UNIT-1", applicant = "TENANT-1", dates = {}) {
  const application = approvedApplication(engine, unitId, applicant);

  const lease = engine.createLease({
    applicationId: application.id,
    startDate: dates.startDate || "2027-01-01",
    endDate: dates.endDate || "2027-04-01",
    monthlyRent: dates.monthlyRent || 20000,
    securityDeposit: 40000
  });

  return engine.activateLease(lease.id, "OWNER-1");
}

test("inquiry can be created", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    applicantUserId: "T-1"
  });

  assert.equal(inquiry.status, "new");
});

test("application follows submitted, review and approval transitions", () => {
  const engine = new RentalLifecycleEngine();
  const approved = approvedApplication(engine);

  assert.equal(approved.status, APPLICATION_STATES.APPROVED);
});

test("application cannot be approved without review", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    applicantUserId: "T-1"
  });

  const application = engine.createApplication({ inquiryId: inquiry.id });

  assert.throws(
    () => engine.approveApplication(application.id, "OWNER-1"),
    LifecycleError
  );
});

test("duplicate application conversion is rejected", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    applicantUserId: "T-1"
  });

  engine.createApplication({ inquiryId: inquiry.id });

  assert.throws(
    () => engine.createApplication({ inquiryId: inquiry.id }),
    /already been converted/
  );
});

test("lease creation requires approved application", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    applicantUserId: "T-1"
  });

  const application = engine.createApplication({ inquiryId: inquiry.id });

  assert.throws(
    () => engine.createLease({
      applicationId: application.id,
      startDate: "2027-01-01",
      endDate: "2027-02-01",
      monthlyRent: 10000
    }),
    /Only approved applications/
  );
});

test("lease activation creates monthly rent installments", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);

  assert.equal(lease.status, LEASE_STATES.ACTIVE);

  const schedule = engine.rentSchedules.get(lease.id);

  assert.equal(schedule.length, 3);
  assert.deepEqual(
    schedule.map(item => item.dueDate),
    ["2027-01-01", "2027-02-01", "2027-03-01"]
  );
});

test("overlapping active lease for same unit is rejected", () => {
  const engine = new RentalLifecycleEngine();

  activeLease(engine, "UNIT-1", "TENANT-1");

  const application = approvedApplication(engine, "UNIT-1", "TENANT-2");

  assert.throws(
    () => engine.createLease({
      applicationId: application.id,
      startDate: "2027-03-01",
      endDate: "2027-05-01",
      monthlyRent: 22000
    }),
    error => error.code === "LEASE_OVERLAP"
  );
});

test("adjacent leases are permitted", () => {
  const engine = new RentalLifecycleEngine();

  activeLease(engine, "UNIT-1", "TENANT-1", {
    startDate: "2027-01-01",
    endDate: "2027-04-01"
  });

  const application = approvedApplication(engine, "UNIT-1", "TENANT-2");

  const nextLease = engine.createLease({
    applicationId: application.id,
    startDate: "2027-04-01",
    endDate: "2027-07-01",
    monthlyRent: 22000
  });

  assert.equal(nextLease.status, LEASE_STATES.DRAFT);
});

test("rent payment updates installment balance", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);
  const installment = engine.rentSchedules.get(lease.id)[0];

  const result = engine.recordRentPayment(
    lease.id,
    installment.id,
    20000,
    "PAYMENT-001"
  );

  assert.equal(result.status, "paid");
  assert.equal(result.amountPaid, 20000);
});

test("partial rent payment is tracked", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);
  const installment = engine.rentSchedules.get(lease.id)[0];

  const result = engine.recordRentPayment(
    lease.id,
    installment.id,
    5000,
    "PAYMENT-PARTIAL"
  );

  assert.equal(result.status, "partially_paid");
  assert.equal(result.amountPaid, 5000);
});

test("overpayment is rejected", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);
  const installment = engine.rentSchedules.get(lease.id)[0];

  assert.throws(
    () => engine.recordRentPayment(
      lease.id,
      installment.id,
      25000,
      "PAYMENT-OVER"
    ),
    error => error.code === "OVERPAYMENT"
  );
});

test("overdue rent includes outstanding amount and days overdue", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);

  const overdue = engine.getOverdueRent("2027-02-10");

  assert.equal(overdue.length, 2);

  assert.equal(overdue[0].dueDate, "2027-01-01");
  assert.equal(overdue[0].outstandingAmount, 20000);
  assert.equal(overdue[0].daysOverdue, 40);
  assert.equal(overdue[0].leaseId, lease.id);

  assert.equal(overdue[1].dueDate, "2027-02-01");
  assert.equal(overdue[1].outstandingAmount, 20000);
  assert.equal(overdue[1].daysOverdue, 9);
  assert.equal(overdue[1].leaseId, lease.id);
});

test("lease renewal extends term and adds rent schedule installments", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);

  const renewed = engine.renewLease(lease.id, {
    newEndDate: "2027-06-01",
    monthlyRent: 22000
  });

  assert.equal(renewed.endDate, "2027-06-01");
  assert.equal(renewed.monthlyRent, 22000);
  assert.equal(engine.rentSchedules.get(lease.id).length, 5);
});

test("lease expiration changes active lease state", () => {
  const engine = new RentalLifecycleEngine();
  const lease = activeLease(engine);

  const expired = engine.expireLeases("2027-04-01");

  assert.ok(expired.includes(lease.id));
  assert.equal(engine.leases.get(lease.id).status, LEASE_STATES.EXPIRED);
});

test("maintenance request can be assigned and progressed", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    reportedBy: "TENANT-1",
    description: "Water leakage",
    priority: "high"
  });

  const assigned = engine.assignMaintenance(request.id, "FACILITY-1");
  assert.equal(assigned.status, MAINTENANCE_STATES.ASSIGNED);

  const started = engine.updateMaintenanceStatus(
    request.id,
    MAINTENANCE_STATES.IN_PROGRESS,
    "FACILITY-1"
  );

  assert.equal(started.status, MAINTENANCE_STATES.IN_PROGRESS);

  const resolved = engine.updateMaintenanceStatus(
    request.id,
    MAINTENANCE_STATES.RESOLVED,
    "FACILITY-1"
  );

  assert.equal(resolved.status, MAINTENANCE_STATES.RESOLVED);
});

test("invalid maintenance transition is rejected", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    reportedBy: "TENANT-1",
    description: "Broken window"
  });

  assert.throws(
    () => engine.updateMaintenanceStatus(
      request.id,
      MAINTENANCE_STATES.CLOSED,
      "FACILITY-1"
    ),
    LifecycleError
  );
});

test("date helpers handle month end and half-open intervals", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");

  assert.equal(
    dateRangesOverlap(
      "2027-01-01",
      "2027-04-01",
      "2027-04-01",
      "2027-07-01"
    ),
    false
  );
});

test("lifecycle audit events are recorded", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = engine.createInquiry({
    organizationId: "ORG-1",
    propertyId: "P-1",
    unitId: "U-1",
    applicantUserId: "T-1"
  });

  engine.createApplication({ inquiryId: inquiry.id });

  const events = engine.getAuditEvents();

  assert.ok(events.some(event => event.type === "inquiry.created"));
  assert.ok(events.some(event => event.type === "application.submitted"));
});