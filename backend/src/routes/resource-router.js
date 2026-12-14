const express = require("express");
const { schemas } = require("../schemas/schemas");
const store = require("../data/store");
const {
  authenticate,
  canAccessRecord,
  forbidden
} = require("../middleware/authorization");

const PUBLIC_READ_RESOURCES = new Set(["properties", "listings"]);


function hasActiveLeaseConflict(resource, existing, requestedStatus) {
  if (requestedStatus !== "Available") return false;

  const leases = store.list("leases") || [];
  const activeLeases = leases.filter(lease =>
    String(lease.status || "").toLowerCase() === "active"
  );

  if (resource === "units") {
    return activeLeases.some(lease =>
      String(lease.unitId || lease.unit_id) === String(existing.id)
    );
  }

  if (resource === "properties") {
    const units = store.list("units", { propertyId: existing.id }) || [];
    const unitIds = new Set(units.map(unit => String(unit.id)));

    return activeLeases.some(lease =>
      unitIds.has(String(lease.unitId || lease.unit_id))
    );
  }

  return false;
}
function createResourceRouter(resource) {
  const router = express.Router();
  const schema = schemas[resource];

  function requireResourceRead(req, res, next) {
    if (PUBLIC_READ_RESOURCES.has(resource) && req.method === "GET") {
      return next();
    }

    return authenticate(req, res, next);
  }

  function requireResourceWrite(req, res, next) {
    return authenticate(req, res, next);
  }

  router.get("/", requireResourceRead, (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

    const filters = {};

    for (const key of ["city", "status", "propertyId", "leaseId", "q"]) {
      if (typeof req.query[key] === "string") filters[key] = req.query[key];
    }

    let records = store.list(resource, filters) || [];

    if (req.auth) {
      if (req.auth.role !== "administrator") {
        records = records.filter(record =>
          canAccessRecord(req, resource, "read", record)
        );
      } else {
        records = records.filter(record => {
          const org = record.organizationId || record.organization_id || record.orgId;
          return !org || String(org) === String(req.auth.organizationId);
        });
      }
    } else if (!PUBLIC_READ_RESOURCES.has(resource)) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
        requestId: req.requestId
      });
    }

    const total = records.length;

    res.json({
      success: true,
      data: records.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      },
      requestId: req.requestId
    });
  });

  router.get("/:id", requireResourceRead, (req, res) => {
    const record = store.findById(resource, req.params.id);

    if (!record) {
      return res.status(404).json({
        success: false,
        error: { code: "RESOURCE_NOT_FOUND", message: `${resource} record not found.` },
        requestId: req.requestId
      });
    }

    if (req.auth && !canAccessRecord(req, resource, "read", record)) {
      if (req.auth.role !== "administrator") return forbidden(res, req);
      const org = record.organizationId || record.organization_id || record.orgId;
      if (org && String(org) !== String(req.auth.organizationId)) return forbidden(res, req);
    }

    if (!req.auth && !PUBLIC_READ_RESOURCES.has(resource)) {
      return res.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
        requestId: req.requestId
      });
    }

    res.json({ success: true, data: record, requestId: req.requestId });
  });

  router.post("/", requireResourceWrite, (req, res) => {
    const parsed = schema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: parsed.error.issues.map(issue => ({
            field: issue.path.join("."),
            message: issue.message
          }))
        },
        requestId: req.requestId
      });
    }

    if (req.auth.role === "prospective_tenant" &&
        !["inquiries", "visits", "applications"].includes(resource)) {
      return forbidden(res, req);
    }

    if (req.auth.role === "active_tenant" &&
        !["maintenance"].includes(resource)) {
      return forbidden(res, req);
    }

    if (req.auth.role === "property_owner" &&
        !["properties", "units", "listings", "maintenance"].includes(resource)) {
      return forbidden(res, req);
    }

    const record = store.create(resource, {
      ...parsed.data,
      organizationId: req.auth.organizationId,
      createdByUserId: req.auth.userId,
      ...(req.auth.role === "property_owner" && resource === "properties"
        ? { ownerUserId: req.auth.userId }
        : {})
    });

    res.status(201).json({
      success: true,
      data: record,
      requestId: req.requestId
    });
  });

  router.patch("/:id", requireResourceWrite, (req, res) => {
    const existing = store.findById(resource, req.params.id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: { code: "RESOURCE_NOT_FOUND", message: `${resource} record not found.` },
        requestId: req.requestId
      });
    }

    if (!canAccessRecord(req, resource, "update", existing)) {
      return forbidden(res, req, "You cannot update this resource.");
    }

    if (
      ["units", "properties"].includes(resource) &&
      hasActiveLeaseConflict(resource, existing, req.body && req.body.status)
    ) {
      return res.status(409).json({
        success: false,
        error: {
          code: "ACTIVE_LEASE_AVAILABILITY_CONFLICT",
          message: "A resource with an active lease cannot be marked Available."
        },
        requestId: req.requestId
      });
    }
    const parsed = schema.safeParse({
      ...existing,
      ...req.body
    });

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Updated record validation failed.",
          details: parsed.error.issues.map(issue => ({
            field: issue.path.join("."),
            message: issue.message
          }))
        },
        requestId: req.requestId
      });
    }

    const safeData = {
      ...parsed.data,
      organizationId: req.auth.organizationId,
      createdByUserId: existing.createdByUserId
    };

    res.json({
      success: true,
      data: store.update(resource, req.params.id, safeData),
      requestId: req.requestId
    });
  });

  router.delete("/:id", requireResourceWrite, (req, res) => {
    const existing = store.findById(resource, req.params.id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: { code: "RESOURCE_NOT_FOUND", message: `${resource} record not found.` },
        requestId: req.requestId
      });
    }

    if (!canAccessRecord(req, resource, "delete", existing)) {
      return forbidden(res, req, "You cannot delete this resource.");
    }

    const record = store.remove(resource, req.params.id);

    res.json({
      success: true,
      data: { id: record.id, deleted: true },
      requestId: req.requestId
    });
  });

  return router;
}

module.exports = { createResourceRouter, hasActiveLeaseConflict };
