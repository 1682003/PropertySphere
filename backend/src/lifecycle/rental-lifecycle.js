"use strict";

const crypto = require("node:crypto");

const APPLICATION_STATES = Object.freeze({
  SUBMITTED: "submitted",
  UNDER_REVIEW: "under_review",
  APPROVED: "approved",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn"
});

const LEASE_STATES = Object.freeze({
  DRAFT: "draft",
  ACTIVE: "active",
  EXPIRED: "expired",
  TERMINATED: "terminated"
});

const MAINTENANCE_STATES = Object.freeze({
  OPEN: "open",
  ASSIGNED: "assigned",
  IN_PROGRESS: "in_progress",
  RESOLVED: "resolved",
  CLOSED: "closed"
});

class LifecycleError extends Error {
  constructor(message, code = "LIFECYCLE_ERROR") {
    super(message);
    this.name = "LifecycleError";
    this.code = code;
  }
}

function required(value, name) {
  if (value === undefined || value === null || value === "") {
    throw new LifecycleError(`${name} is required`, "VALIDATION_ERROR");
  }
}

function validDate(value, name) {
  required(value, name);
  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new LifecycleError(`${name} must be a valid YYYY-MM-DD date`, "VALIDATION_ERROR");
  }

  return date;
}

function addMonths(dateString, months) {
  const source = validDate(dateString, "date");
  const day = source.getUTCDate();

  const target = new Date(Date.UTC(
    source.getUTCFullYear(),
    source.getUTCMonth() + months,
    1
  ));

  const lastDay = new Date(Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    0
  )).getUTCDate();

  target.setUTCDate(Math.min(day, lastDay));

  return target.toISOString().slice(0, 10);
}

function dateRangesOverlap(startA, endA, startB, endB) {
  // Half-open intervals: [start, end).
  return startA < endB && startB < endA;
}

class RentalLifecycleEngine {
  constructor() {
    this.inquiries = new Map();
    this.applications = new Map();
    this.leases = new Map();
    this.rentSchedules = new Map();
    this.maintenanceRequests = new Map();
    this.events = [];
  }

  recordEvent(type, resourceType, resourceId, metadata = {}) {
    this.events.push({
      id: crypto.randomUUID(),
      type,
      resourceType,
      resourceId,
      metadata,
      occurredAt: new Date().toISOString()
    });
  }

  createInquiry(input) {
    required(input.organizationId, "organizationId");
    required(input.propertyId, "propertyId");
    required(input.unitId, "unitId");
    required(input.applicantUserId, "applicantUserId");

    const inquiry = {
      id: crypto.randomUUID(),
      organizationId: input.organizationId,
      propertyId: input.propertyId,
      unitId: input.unitId,
      applicantUserId: input.applicantUserId,
      status: "new",
      createdAt: new Date().toISOString()
    };

    this.inquiries.set(inquiry.id, inquiry);
    this.recordEvent("inquiry.created", "inquiry", inquiry.id);

    return { ...inquiry };
  }

  createApplication(input) {
    required(input.inquiryId, "inquiryId");

    const inquiry = this.inquiries.get(input.inquiryId);

    if (!inquiry) {
      throw new LifecycleError("Inquiry not found", "NOT_FOUND");
    }

    if (inquiry.status !== "new") {
      throw new LifecycleError(
        "Inquiry has already been converted or processed",
        "INVALID_TRANSITION"
      );
    }

    const duplicate = [...this.applications.values()].find(
      item =>
        item.inquiryId === inquiry.id &&
        item.applicantUserId === inquiry.applicantUserId &&
        item.status !== APPLICATION_STATES.WITHDRAWN &&
        item.status !== APPLICATION_STATES.REJECTED
    );

    if (duplicate) {
      throw new LifecycleError(
        "An active application already exists for this inquiry",
        "DUPLICATE_APPLICATION"
      );
    }

    const application = {
      id: crypto.randomUUID(),
      organizationId: inquiry.organizationId,
      inquiryId: inquiry.id,
      propertyId: inquiry.propertyId,
      unitId: inquiry.unitId,
      applicantUserId: inquiry.applicantUserId,
      status: APPLICATION_STATES.SUBMITTED,
      submittedAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null
    };

    inquiry.status = "application_submitted";

    this.applications.set(application.id, application);

    this.recordEvent("application.submitted", "application", application.id);

    return { ...application };
  }

