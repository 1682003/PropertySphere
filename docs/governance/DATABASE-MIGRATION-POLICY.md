# Database Migration Governance

1. Never modify an already-applied migration.
2. Create a new numbered migration for each schema change.
3. Prefer additive changes before destructive changes.
4. Preserve foreign keys and tenant isolation.
5. Use transactions where appropriate.
6. Assess indexes and table-lock implications.
7. Update database tests and schema documentation.
8. Record applied migrations in migration history.
9. Document recovery and rollback considerations.
10. Verify migration execution instead of assuming it occurred.

## Naming Convention

NNN_short_description.sql

Example:
003_add_property_status_index.sql

## Required Review

Review:

- Tables and columns.
- Primary and foreign keys.
- Unique and exclusion constraints.
- Indexes and nullability.
- Existing data compatibility.
- Tenant isolation.
- Application compatibility.
- Recovery strategy.

## Lease Integrity

Overlapping active leases for the same unit must be prevented.
Application-level checks alone are insufficient under concurrent requests.
Database constraints provide an important integrity safeguard.

## Destructive Changes

Use staged schema changes. Do not automatically drop tables or columns
during routine deployment.

## Current Project Audit Requirement

Verify that the migration runner discovers and applies every intended
migration in deterministic order. A migration file existing on disk
does not prove that it has been executed.