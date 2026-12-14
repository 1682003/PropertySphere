# Assessment 03 - Property Relational Database

## Database Infrastructure
- PostgreSQL 16
- Docker container: propertiesphere-postgres
- Host binding: 127.0.0.1:55437
- Database: propertiesphere
- Persistent volume: propertiesphere_postgres_data

## Relational Data Model
The initial schema contains organizations, users, properties, property owners, units, listings, inquiries, visits, applications, leases, lease occupants, rent schedules, deposits, payments, maintenance requests, documents, audit events and migration history.

## Data Integrity
The schema uses UUID primary keys, foreign keys, unique constraints, check constraints, indexes and organization-scoped relationships in core property and unit ownership records.

## Lease Overlap Protection
An exclusion constraint named leases_no_overlapping_active_periods prevents overlapping active lease date ranges for the same organization and unit.

Date intervals use half-open ranges: [start_date, end_date).

## Migration
The initial SQL migration is stored at:
src/db/migrations/001_initial_property_schema.sql

The Node.js migration runner is:
src/db/migrate.js

The PostgreSQL connection pool is:
src/db/pool.js

## Important Limitation
The Assessment 02 REST API currently uses its in-memory repository. Creating this PostgreSQL schema does not automatically connect those API routes to PostgreSQL. Repository integration and end-to-end persistence verification remain necessary.

## Data and Environment
This is an educational implementation using synthetic data. It is not a production property-management deployment.