"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  RentalLifecycleEngine,
  APPLICATION_STATES,
  LEASE_STATES,
  MAINTENANCE_STATES
} = require("../src/lifecycle/rental-lifecycle");

function makeInquiry(engine, overrides = {}) {
  return engine.createInquiry({
    organizationId: "ORG-WORKFLOW",
    propertyId: "PROPERTY-WORKFLOW",
    unitId: "UNIT-WORKFLOW",
    applicantUserId: "TENANT-WORKFLOW",
    ...overrides
  });
}

function makeApprovedApplication(engine, options = {}) {
  const inquiry = makeInquiry(engine, {
    unitId: options.unitId || "UNIT-WORKFLOW",
    applicantUserId: options.applicantUserId || "TENANT-WORKFLOW"
  });

  const application = engine.createApplication({
    inquiryId: inquiry.id
  });

  engine.reviewApplication(application.id, "BROKER-WORKFLOW");

  return engine.approveApplication(
    application.id,
    "OWNER-WORKFLOW"
  );
}

function makeActiveLease(engine, options = {}) {
  const application = makeApprovedApplication(engine, options);

  const lease = engine.createLease({
    applicationId: application.id,
    startDate: options.startDate || "2027-01-01",
    endDate: options.endDate || "2027-04-01",
    monthlyRent: options.monthlyRent || 25000,
    securityDeposit: options.securityDeposit ?? 50000
  });

  return engine.activateLease(lease.id, "OWNER-WORKFLOW");
}

function expectLifecycleError(action) {
  assert.throws(action, error => {
    return Boolean(
      error &&
      error.name === "LifecycleError" &&
      typeof error.code === "string"
    );
  });
}

test("workflow: inquiry rejects missing organization identity", () => {
  const engine = new RentalLifecycleEngine();

  expectLifecycleError(() => {
    engine.createInquiry({
      propertyId: "PROPERTY-1",
      unitId: "UNIT-1",
      applicantUserId: "TENANT-1"
    });
  });
});

test("workflow: inquiry rejects missing applicant identity", () => {
  const engine = new RentalLifecycleEngine();

  expectLifecycleError(() => {
    engine.createInquiry({
      organizationId: "ORG-1",
      propertyId: "PROPERTY-1",
      unitId: "UNIT-1"
    });
  });
});

test("workflow: application cannot be created from unknown inquiry", () => {
  const engine = new RentalLifecycleEngine();

  expectLifecycleError(() => {
    engine.createApplication({
      inquiryId: "UNKNOWN-INQUIRY"
    });
  });
});

test("workflow: rejected application cannot subsequently be approved", () => {
  const engine = new RentalLifecycleEngine();
  const inquiry = makeInquiry(engine);

  const application = engine.createApplication({
    inquiryId: inquiry.id
  });

  engine.reviewApplication(application.id, "BROKER-1");

  const rejected = engine.rejectApplication(
    application.id,
    "OWNER-1",
    "Application does not satisfy the documented criteria."
  );

  assert.equal(rejected.status, APPLICATION_STATES.REJECTED);

  expectLifecycleError(() => {
    engine.approveApplication(application.id, "OWNER-1");
  });
});

test("workflow: applicant can withdraw their own application", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = makeInquiry(engine, {
    applicantUserId: "TENANT-OWNER"
  });

  const application = engine.createApplication({
    inquiryId: inquiry.id
  });

  const withdrawn = engine.withdrawApplication(
    application.id,
    "TENANT-OWNER"
  );

  assert.equal(withdrawn.status, APPLICATION_STATES.WITHDRAWN);
});

test("workflow: another applicant cannot withdraw an application", () => {
  const engine = new RentalLifecycleEngine();

  const inquiry = makeInquiry(engine, {
    applicantUserId: "TENANT-OWNER"
  });

  const application = engine.createApplication({
    inquiryId: inquiry.id
  });

  expectLifecycleError(() => {
    engine.withdrawApplication(
      application.id,
      "DIFFERENT-TENANT"
    );
  });
});

