# Assessment 04 - Authentication and Authorization

## Implemented

- PostgreSQL-backed organization bootstrap.
- Password hashing using bcryptjs with cost factor 12.
- Short-lived JWT access tokens.
- Opaque refresh tokens stored as SHA-256 hashes.
- Refresh-token rotation and reuse detection.
- Refresh-token revocation during logout.
- Six canonical roles:
  - property_owner
  - broker
  - prospective_tenant
  - active_tenant
  - facility_manager
  - administrator
- Deny-by-default authorization helpers.
- Organization boundary checks.
- Owner, prospective tenant and active tenant identity checks.
- Authentication audit events.
- Rate limiting on bootstrap, login and refresh endpoints.
- Bootstrap endpoint protected by a generated secret.
- PostgreSQL migration 002.

## Authentication endpoints

POST /api/v1/auth/bootstrap
POST /api/v1/auth/login
POST /api/v1/auth/refresh
POST /api/v1/auth/logout
GET  /api/v1/auth/me

Bootstrap requires the x-bootstrap-secret header. It can only be used while
the users table is empty.

## Important architecture limitation

The existing Assessment 02 business API uses an in-memory store. Authentication
and user identity are PostgreSQL-backed, but this does not automatically make
all business records persistent.

Existing records do not all contain organizationId, ownerUserId,
applicantUserId or tenantUserId. Resource authorization therefore fails closed
when the relationship cannot be established. Public property and listing reads
remain available.

Broker and facility-manager access currently uses organization-level scope.
Property-specific assignments are represented by property_assignments, but
must be populated and enforced by the future PostgreSQL repository layer.

The current lease_occupants table stores occupant email rather than user_id.
A verified user-to-occupant relationship must be introduced before claiming
complete tenant-to-lease authorization.

## Security notes

- Do not commit .env.
- Never log passwords, access tokens or refresh tokens.
- Use HTTPS in deployed environments.
- Configure CORS to exact trusted frontend origins.
- Add account lockout and email verification before public production use.
- Use PostgreSQL-backed repositories for business resources before production.
- Store browser refresh tokens in secure, HttpOnly, SameSite cookies in a
  production browser deployment rather than exposing them to JavaScript.
- The bootstrap secret must be removed or rotated after initial setup.

## Verification

Run:

npm run db:migrate
npm test
npm run test:db

Assessment 04 is not production-certified. This implementation is an educational
security foundation and requires the documented persistence and relationship
work before production deployment.