  reviewApplication(applicationId, reviewerUserId) {
    required(reviewerUserId, "reviewerUserId");

    const application = this.applications.get(applicationId);

    if (!application) {
      throw new LifecycleError("Application not found", "NOT_FOUND");
    }

    if (application.status !== APPLICATION_STATES.SUBMITTED) {
      throw new LifecycleError(
        "Only submitted applications can enter review",
        "INVALID_TRANSITION"
      );
    }

    application.status = APPLICATION_STATES.UNDER_REVIEW;
    application.reviewedBy = reviewerUserId;
    application.reviewedAt = new Date().toISOString();

    this.recordEvent("application.review_started", "application", application.id);

    return { ...application };
  }

  approveApplication(applicationId, reviewerUserId) {
    required(reviewerUserId, "reviewerUserId");

    const application = this.applications.get(applicationId);

    if (!application) {
      throw new LifecycleError("Application not found", "NOT_FOUND");
    }

    if (application.status !== APPLICATION_STATES.UNDER_REVIEW) {
      throw new LifecycleError(
        "Application must be under review before approval",
        "INVALID_TRANSITION"
      );
    }

    application.status = APPLICATION_STATES.APPROVED;
    application.reviewedBy = reviewerUserId;
    application.reviewedAt = new Date().toISOString();

    this.recordEvent("application.approved", "application", application.id);

    return { ...application };
  }

  rejectApplication(applicationId, reviewerUserId, reason) {
    required(reviewerUserId, "reviewerUserId");
    required(reason, "reason");

    const application = this.applications.get(applicationId);

    if (!application) {
      throw new LifecycleError("Application not found", "NOT_FOUND");
    }

    if (
      ![
        APPLICATION_STATES.SUBMITTED,
        APPLICATION_STATES.UNDER_REVIEW
      ].includes(application.status)
    ) {
      throw new LifecycleError(
        "Application cannot be rejected in its current state",
        "INVALID_TRANSITION"
      );
    }

    application.status = APPLICATION_STATES.REJECTED;
    application.reviewedBy = reviewerUserId;
    application.reviewedAt = new Date().toISOString();
    application.rejectionReason = reason;

    this.recordEvent("application.rejected", "application", application.id);

    return { ...application };
  }

  withdrawApplication(applicationId, applicantUserId) {
    const application = this.applications.get(applicationId);

    if (!application) {
      throw new LifecycleError("Application not found", "NOT_FOUND");
    }

    if (application.applicantUserId !== applicantUserId) {
      throw new LifecycleError("Applicant ownership mismatch", "FORBIDDEN");
    }

    if (
      ![
        APPLICATION_STATES.SUBMITTED,
        APPLICATION_STATES.UNDER_REVIEW
      ].includes(application.status)
    ) {
      throw new LifecycleError(
        "Application cannot be withdrawn in its current state",
        "INVALID_TRANSITION"
      );
    }

    application.status = APPLICATION_STATES.WITHDRAWN;

    this.recordEvent("application.withdrawn", "application", application.id);

    return { ...application };
  }

  createLease(input) {
    required(input.applicationId, "applicationId");
    required(input.startDate, "startDate");
    required(input.endDate, "endDate");

    const application = this.applications.get(input.applicationId);

    if (!application) {
      throw new LifecycleError("Application not found", "NOT_FOUND");
    }

    if (application.status !== APPLICATION_STATES.APPROVED) {
      throw new LifecycleError(
        "Only approved applications can create leases",
        "APPLICATION_NOT_APPROVED"
      );
    }

    const start = validDate(input.startDate, "startDate");
    const end = validDate(input.endDate, "endDate");

    if (start >= end) {
      throw new LifecycleError(
        "Lease end date must be after start date",
        "VALIDATION_ERROR"
      );
    }

    const rent = Number(input.monthlyRent);
    const deposit = Number(input.securityDeposit || 0);

    if (!Number.isFinite(rent) || rent <= 0) {
      throw new LifecycleError("monthlyRent must be positive", "VALIDATION_ERROR");
    }

    if (!Number.isFinite(deposit) || deposit < 0) {
      throw new LifecycleError("securityDeposit cannot be negative", "VALIDATION_ERROR");
    }

    const conflictingLease = [...this.leases.values()].find(lease => {
      if (
        lease.organizationId !== application.organizationId ||
        lease.unitId !== application.unitId ||
        lease.status !== LEASE_STATES.ACTIVE
      ) {
        return false;
      }

      return dateRangesOverlap(
        input.startDate,
        input.endDate,
        lease.startDate,
        lease.endDate
      );
    });

    if (conflictingLease) {
      throw new LifecycleError(
        "Unit already has an overlapping active lease",
        "LEASE_OVERLAP"
      );
    }

    const lease = {
      id: crypto.randomUUID(),
      organizationId: application.organizationId,
      applicationId: application.id,
      propertyId: application.propertyId,
      unitId: application.unitId,
      tenantUserId: application.applicantUserId,
      startDate: input.startDate,
      endDate: input.endDate,
      monthlyRent: rent,
      securityDeposit: deposit,
      status: LEASE_STATES.DRAFT,
      createdAt: new Date().toISOString(),
      activatedAt: null
    };

    this.leases.set(lease.id, lease);

    this.recordEvent("lease.draft_created", "lease", lease.id);

    return { ...lease };
  }

