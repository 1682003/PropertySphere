ALTER TABLE payments ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(180);

CREATE UNIQUE INDEX IF NOT EXISTS payments_org_idempotency_key_uq
ON payments(organization_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS leases_one_per_application_uq
ON leases(organization_id, application_id)
WHERE application_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS rent_schedules_org_due_idx
ON rent_schedules(organization_id, due_date, status);

CREATE INDEX IF NOT EXISTS leases_org_unit_status_idx
ON leases(organization_id, unit_id, status);

INSERT INTO schema_migrations(version)
VALUES ('005_lifecycle_transactions.sql')
ON CONFLICT(version) DO NOTHING;