test("workflow: lease creation rejects end date before start date", () => {
  const engine = new RentalLifecycleEngine();
  const application = makeApprovedApplication(engine);

  expectLifecycleError(() => {
    engine.createLease({
      applicationId: application.id,
      startDate: "2027-05-01",
      endDate: "2027-04-01",
      monthlyRent: 25000,
      securityDeposit: 50000
    });
  });
});

test("workflow: lease creation rejects zero monthly rent", () => {
  const engine = new RentalLifecycleEngine();
  const application = makeApprovedApplication(engine);

  expectLifecycleError(() => {
    engine.createLease({
      applicationId: application.id,
      startDate: "2027-01-01",
      endDate: "2027-04-01",
      monthlyRent: 0,
      securityDeposit: 50000
    });
  });
});

test("workflow: lease creation rejects negative monthly rent", () => {
  const engine = new RentalLifecycleEngine();
  const application = makeApprovedApplication(engine);

  expectLifecycleError(() => {
    engine.createLease({
      applicationId: application.id,
      startDate: "2027-01-01",
      endDate: "2027-04-01",
      monthlyRent: -100,
      securityDeposit: 50000
    });
  });
});

test("workflow: lease creation rejects negative security deposit", () => {
  const engine = new RentalLifecycleEngine();
  const application = makeApprovedApplication(engine);

  expectLifecycleError(() => {
    engine.createLease({
      applicationId: application.id,
      startDate: "2027-01-01",
      endDate: "2027-04-01",
      monthlyRent: 25000,
      securityDeposit: -1
    });
  });
});

test("workflow: lease activation cannot be repeated", () => {
  const engine = new RentalLifecycleEngine();
  const application = makeApprovedApplication(engine);

  const lease = engine.createLease({
    applicationId: application.id,
    startDate: "2027-01-01",
    endDate: "2027-04-01",
    monthlyRent: 25000,
    securityDeposit: 50000
  });

  const activated = engine.activateLease(lease.id, "OWNER-1");

  assert.equal(activated.status, LEASE_STATES.ACTIVE);

  expectLifecycleError(() => {
    engine.activateLease(lease.id, "OWNER-1");
  });
});

test("workflow: unknown lease cannot receive rent payment", () => {
  const engine = new RentalLifecycleEngine();

  expectLifecycleError(() => {
    engine.recordRentPayment(
      "UNKNOWN-LEASE",
      "UNKNOWN-SCHEDULE",
      10000,
      "PAYMENT-UNKNOWN"
    );
  });
});

test("workflow: unknown rent schedule cannot receive payment", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);

  expectLifecycleError(() => {
    engine.recordRentPayment(
      lease.id,
      "UNKNOWN-SCHEDULE",
      10000,
      "PAYMENT-UNKNOWN-SCHEDULE"
    );
  });
});

test("workflow: zero rent payment is rejected", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);
  const schedules = engine.rentSchedules.get(lease.id);

  assert.ok(Array.isArray(schedules));
  assert.ok(schedules.length > 0);

  expectLifecycleError(() => {
    engine.recordRentPayment(
      lease.id,
      schedules[0].id,
      0,
      "PAYMENT-ZERO"
    );
  });
});

test("workflow: negative rent payment is rejected", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);
  const schedules = engine.rentSchedules.get(lease.id);

  expectLifecycleError(() => {
    engine.recordRentPayment(
      lease.id,
      schedules[0].id,
      -100,
      "PAYMENT-NEGATIVE"
    );
  });
});

test("workflow: expired lease cannot receive rent payment", () => {
  const engine = new RentalLifecycleEngine();

  const lease = makeActiveLease(engine, {
    startDate: "2027-01-01",
    endDate: "2027-02-01"
  });

  engine.expireLeases("2027-02-01");

  expectLifecycleError(() => {
    const schedules = engine.rentSchedules.get(lease.id);

    engine.recordRentPayment(
      lease.id,
      schedules[0].id,
      1000,
      "PAYMENT-AFTER-EXPIRY"
    );
  });
});