  activateLease(leaseId, actorUserId) {
    required(actorUserId, "actorUserId");

    const lease = this.leases.get(leaseId);

    if (!lease) {
      throw new LifecycleError("Lease not found", "NOT_FOUND");
    }

    if (lease.status !== LEASE_STATES.DRAFT) {
      throw new LifecycleError(
        "Only draft leases can be activated",
        "INVALID_TRANSITION"
      );
    }

    const application = this.applications.get(lease.applicationId);

    if (!application || application.status !== APPLICATION_STATES.APPROVED) {
      throw new LifecycleError(
        "Approved application is required",
        "APPLICATION_NOT_APPROVED"
      );
    }

    const overlap = [...this.leases.values()].some(other => {
      if (other.id === lease.id) return false;

      return (
        other.organizationId === lease.organizationId &&
        other.unitId === lease.unitId &&
        other.status === LEASE_STATES.ACTIVE &&
        dateRangesOverlap(
          lease.startDate,
          lease.endDate,
          other.startDate,
          other.endDate
        )
      );
    });

    if (overlap) {
      throw new LifecycleError("Overlapping active lease exists", "LEASE_OVERLAP");
    }

    lease.status = LEASE_STATES.ACTIVE;
    lease.activatedAt = new Date().toISOString();
    lease.activatedBy = actorUserId;

    this.generateRentSchedule(lease);

    this.recordEvent("lease.activated", "lease", lease.id);

    return { ...lease };
  }

  generateRentSchedule(lease) {
    const entries = [];
    let dueDate = lease.startDate;
    let sequence = 1;

    while (dueDate < lease.endDate) {
      const entry = {
        id: crypto.randomUUID(),
        organizationId: lease.organizationId,
        leaseId: lease.id,
        sequence,
        dueDate,
        amountDue: lease.monthlyRent,
        amountPaid: 0,
        status: "due",
        paidAt: null
      };

      entries.push(entry);
      dueDate = addMonths(lease.startDate, sequence);
      sequence += 1;

      if (sequence > 600) {
        throw new LifecycleError("Lease duration exceeds supported limit");
      }
    }

    this.rentSchedules.set(lease.id, entries);

    this.recordEvent(
      "rent_schedule.generated",
      "lease",
      lease.id,
      { installmentCount: entries.length }
    );

    return entries.map(item => ({ ...item }));
  }

  recordRentPayment(leaseId, scheduleId, amount, paymentReference) {
    required(paymentReference, "paymentReference");

    const lease = this.leases.get(leaseId);

    if (!lease || lease.status !== LEASE_STATES.ACTIVE) {
      throw new LifecycleError("Active lease not found", "NOT_FOUND");
    }

    const entries = this.rentSchedules.get(leaseId) || [];
    const entry = entries.find(item => item.id === scheduleId);

    if (!entry) {
      throw new LifecycleError("Rent installment not found", "NOT_FOUND");
    }

    const paymentAmount = Number(amount);

    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      throw new LifecycleError("Payment amount must be positive", "VALIDATION_ERROR");
    }

    if (entry.status === "paid") {
      throw new LifecycleError("Installment is already fully paid", "DUPLICATE_PAYMENT");
    }

