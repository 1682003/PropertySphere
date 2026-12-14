# PropertySphere — Architecture

## Planned High-Level Architecture

### Frontend

Next.js App Router, React, TypeScript and Tailwind CSS.

### Primary Business API

Node.js and Express REST API.

### Analytics and Geospatial Service

Python, FastAPI and Pydantic.

### Persistence

PostgreSQL is the system of record.

### Background Processing

Redis with BullMQ or an appropriate Python job mechanism.

## Core Domains

- Properties and units
- Listings and search
- Inquiries and visits
- Applications and approvals
- Leases and occupants
- Rent schedules and payments
- Deposits
- Maintenance requests
- Documents and integrations

## Security Requirements

- Authentication and session management
- Refresh token rotation and revocation
- Role-based authorization
- Resource-level authorization
- Server-side validation
- Secure document access
- Tenant and ownership isolation

## Reliability Requirements

- Database transactions
- Request identifiers
- Idempotent operations
- Retry-safe background jobs
- Health and readiness endpoints
- Structured logs
- Graceful shutdown

## Data Integrity

A unit must not have overlapping active leases.

An application must not be treated as an active tenancy until the required approval and contract steps have been completed.

## Development Disclaimer

This is an educational project architecture. External integrations must use mock or sandbox services unless explicitly configured otherwise.
