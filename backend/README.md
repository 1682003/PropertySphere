# PropertySphere Backend

PropertySphere modular REST API.

Stack: Node.js, Express, Zod, Helmet, CORS, Express Rate Limit and Supertest.

Default address: http://127.0.0.1:14013

Health endpoint: /health

Readiness endpoint: /ready

API index: /api/v1

Resource endpoints:

- /api/v1/properties
- /api/v1/units
- /api/v1/listings
- /api/v1/inquiries
- /api/v1/visits
- /api/v1/applications
- /api/v1/leases
- /api/v1/rentSchedules
- /api/v1/payments
- /api/v1/maintenance

IMPORTANT: This assessment currently uses an in-memory repository.
It is not durable production storage. PostgreSQL integration,
authentication and resource-level authorization are subsequent tasks.