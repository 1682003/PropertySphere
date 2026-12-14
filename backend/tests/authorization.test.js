const test = require("node:test");
const assert = require("node:assert/strict");
const {
  ROLES,
  verifyAccessToken
} = require("../src/auth/auth-service");
const {
  canAccessRecord
} = require("../src/middleware/authorization");

test("authorization defines all six PropertySphere roles", () => {
  assert.deepEqual(ROLES, [
    "property_owner",
    "broker",
    "prospective_tenant",
    "active_tenant",
    "facility_manager",
    "administrator"
  ]);
});

test("resource authorization rejects missing identity", () => {
  assert.equal(canAccessRecord({}, "properties", "read", { id: "x" }), false);
});

test("resource authorization enforces owner identity", () => {
  const req = {
    auth: {
      userId: "owner-1",
      organizationId: "org-1",
      role: "property_owner"
    }
  };

  assert.equal(
    canAccessRecord(req, "properties", "read", {
      id: "p-1",
      organizationId: "org-1",
      ownerUserId: "owner-1"
    }),
    true
  );

  assert.equal(
    canAccessRecord(req, "properties", "read", {
      id: "p-2",
      organizationId: "org-1",
      ownerUserId: "owner-2"
    }),
    false
  );
});

test("resource authorization rejects cross-organization records", () => {
  const req = {
    auth: {
      userId: "admin-1",
      organizationId: "org-1",
      role: "administrator"
    }
  };

  assert.equal(
    canAccessRecord(req, "properties", "read", {
      organizationId: "org-2"
    }),
    false
  );
});

test("prospective tenants can only access their own application records", () => {
  const req = {
    auth: {
      userId: "tenant-1",
      organizationId: "org-1",
      role: "prospective_tenant"
    }
  };

  assert.equal(
    canAccessRecord(req, "applications", "read", {
      organizationId: "org-1",
      applicantUserId: "tenant-1"
    }),
    true
  );

  assert.equal(
    canAccessRecord(req, "applications", "read", {
      organizationId: "org-1",
      applicantUserId: "tenant-2"
    }),
    false
  );
});

test("active tenants can only access their own lease-linked records", () => {
  const req = {
    auth: {
      userId: "tenant-1",
      organizationId: "org-1",
      role: "active_tenant"
    }
  };

  assert.equal(
    canAccessRecord(req, "maintenance", "read", {
      organizationId: "org-1",
      tenantUserId: "tenant-1"
    }),
    true
  );

  assert.equal(
    canAccessRecord(req, "maintenance", "read", {
      organizationId: "org-1",
      tenantUserId: "tenant-2"
    }),
    false
  );
});

test("unknown roles cannot be granted resource access", () => {
  const req = {
    auth: {
      userId: "x",
      organizationId: "org-1",
      role: "unknown"
    }
  };

  assert.equal(
    canAccessRecord(req, "properties", "read", {
      organizationId: "org-1",
      ownerUserId: "x"
    }),
    false
  );
});