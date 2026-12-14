# Assessment 02 - Property Backend APIs

## Implemented resource groups

1. Properties
2. Units
3. Listings
4. Inquiries
5. Visits
6. Applications
7. Leases
8. Rent schedules
9. Payments
10. Maintenance

## Supported operations

Each resource supports collection retrieval, retrieval by ID,
creation, partial update and deletion.

Collection endpoints support pagination and basic filtering.

## Engineering controls

- Express modular routing
- Zod request validation
- Helmet security headers
- CORS configuration
- API rate limiting
- Request correlation IDs
- Structured error responses
- Health and readiness endpoints
- Graceful shutdown
- Automated Supertest tests

## Persistence limitation

The current repository uses an in-memory data store.
Data resets when the server restarts.

PostgreSQL persistence, authentication, authorization,
record-level access control and transaction management
are not claimed as completed here.

All records are synthetic educational data.