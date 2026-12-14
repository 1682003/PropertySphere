# Assessment 13 - Property API Documentation

## Deliverables

- OpenAPI 3.1 specification: `docs/openapi.json`
- Swagger UI: `/api/docs`
- Raw OpenAPI JSON: `/api/docs.json`
- Postman collection: `docs/PropertySphere.postman_collection.json`
- Generator: `scripts/generate-api-docs.js`
- Contract tests: `tests/openapi.test.js`

## Documented API groups

1. System: root, health, readiness and API index.
2. Authentication: bootstrap, login, refresh, logout and current user.
3. Property resources: properties, units, listings, inquiries, visits, applications, leases, rent schedules, payments and maintenance.
4. Integrations: mock geocoding, storage metadata, simulated e-signature, sandbox payment intents and simulated notifications.

Each resource documents list, create, get-by-ID, update and delete operations.

## Authentication and authorization

JWT bearer authentication is documented. Property and listing reads are public. Other resource reads require authentication. All resource writes require authentication and are subject to role and record-access checks.

The integration router has its own JWT verification middleware. Payment intent creation is restricted to property owners, active tenants and administrators, and requires an Idempotency-Key header.

## Important implementation limitations

- Resource CRUD records are stored in in-memory collections and are lost when the backend process restarts.
- Authentication users and refresh tokens are stored in PostgreSQL.
- The existence of relational database migrations does not mean generic CRUD routes are PostgreSQL-backed.
- The rental lifecycle engine is a domain module; dedicated HTTP workflow endpoints are not currently mounted.
- Maps use a fixed mock location catalogue.
- Storage integration stores metadata and content-derived hashes in memory; it is not durable object storage.
- E-signature operations are sandbox simulations with no legal effect.
- Payment intents are sandbox-only and do not charge real money.
- Notifications are queued simulations and are not delivered to external recipients.
- Broker and facility-manager authorization currently uses organization scope rather than property-specific assignments.
- Integration response envelopes are not identical to the main API response envelopes.
- The e-signature creation handler currently returns HTTP 200, despite including an `httpStatus: 201` field inside its response data.

## Local verification

Run the backend test suite with `npm test`.

Run only the documentation contract tests with `npm run docs:validate`.

Regenerate the specification and collection with `npm run docs:generate`.

## Data and safety

All examples use synthetic data. Do not use real tenant documents, payment credentials, signatures or personal data in the sandbox.