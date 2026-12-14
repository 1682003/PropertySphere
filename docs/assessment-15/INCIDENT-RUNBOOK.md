# Assessment 15 — Incident Simulation, Root Cause and Recovery

## Scope and execution model

This assessment runs controlled incidents against the PropertySphere backend's
synthetic in-memory services and verifies safeguards with automated regression
tests. It does not simulate real tenant data, charge real money, or expose real
documents.

## Incident 1 — Incorrect property availability

**Reproduction:** Attempt to mark a unit or property as `Available` while an
active lease exists for that unit.

**Root cause:** Generic resource PATCH previously validated the requested
status but did not reconcile it against active lease records.

**Correction:** The resource router now rejects availability restoration for
units with active leases. Property availability is also rejected when any
child unit has an active lease.

**Expected response:** HTTP 409 with
`ACTIVE_LEASE_AVAILABILITY_CONFLICT`.

**Regression:** A15 tests exercise unit and property availability conflict
detection. An authenticated Supertest HTTP regression also sends a real
`PATCH /api/v1/properties/:id` request with an active child-unit lease and
asserts HTTP 409, the structured conflict code, and unchanged property state.

**Prevention:** Availability must be derived from lease/unit state in a
database-backed transaction. Do not treat a manually editable status as the
authoritative tenancy record.

## Incident 2 — Duplicate rental application

**Reproduction:** Convert the same inquiry to an application more than once.

**Root cause:** Repeated conversion attempts can be submitted by clients after
timeouts or duplicate clicks.

**Existing protection:** Inquiry state transition and duplicate application
checks in the lifecycle engine.

**Verification:** The A15 regression test checks that the second conversion
fails, application count remains unchanged, and no second submission audit
event is recorded.

**Prevention:** Persist a unique idempotency/business key in PostgreSQL and
enforce it transactionally. The current lifecycle engine is in-memory, so
its protection is not a cross-process concurrency guarantee.

## Incident 3 — Rent payment mismatch

**Reproduction:** Submit a payment greater than the outstanding installment,
then attempt to submit a second full payment for an already-paid installment.

**Root cause:** Duplicate callbacks, retries, or incorrect amounts can cause
ledger divergence if the rent balance is updated before validation.

**Correction/controls:** The lifecycle engine validates positive amounts,
rejects overpayment, and rejects a second payment against a paid installment
before changing the schedule.

**Verification:** A15 tests compare the installment and audit event count
before and after rejected payment attempts.

**Prevention:** Payment provider callbacks must be idempotent and reconciled
against a persistent payment ledger in a single database transaction.
The current payment integration is a mock sandbox and is not linked to a
real gateway or the PostgreSQL rent ledger.

## Incident 4 — Document exposure

**Reproduction:** A different user in the same organization attempts to read
another user's uploaded document.

**Root cause:** Organization-level isolation alone is not sufficient for
private lease and identity documents.

**Correction:** Document metadata retrieval is limited to the uploader or an
organization administrator until document-to-property/lease ACLs are
implemented.

**Verification:** A15 tests confirm same-organization unrelated-user access
is denied, uploader access works, administrator access works, and
cross-organization access remains denied.

**Prevention:** Implement persisted document ownership and parent-resource
authorization before enabling shared tenant/owner/broker document workflows.
This interim restriction is intentionally conservative.

## Incident 5 — Failed lease activation

**Reproduction:** Attempt to activate a draft lease after its application is
rejected, or activate a lease whose dates overlap another active lease.

**Root cause:** A lease activation attempt may become invalid after draft
creation because application state or unit availability changed.

**Existing controls:** Activation rechecks application approval and active
lease overlap before changing lease state or generating rent installments.
PostgreSQL also has an exclusion constraint for overlapping active lease
periods.

**Verification:** A15 tests assert failed activation leaves the draft lease,
rent schedule collection, and audit event count unchanged.

**Prevention:** Perform lease activation, rent schedule creation, and unit
availability changes in one database transaction. Retain the PostgreSQL
exclusion constraint as the final concurrency safeguard.

## Evidence and limitations

- The A15 incident tests use synthetic identities and records.
- Lifecycle engine and generic resource store are in-memory.
- PostgreSQL schema constraints do not make the in-memory engine transactional.
- Payment integration is simulated; no real money is charged.
- Document storage remains a memory adapter; this change restricts metadata
  retrieval but does not implement encrypted object storage or persisted ACLs.
- No public production deployment or real tenant data is involved.
- A passing test suite is evidence for the tested behavior, not a production
  compliance or security certification.
