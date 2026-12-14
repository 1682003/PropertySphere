-- PropertySphere Assessment 12
-- Enforce organization and lease relationship integrity.
-- Existing migrations are intentionally left unchanged.

-- Applications must reference listings in the same organization.
ALTER TABLE applications
    ADD CONSTRAINT applications_organization_id_id_key
    UNIQUE (organization_id, id);

ALTER TABLE listings
    ADD CONSTRAINT listings_organization_id_id_key
    UNIQUE (organization_id, id);

ALTER TABLE applications
    ADD CONSTRAINT applications_organization_listing_fk
    FOREIGN KEY (organization_id, listing_id)
    REFERENCES listings (organization_id, id);

-- A lease application must belong to the same organization.
ALTER TABLE leases
    ADD CONSTRAINT leases_organization_application_fk
    FOREIGN KEY (organization_id, application_id)
    REFERENCES applications (organization_id, id);

-- Rent schedules must reference a lease in their organization.
ALTER TABLE rent_schedules
    ADD CONSTRAINT rent_schedules_organization_lease_fk
    FOREIGN KEY (organization_id, lease_id)
    REFERENCES leases (organization_id, id);

-- Unique composite keys also allow payments to verify that
-- the referenced schedule belongs to the exact same lease.
ALTER TABLE rent_schedules
    ADD CONSTRAINT rent_schedules_org_lease_id_key
    UNIQUE (organization_id, lease_id, id);

-- Deposits must reference a lease in their organization.
ALTER TABLE deposits
    ADD CONSTRAINT deposits_organization_lease_fk
    FOREIGN KEY (organization_id, lease_id)
    REFERENCES leases (organization_id, id);

ALTER TABLE deposits
    ADD CONSTRAINT deposits_org_lease_id_key
    UNIQUE (organization_id, lease_id, id);

-- A payment's lease must belong to its organization.
ALTER TABLE payments
    ADD CONSTRAINT payments_organization_lease_fk
    FOREIGN KEY (organization_id, lease_id)
    REFERENCES leases (organization_id, id);

-- Rent payment must reference a schedule belonging to that lease.
ALTER TABLE payments
    ADD CONSTRAINT payments_organization_lease_schedule_fk
    FOREIGN KEY (organization_id, lease_id, rent_schedule_id)
    REFERENCES rent_schedules (organization_id, lease_id, id);

-- Deposit payment must reference a deposit belonging to that lease.
ALTER TABLE payments
    ADD CONSTRAINT payments_organization_lease_deposit_fk
    FOREIGN KEY (organization_id, lease_id, deposit_id)
    REFERENCES deposits (organization_id, lease_id, id);

CREATE INDEX IF NOT EXISTS idx_applications_org_listing
    ON applications (organization_id, listing_id);

CREATE INDEX IF NOT EXISTS idx_rent_schedules_org_lease
    ON rent_schedules (organization_id, lease_id);

CREATE INDEX IF NOT EXISTS idx_deposits_org_lease
    ON deposits (organization_id, lease_id);

CREATE INDEX IF NOT EXISTS idx_payments_org_lease
    ON payments (organization_id, lease_id);