    const newPaidAmount = entry.amountPaid + paymentAmount;

    if (newPaidAmount > entry.amountDue) {
      throw new LifecycleError("Payment exceeds outstanding amount", "OVERPAYMENT");
    }

    entry.amountPaid = newPaidAmount;
    entry.paymentReference = paymentReference;
    entry.paidAt = new Date().toISOString();

    entry.status =
      entry.amountPaid === entry.amountDue ? "paid" : "partially_paid";

    this.recordEvent(
      "rent.payment_recorded",
      "rent_schedule",
      entry.id,
      { amount: paymentAmount, paymentReference }
    );

    return { ...entry };
  }

  getOverdueRent(asOfDate) {
    validDate(asOfDate, "asOfDate");

    const overdue = [];

    for (const entries of this.rentSchedules.values()) {
      for (const entry of entries) {
        if (
          entry.dueDate < asOfDate &&
          entry.amountPaid < entry.amountDue
        ) {
          overdue.push({
            ...entry,
            outstandingAmount: Number(
              (entry.amountDue - entry.amountPaid).toFixed(2)
            ),
            daysOverdue: Math.floor(
              (validDate(asOfDate, "asOfDate").getTime() -
                validDate(entry.dueDate, "dueDate").getTime()) /
                86400000
            )
          });
        }
      }
    }

    return overdue;
  }

  renewLease(leaseId, input) {
    required(input.newEndDate, "newEndDate");

    const lease = this.leases.get(leaseId);

    if (!lease || lease.status !== LEASE_STATES.ACTIVE) {
      throw new LifecycleError(
        "Only active leases can be renewed",
        "INVALID_TRANSITION"
      );
    }

    validDate(input.newEndDate, "newEndDate");

    if (input.newEndDate <= lease.endDate) {
      throw new LifecycleError(
        "Renewal end date must extend the current lease",
        "VALIDATION_ERROR"
      );
    }

    const updatedRent = input.monthlyRent === undefined
      ? lease.monthlyRent
      : Number(input.monthlyRent);

    if (!Number.isFinite(updatedRent) || updatedRent <= 0) {
      throw new LifecycleError(
        "Renewal rent must be positive",
        "VALIDATION_ERROR"
      );
    }

    const conflict = [...this.leases.values()].some(other => {
      if (
        other.id === lease.id ||
        other.organizationId !== lease.organizationId ||
        other.unitId !== lease.unitId ||
        other.status !== LEASE_STATES.ACTIVE
      ) {
        return false;
      }

      return dateRangesOverlap(
        lease.endDate,
        input.newEndDate,
        other.startDate,
        other.endDate
      );
    });

    if (conflict) {
      throw new LifecycleError(
        "Renewal period conflicts with another active lease",
        "LEASE_OVERLAP"
      );
    }

    const oldEnd = lease.endDate;
    const entries = this.rentSchedules.get(leaseId) || [];

    // Preserve paid installments and payment history.
    // Update only unpaid installments from the renewal boundary onward.
    for (const entry of entries) {
      if (entry.dueDate >= oldEnd && entry.amountPaid === 0) {
        entry.amountDue = updatedRent;
      }
    }

    // Generate extension installments using the original lease anchor.
    // The index always increases, so this loop cannot repeat a due date.
    let sequence = entries.length + 1;
    let dueDate = addMonths(lease.startDate, sequence - 1);

    while (dueDate < input.newEndDate) {
      entries.push({
        id: crypto.randomUUID(),
        organizationId: lease.organizationId,
        leaseId: lease.id,
        sequence,
        dueDate,
        amountDue: updatedRent,
        amountPaid: 0,
        status: "due",
        paidAt: null
      });

      sequence += 1;
      dueDate = addMonths(lease.startDate, sequence - 1);

      if (sequence > 600) {
        throw new LifecycleError(
          "Lease duration exceeds supported limit",
          "VALIDATION_ERROR"
        );
      }
    }

    entries.forEach((entry, index) => {
      entry.sequence = index + 1;
    });

    lease.endDate = input.newEndDate;
    lease.monthlyRent = updatedRent;

    this.rentSchedules.set(leaseId, entries);

    this.recordEvent(
      "lease.renewed",
      "lease",
      lease.id,
      {
        oldEndDate: oldEnd,
        newEndDate: input.newEndDate,
        monthlyRent: updatedRent
      }
    );

    return { ...lease };
  }
  expireLeases(asOfDate) {
    validDate(asOfDate, "asOfDate");

    const expired = [];

    for (const lease of this.leases.values()) {
      if (
        lease.status === LEASE_STATES.ACTIVE &&
        lease.endDate <= asOfDate
      ) {
        lease.status = LEASE_STATES.EXPIRED;
        expired.push(lease.id);

        this.recordEvent("lease.expired", "lease", lease.id);
      }
    }

    return expired;
  }

  terminateLease(leaseId, actorUserId, reason) {
    required(actorUserId, "actorUserId");
    required(reason, "reason");

    const lease = this.leases.get(leaseId);

    if (!lease || lease.status !== LEASE_STATES.ACTIVE) {
      throw new LifecycleError("Only active leases can be terminated", "INVALID_TRANSITION");
    }

    lease.status = LEASE_STATES.TERMINATED;
    lease.terminatedAt = new Date().toISOString();
    lease.terminatedBy = actorUserId;
    lease.terminationReason = reason;

    this.recordEvent("lease.terminated", "lease", lease.id);

    return { ...lease };
  }

  createMaintenanceRequest(input) {
    required(input.organizationId, "organizationId");
    required(input.propertyId, "propertyId");
    required(input.unitId, "unitId");
    required(input.reportedBy, "reportedBy");
    required(input.description, "description");

    const request = {
      id: crypto.randomUUID(),
      organizationId: input.organizationId,
      propertyId: input.propertyId,
      unitId: input.unitId,
      reportedBy: input.reportedBy,
      description: input.description,
      priority: input.priority || "normal",
      status: MAINTENANCE_STATES.OPEN,
      assignedTo: null,
      createdAt: new Date().toISOString()
    };

    this.maintenanceRequests.set(request.id, request);

    this.recordEvent("maintenance.created", "maintenance", request.id);

    return { ...request };
  }

  assignMaintenance(requestId, facilityManagerId) {
    required(facilityManagerId, "facilityManagerId");

    const request = this.maintenanceRequests.get(requestId);

    if (!request) {
      throw new LifecycleError("Maintenance request not found", "NOT_FOUND");
    }

    if (
      ![
        MAINTENANCE_STATES.OPEN,
        MAINTENANCE_STATES.ASSIGNED
      ].includes(request.status)
    ) {
      throw new LifecycleError(
        "Maintenance request cannot be assigned in its current state",
        "INVALID_TRANSITION"
      );
    }

    request.assignedTo = facilityManagerId;
    request.status = MAINTENANCE_STATES.ASSIGNED;

    this.recordEvent(
      "maintenance.assigned",
      "maintenance",
      request.id,
      { facilityManagerId }
    );

    return { ...request };
  }

  updateMaintenanceStatus(requestId, status, actorUserId) {
    required(actorUserId, "actorUserId");

    const request = this.maintenanceRequests.get(requestId);

    if (!request) {
      throw new LifecycleError("Maintenance request not found", "NOT_FOUND");
    }

    const allowed = {
      [MAINTENANCE_STATES.ASSIGNED]: [
        MAINTENANCE_STATES.IN_PROGRESS
      ],
      [MAINTENANCE_STATES.IN_PROGRESS]: [
        MAINTENANCE_STATES.RESOLVED
      ],
      [MAINTENANCE_STATES.RESOLVED]: [
        MAINTENANCE_STATES.CLOSED,
        MAINTENANCE_STATES.IN_PROGRESS
      ]
    };

    if (!(allowed[request.status] || []).includes(status)) {
      throw new LifecycleError(
        `Invalid maintenance transition: ${request.status} -> ${status}`,
        "INVALID_TRANSITION"
      );
    }

    request.status = status;
    request.updatedBy = actorUserId;
    request.updatedAt = new Date().toISOString();

    this.recordEvent(
      `maintenance.${status}`,
      "maintenance",
      request.id
    );

    return { ...request };
  }

  getAuditEvents() {
    return this.events.map(event => ({ ...event }));
  }
}

module.exports = {
  RentalLifecycleEngine,
  LifecycleError,
  APPLICATION_STATES,
  LEASE_STATES,
  MAINTENANCE_STATES,
  addMonths,
  dateRangesOverlap
};