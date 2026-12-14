# PropertySphere Assessment 07 — Rental Lifecycle Engine

## Implemented domain workflows

1. Inquiry creation.
2. Inquiry-to-application conversion.
3. Duplicate application prevention for the same inquiry.
4. Application review, approval, rejection and applicant withdrawal.
5. Lease draft creation only after application approval.
6. Lease activation with overlap validation.
7. Monthly rent schedule generation.
8. Full and partial rent payment recording.
9. Outstanding rent and overdue-day calculation.
10. Lease renewal and rent schedule extension.
11. Lease expiration and termination.
12. Maintenance request creation, assignment and status transitions.
13. Domain audit event generation.

## Important business invariants

- A lease cannot be created from an unapproved application.
- A unit cannot have overlapping active leases in the same organization.
- Lease intervals use half-open date ranges [start, end).
- Adjacent leases are allowed.
- Rent payment cannot exceed the installment's outstanding balance.
- A duplicate payment against a fully paid installment is rejected.
- Maintenance status transitions are explicitly controlled.

## Verification

Run:
`node --test tests/lifecycle-engine.test.js`

## Current limitations

This assessment implements a deterministic domain engine and automated
workflow tests. It currently stores state in process memory.

It is not yet a production database-backed workflow. The engine is not
transactionally integrated with the existing PostgreSQL tables, does not
provide distributed locking, and does not yet expose authenticated HTTP
lifecycle endpoints.

The PostgreSQL schema has a separate exclusion constraint for active
lease overlap. Production lease activation must use a database transaction
and that database constraint as the final concurrency safeguard.

Payment recording here is a domain simulation, not a payment gateway.