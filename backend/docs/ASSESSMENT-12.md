# Assessment 12 - Property Workflow Testing

## Objective

Validate critical PropertySphere rental workflows and database integrity,
including application processing, lease lifecycle, rent schedules, deposits,
payments, tenant isolation, and maintenance transitions.

## Implemented Test Coverage

### 1. Workflow Unit Regression Tests

File: `tests/workflow-regression.test.js`

25 regression tests cover:

- Inquiry identity and required organization information.
- Application creation from valid inquiries.
- Rejection of unknown inquiries.
- Rejection of approval after application rejection.
- Applicant ownership checks during withdrawal.
- Lease date validation.
- Monthly rent and security deposit validation.
- Prevention of repeated lease activation.
- Rent payment validation.
- Unknown lease and rent schedule rejection.
- Expired lease payment rejection.
- Lease renewal date validation.
- Lease termination reason and audit events.
- Maintenance assignment validation.
- Maintenance status transition rules.
- Maintenance audit history.

### 2. PostgreSQL Workflow Integration Tests

File: `tests/workflow-database.test.js`

7 tests validate:

- Valid application, lease, rent schedule, deposit and payment records.
- Application cannot reference another organization's listing.
- Lease cannot reference another organization's application.
- Rent schedules and deposits cannot reference another organization's lease.
- Payment cannot reference another organization's lease.
- Payment cannot attach another lease's rent schedule.
- Payment must reference exactly one payment target.

The existing `tests/database.test.js` adds four database integrity tests.

### 3. Database Migration

Migration:

`src/db/migrations/003_workflow_tenant_integrity.sql`

The migration adds organization-scoped composite foreign-key constraints
for workflow relationships.

Verified constraints:

- applications_organization_listing_fk
- leases_organization_application_fk
- rent_schedules_organization_lease_fk
- deposits_organization_lease_fk
- payments_organization_lease_fk
- payments_organization_lease_schedule_fk
- payments_organization_lease_deposit_fk

Migration history confirms that migrations 001, 002 and 003 are recorded.

### 4. Verification Results

Observed successful execution:

| Verification | Result |
| --- | ---: |
| Workflow unit regression tests | 25 passed |
| PostgreSQL workflow regression tests | 7 passed |
| Existing PostgreSQL database tests | 4 passed |
| Combined PostgreSQL integration tests | 11 passed |
| Complete backend regression suite | 95 passed |
| Backend regression failures | 0 |
| PostgreSQL integration failures | 0 |
| Tenant integrity constraints | 7 verified |

Commands used:

- `npm run db:migrate`
- `npm run test:db`
- `npm test`

The complete backend regression run reported 95 tests passed and zero failures.

## Integrity Decisions

The database uses composite organization-scoped foreign keys to prevent
workflow records from referencing resources belonging to another organization.

The existing lease exclusion constraint prevents overlapping active leases
for the same organization and unit. Its date range uses half-open interval
semantics, allowing adjacent lease periods.

Payments must reference exactly one target: either a rent schedule or a
deposit, but not both and not neither.

## Known Limitations

This assessment improves database constraints and regression coverage.
It does not establish that every business workflow is fully PostgreSQL-backed.

The rental lifecycle engine still contains in-memory state. The generic
resource API also retains in-memory persistence in its current implementation.

The database tests validate relational constraints and tenant-scoped
relationships. They do not prove complete transactional orchestration of
application approval, lease activation, rent collection, deposit refunds,
and maintenance processing through authenticated HTTP endpoints.

Application duplicate handling is covered by the lifecycle engine's
regression tests. A universal database uniqueness constraint was not added,
because reapplication after rejection or withdrawal requires an explicit
business policy.

Payment records in this assessment use synthetic test data. No real money
is charged or transferred.

## Assessment Status

Assessment 12 workflow regression and database integrity checks have passed.

The remaining persistence and HTTP integration limitations are documented
rather than represented as completed production functionality.