const express = require("express");
const pool = require("../db/pool");
const { authenticate, requireRoles } = require("../middleware/authorization");

const router = express.Router();
router.use(authenticate);

function fail(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  throw error;
}

function org(req) {
  return req.auth.organizationId;
}


// Verify access to a property using ownership or explicit assignment.
async function assertPropertyAccess(client, propertyId, req) {
  const role = req.auth.role;
  if (role === "administrator") return;

  let result;

  if (role === "property_owner") {
    result = await client.query(
      `SELECT 1 FROM property_owners
       WHERE organization_id=$1 AND property_id=$2 AND owner_user_id=$3
       LIMIT 1`,
      [org(req), propertyId, req.auth.userId]
    );
  } else if (role === "broker" || role === "facility_manager") {
    result = await client.query(
      `SELECT 1 FROM property_assignments
       WHERE organization_id=$1 AND property_id=$2
         AND user_id=$3 AND assignment_role=$4
       LIMIT 1`,
      [org(req), propertyId, req.auth.userId, role]
    );
  } else {
    fail(403, "PROPERTY_ACCESS_DENIED", "You are not assigned to this property.");
  }

  if (!result.rowCount) {
    fail(403, "PROPERTY_ACCESS_DENIED", "You do not own or have an assignment for this property.");
  }
}

