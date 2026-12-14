# Assessment 03 - Database Verification Evidence

## PostgreSQL Infrastructure
- PostgreSQL 16 Docker container: propertiesphere-postgres
- Database: propertiesphere
- Host binding: 127.0.0.1:55437
- Persistent volume: propertiesphere_postgres_data

## Migration Execution
- SQL migration: src/db/migrations/001_initial_property_schema.sql
- Node migration runner: src/db/migrate.js
- Connection pool: src/db/pool.js
- Environment configuration: backend .env

## Automated Integration Tests
- PostgreSQL connectivity
- Required relational tables
- Migration history
- Lease exclusion constraint
- Organization-scoped ownership
- Cross-organization ownership rejection
- Overlapping active lease rejection
- Adjacent lease date range acceptance
- Invalid unit foreign-key rejection

## Test Data
All integration-test records are created inside a transaction and rolled back after execution. No permanent business records are added by the test.

## Important Limitation
The Assessment 02 REST API still requires repository integration with PostgreSQL. The presence of a relational schema and a working database pool does not by itself establish API persistence.