test("workflow: renewal cannot shorten an active lease", () => {
  const engine = new RentalLifecycleEngine();

  const lease = makeActiveLease(engine, {
    startDate: "2027-01-01",
    endDate: "2027-06-01"
  });

  expectLifecycleError(() => {
    engine.renewLease(lease.id, {
      newEndDate: "2027-05-01"
    });
  });
});

test("workflow: renewal rejects invalid calendar date", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);

  expectLifecycleError(() => {
    engine.renewLease(lease.id, {
      newEndDate: "2027-02-30"
    });
  });
});

test("workflow: active lease can be terminated with audit reason", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);

  const terminated = engine.terminateLease(
    lease.id,
    "OWNER-WORKFLOW",
    "Property withdrawn from rental market."
  );

  assert.equal(terminated.status, LEASE_STATES.TERMINATED);

  const events = engine.getAuditEvents();

  assert.ok(
    events.some(event =>
      event.resourceId === lease.id &&
      String(event.type).includes("lease")
    )
  );
});

test("workflow: lease termination requires a reason", () => {
  const engine = new RentalLifecycleEngine();
  const lease = makeActiveLease(engine);

  expectLifecycleError(() => {
    engine.terminateLease(
      lease.id,
      "OWNER-WORKFLOW",
      ""
    );
  });
});

test("workflow: unknown maintenance request cannot be assigned", () => {
  const engine = new RentalLifecycleEngine();

  expectLifecycleError(() => {
    engine.assignMaintenance(
      "UNKNOWN-MAINTENANCE",
      "FACILITY-MANAGER"
    );
  });
});

test("workflow: maintenance assignment requires manager identity", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "PROPERTY-1",
    unitId: "UNIT-1",
    reportedBy: "TENANT-1",
    description: "Water leakage in bathroom."
  });

  expectLifecycleError(() => {
    engine.assignMaintenance(request.id, "");
  });
});

test("workflow: maintenance cannot skip assigned to resolved", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "PROPERTY-1",
    unitId: "UNIT-1",
    reportedBy: "TENANT-1",
    description: "Electrical repair required."
  });

  engine.assignMaintenance(
    request.id,
    "FACILITY-MANAGER-1"
  );

  expectLifecycleError(() => {
    engine.updateMaintenanceStatus(
      request.id,
      MAINTENANCE_STATES.RESOLVED,
      "FACILITY-MANAGER-1"
    );
  });
});

test("workflow: maintenance follows assigned to in-progress to resolved to closed", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "PROPERTY-1",
    unitId: "UNIT-1",
    reportedBy: "TENANT-1",
    description: "Air conditioning repair."
  });

  engine.assignMaintenance(
    request.id,
    "FACILITY-MANAGER-1"
  );

  engine.updateMaintenanceStatus(
    request.id,
    MAINTENANCE_STATES.IN_PROGRESS,
    "FACILITY-MANAGER-1"
  );

  engine.updateMaintenanceStatus(
    request.id,
    MAINTENANCE_STATES.RESOLVED,
    "FACILITY-MANAGER-1"
  );

  const closed = engine.updateMaintenanceStatus(
    request.id,
    MAINTENANCE_STATES.CLOSED,
    "FACILITY-MANAGER-1"
  );

  assert.equal(closed.status, MAINTENANCE_STATES.CLOSED);
});

test("workflow: maintenance audit events preserve request history", () => {
  const engine = new RentalLifecycleEngine();

  const request = engine.createMaintenanceRequest({
    organizationId: "ORG-1",
    propertyId: "PROPERTY-1",
    unitId: "UNIT-1",
    reportedBy: "TENANT-1",
    description: "Plumbing inspection."
  });

  engine.assignMaintenance(
    request.id,
    "FACILITY-MANAGER-1"
  );

  const events = engine.getAuditEvents();

  assert.ok(
    events.some(event =>
      event.resourceId === request.id &&
      String(event.type).includes("maintenance")
    )
  );
});