async function assertLeaseAccess(client, lease, req) {
  const role = req.auth.role;

  if (role === "administrator") return;

  if (role === "active_tenant") {
    const result = await client.query(
      `SELECT 1 FROM applications
       WHERE organization_id=$1 AND id=$2 AND applicant_user_id=$3
       LIMIT 1`,
      [org(req), lease.application_id, req.auth.userId]
    );

    if (!result.rowCount) {
      fail(403, "LEASE_ACCESS_DENIED", "This lease does not belong to your account.");
    }
    return;
  }

  if (!["property_owner", "broker"].includes(role)) {
    fail(403, "LEASE_ACCESS_DENIED", "You are not allowed to access this lease.");
  }

  await assertPropertyAccess(client, lease.property_id, req);
}
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function addMonths(dateString, months) {
  const d = new Date(`${dateString}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

function sendError(res, req, error) {
  if (error.code === "23P01" || error.code === "LEASE_OVERLAP") {
    return res.status(409).json({
      success: false,
      error: { code: "LEASE_OVERLAP", message: "This unit already has an overlapping active lease." },
      requestId: req.requestId
    });
  }
  if (error.code === "23505") {
    return res.status(409).json({
      success: false,
      error: { code: "DUPLICATE_OPERATION", message: "This operation already exists." },
      requestId: req.requestId
    });
  }
  return res.status(error.status || 500).json({
    success: false,
    error: {
      code: error.code || "LIFECYCLE_ERROR",
      message: error.status ? error.message : "Lifecycle operation failed."
    },
    requestId: req.requestId
  });
}

// Approve or reject a submitted application.
router.post(
  "/applications/:id/review",
  requireRoles("administrator", "property_owner", "broker"),
  async (req, res) => {
    try {
      const decision = String(req.body.decision || "").toLowerCase();
      if (!["approved", "rejected"].includes(decision)) {
        return res.status(400).json({
          success: false,
          error: { code: "INVALID_DECISION", message: "Decision must be approved or rejected." },
          requestId: req.requestId
        });
      }

      const access = await pool.query(
        `SELECT l.property_id
         FROM applications a
         JOIN listings l ON l.organization_id=a.organization_id AND l.id=a.listing_id
         WHERE a.organization_id=$1 AND a.id=$2`,
        [org(req), req.params.id]
      );
      if (!access.rowCount) fail(404, "APPLICATION_NOT_FOUND", "Application not found.");
      await assertPropertyAccess(pool, access.rows[0].property_id, req);

      const result = await pool.query(
        `UPDATE applications
         SET status = $1, reviewed_at = NOW()
         WHERE organization_id = $2 AND id = $3
           AND status IN ('submitted', 'under_review')
         RETURNING id, listing_id, applicant_name, status, reviewed_at`,
        [decision, org(req), req.params.id]
      );

      if (!result.rowCount) {
        return res.status(404).json({
          success: false,
          error: { code: "APPLICATION_NOT_REVIEWABLE", message: "Application not found or already processed." },
          requestId: req.requestId
        });
      }

      return res.json({ success: true, data: result.rows[0], requestId: req.requestId });
    } catch (error) {
      return sendError(res, req, error);
    }
  }
);

// Activate an approved application as a lease and generate rent schedules.
router.post(
  "/leases",
  requireRoles("administrator", "property_owner", "broker"),
  async (req, res) => {
    const { applicationId, unitId, startDate, endDate, monthlyRent, securityDeposit = 0 } = req.body;

    if (!applicationId || !unitId || !validDate(startDate) || !validDate(endDate) ||
        new Date(`${endDate}T00:00:00Z`) <= new Date(`${startDate}T00:00:00Z`) ||
        !Number.isFinite(Number(monthlyRent)) || Number(monthlyRent) <= 0 ||
        !Number.isFinite(Number(securityDeposit)) || Number(securityDeposit) < 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_LEASE_INPUT", message: "Provide valid application, unit, dates, rent and deposit." },
        requestId: req.requestId
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const application = await client.query(
        `SELECT a.id, a.status, a.applicant_name, a.applicant_user_id,
                l.property_id, l.unit_id AS listing_unit_id
         FROM applications a
         JOIN listings l ON l.organization_id = a.organization_id
                       AND l.id = a.listing_id
         WHERE a.organization_id = $1 AND a.id = $2
         FOR UPDATE OF a`,
        [org(req), applicationId]
      );

      if (!application.rowCount) fail(404, "APPLICATION_NOT_FOUND", "Application not found.");
      await assertPropertyAccess(client, application.rows[0].property_id, req);
      if (application.rows[0].status !== "approved") {
        fail(409, "APPLICATION_NOT_APPROVED", "Only approved applications can become leases.");
      }

      const unit = await client.query(
        `SELECT id, property_id FROM units
         WHERE organization_id = $1 AND id = $2
         FOR UPDATE`,
        [org(req), unitId]
      );

      if (!unit.rowCount) fail(404, "UNIT_NOT_FOUND", "Unit not found.");
      if (String(unit.rows[0].property_id) !== String(application.rows[0].property_id)) {
        fail(422, "UNIT_PROPERTY_MISMATCH", "Selected unit does not belong to the listing property.");
      }

      if (application.rows[0].listing_unit_id &&
          String(application.rows[0].listing_unit_id) !== String(unitId)) {
        fail(422, "LISTING_UNIT_MISMATCH", "Selected unit does not match the listing unit.");
      }

      const existing = await client.query(
        "SELECT id FROM leases WHERE organization_id=$1 AND application_id=$2",
        [org(req), applicationId]
      );
      if (existing.rowCount) fail(409, "APPLICATION_ALREADY_LEASED", "This application already has a lease.");

      const lease = await client.query(
        `INSERT INTO leases
          (organization_id, unit_id, application_id, property_id, tenant_name,
           start_date, end_date, monthly_rent, security_deposit, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active')
         RETURNING id, organization_id, unit_id, application_id, property_id,
                   tenant_name, start_date, end_date, monthly_rent,
                   security_deposit, status, created_at`,
        [org(req), unitId, applicationId, application.rows[0].property_id,
         application.rows[0].applicant_name, startDate, endDate,
         Number(monthlyRent), Number(securityDeposit)]
      );

      const leaseId = lease.rows[0].id;

      await client.query(
        "UPDATE units SET status='occupied' WHERE organization_id=$1 AND id=$2",
        [org(req), unitId]
      );

      if (Number(securityDeposit) > 0) {
        await client.query(
          `INSERT INTO deposits (organization_id, lease_id, amount, status)
           VALUES ($1,$2,$3,'pending')`,
          [org(req), leaseId, Number(securityDeposit)]
        );
      }

      let dueDate = startDate;
      let scheduleCount = 0;

      while (dueDate < endDate && scheduleCount < 120) {
        await client.query(
          `INSERT INTO rent_schedules
            (organization_id, lease_id, due_date, amount_due, amount_paid, status)
           VALUES ($1,$2,$3,$4,0,'due')`,
          [org(req), leaseId, dueDate, Number(monthlyRent)]
        );
        scheduleCount += 1;
        dueDate = addMonths(startDate, scheduleCount);
      }

      await client.query(
        `UPDATE applications SET status='approved', reviewed_at=COALESCE(reviewed_at,NOW())
         WHERE organization_id=$1 AND id=$2`,
        [org(req), applicationId]
      );

      await client.query("COMMIT");

      return res.status(201).json({
        success: true,
        data: { ...lease.rows[0], rentSchedulesCreated: scheduleCount },
        requestId: req.requestId
      });
    } catch (error) {
      await client.query("ROLLBACK");
      return sendError(res, req, error);
    } finally {
      client.release();
    }
  }
);

// Record an idempotent rent payment and update the schedule atomically.
router.post(
  "/leases/:leaseId/rent-payments",
  requireRoles("administrator", "property_owner", "active_tenant"),
  async (req, res) => {
    const key = String(req.headers["idempotency-key"] || "").trim();
    const { rentScheduleId, amount, method = "sandbox" } = req.body;

    if (!key || key.length > 180 || !rentScheduleId ||
        !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_PAYMENT_INPUT", message: "Idempotency-Key, rentScheduleId and positive amount are required." },
        requestId: req.requestId
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const duplicate = await client.query(
        `SELECT id, lease_id, rent_schedule_id, amount, status, paid_at
         FROM payments
         WHERE organization_id=$1 AND idempotency_key=$2`,
        [org(req), key]
      );

      if (duplicate.rowCount) {
        const old = duplicate.rows[0];
        if (String(old.lease_id) !== String(req.params.leaseId) ||
            String(old.rent_schedule_id) !== String(rentScheduleId) ||
            Number(old.amount) !== Number(amount)) {
          fail(409, "IDEMPOTENCY_CONFLICT", "Idempotency key was already used with different payment data.");
        }
        await client.query("COMMIT");
        return res.json({ success: true, data: old, idempotentReplay: true, requestId: req.requestId });
      }

      const schedule = await client.query(
        `SELECT rs.id, rs.lease_id, rs.amount_due, rs.amount_paid,
                l.status AS lease_status, l.property_id, l.application_id
         FROM rent_schedules rs
         JOIN leases l ON l.organization_id=rs.organization_id AND l.id=rs.lease_id
         WHERE rs.organization_id=$1 AND rs.lease_id=$2 AND rs.id=$3
         FOR UPDATE OF rs`,
        [org(req), req.params.leaseId, rentScheduleId]
      );

      if (!schedule.rowCount) fail(404, "RENT_SCHEDULE_NOT_FOUND", "Rent schedule not found.");
      await assertLeaseAccess(client, schedule.rows[0], req);
      if (schedule.rows[0].lease_status !== "active") {
        fail(409, "LEASE_NOT_ACTIVE", "Payments require an active lease.");
      }

      const outstanding = Number(schedule.rows[0].amount_due) - Number(schedule.rows[0].amount_paid);
      if (Number(amount) > outstanding + 0.0001) {
        fail(422, "PAYMENT_EXCEEDS_BALANCE", "Payment exceeds the outstanding rent balance.");
      }

      const payment = await client.query(
        `INSERT INTO payments
          (organization_id, lease_id, rent_schedule_id, amount, currency,
           payment_method, status, paid_at, idempotency_key)
         VALUES ($1,$2,$3,$4,'INR',$5,'succeeded',NOW(),$6)
         RETURNING id, lease_id, rent_schedule_id, amount, currency,
                   payment_method, status, paid_at`,
        [org(req), req.params.leaseId, rentScheduleId, Number(amount), method, key]
      );

      const newPaid = Number(schedule.rows[0].amount_paid) + Number(amount);
      const newStatus = newPaid >= Number(schedule.rows[0].amount_due) ? "paid" : "due";

      await client.query(
        `UPDATE rent_schedules SET amount_paid=$1, status=$2
         WHERE organization_id=$3 AND lease_id=$4 AND id=$5`,
        [newPaid, newStatus, org(req), req.params.leaseId, rentScheduleId]
      );

      await client.query("COMMIT");

      return res.status(201).json({
        success: true,
        data: payment.rows[0],
        remainingBalance: Math.max(0, outstanding - Number(amount)),
        requestId: req.requestId
      });
    } catch (error) {
      await client.query("ROLLBACK");
      return sendError(res, req, error);
    } finally {
      client.release();
    }
  }
);

// List lease schedules and payment history for one organization-scoped lease.
router.get(
  "/leases/:leaseId/ledger",
  async (req, res) => {
    try {
      const lease = await pool.query(
        `SELECT id, property_id, unit_id, application_id, tenant_name, start_date, end_date,
                monthly_rent, security_deposit, status
         FROM leases WHERE organization_id=$1 AND id=$2`,
        [org(req), req.params.leaseId]
      );

      if (!lease.rowCount) fail(404, "LEASE_NOT_FOUND", "Lease not found.");
      await assertLeaseAccess(pool, lease.rows[0], req);

      const schedules = await pool.query(
        `SELECT id, due_date, amount_due, amount_paid, status
         FROM rent_schedules
         WHERE organization_id=$1 AND lease_id=$2
         ORDER BY due_date`,
        [org(req), req.params.leaseId]
      );

      const payments = await pool.query(
        `SELECT id, rent_schedule_id, amount, currency, payment_method,
                status, paid_at, created_at
         FROM payments WHERE organization_id=$1 AND lease_id=$2
         ORDER BY created_at DESC`,
        [org(req), req.params.leaseId]
      );

      return res.json({
        success: true,
        data: { lease: lease.rows[0], schedules: schedules.rows, payments: payments.rows },
        requestId: req.requestId
      });
    } catch (error) {
      return sendError(res, req, error);
    }
  }
);

module.exports = router;


