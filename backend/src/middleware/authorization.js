const { verifyAccessToken, ROLES } = require("../auth/auth-service");

function unauthorized(res, req, message = "Authentication is required.") {
  return res.status(401).json({
    success: false,
    error: { code: "UNAUTHENTICATED", message },
    requestId: req.requestId
  });
}

function forbidden(res, req, message = "You are not authorized to perform this action.") {
  return res.status(403).json({
    success: false,
    error: { code: "FORBIDDEN", message },
    requestId: req.requestId
  });
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);

  if (!match) return unauthorized(res, req);

  try {
    const payload = verifyAccessToken(match[1]);

    if (
      !payload.sub ||
      !payload.organizationId ||
      !ROLES.includes(payload.role)
    ) {
      return unauthorized(res, req, "Access token claims are invalid.");
    }

    req.auth = {
      userId: payload.sub,
      organizationId: payload.organizationId,
      role: payload.role,
      email: payload.email
    };

    return next();
  } catch (_) {
    return unauthorized(res, req, "Access token is invalid or expired.");
  }
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.auth) return unauthorized(res, req);
    if (!roles.includes(req.auth.role)) return forbidden(res, req);
    return next();
  };
}

function canAccessRecord(req, resource, action, record) {
  if (!req.auth || !record) return false;

  const role = req.auth.role;

  if (!ROLES.includes(role)) return false;

  const organizationId =
    record.organizationId ||
    record.organization_id ||
    record.orgId;

  // Every protected resource must have a verifiable organization.
  if (!organizationId) return false;

  // Organization boundary is checked BEFORE administrator privileges.
  if (String(organizationId) !== String(req.auth.organizationId)) {
    return false;
  }

  if (role === "administrator") return true;

  if (role === "property_owner") {
    const ownerId = record.ownerUserId || record.owner_user_id;
    return Boolean(ownerId && String(ownerId) === String(req.auth.userId));
  }

  if (role === "prospective_tenant") {
    const applicantId =
      record.applicantUserId ||
      record.applicant_user_id ||
      record.tenantUserId ||
      record.tenant_user_id;

    return Boolean(applicantId && String(applicantId) === String(req.auth.userId));
  }

  if (role === "active_tenant") {
    const tenantId =
      record.tenantUserId ||
      record.tenant_user_id ||
      record.occupantUserId ||
      record.occupant_user_id;

    return Boolean(tenantId && String(tenantId) === String(req.auth.userId));
  }

  // Broker and facility manager currently have organization scope.
  // Property-specific assignment enforcement is a follow-up repository task.
  if (role === "broker" || role === "facility_manager") {
    return true;
  }

  return false;
}

module.exports = {
  authenticate,
  requireRoles,
  canAccessRecord,
  unauthorized,
  forbidden
};