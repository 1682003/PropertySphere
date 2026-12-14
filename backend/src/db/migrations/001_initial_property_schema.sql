CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(180) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(180) NOT NULL,
    role VARCHAR(40) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, email),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    title VARCHAR(220) NOT NULL,
    description TEXT,
    property_type VARCHAR(60) NOT NULL,
    address_line TEXT NOT NULL,
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100),
    postal_code VARCHAR(20),
    country VARCHAR(80) NOT NULL DEFAULT 'India',
    latitude NUMERIC(10,7),
    longitude NUMERIC(10,7),
    status VARCHAR(40) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS property_owners (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    property_id UUID NOT NULL,
    owner_user_id UUID NOT NULL,
    ownership_percentage NUMERIC(5,2) NOT NULL DEFAULT 100,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organization_id, property_id)
        REFERENCES properties(organization_id, id),
    FOREIGN KEY (organization_id, owner_user_id)
        REFERENCES users(organization_id, id),
    CHECK (ownership_percentage > 0 AND ownership_percentage <= 100)
);

CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    property_id UUID NOT NULL,
    unit_number VARCHAR(80) NOT NULL,
    bedrooms INTEGER NOT NULL DEFAULT 0,
    bathrooms NUMERIC(3,1) NOT NULL DEFAULT 0,
    area_sqft NUMERIC(12,2),
    status VARCHAR(40) NOT NULL DEFAULT 'available',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organization_id, property_id)
        REFERENCES properties(organization_id, id),
    UNIQUE (organization_id, property_id, unit_number),
    UNIQUE (organization_id, id),
    CHECK (bedrooms >= 0),
    CHECK (bathrooms >= 0),
    CHECK (area_sqft IS NULL OR area_sqft > 0)
);

CREATE TABLE IF NOT EXISTS listings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    property_id UUID NOT NULL,
    unit_id UUID,
    listing_type VARCHAR(30) NOT NULL,
    asking_price NUMERIC(14,2) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'draft',
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organization_id, property_id)
        REFERENCES properties(organization_id, id),
    FOREIGN KEY (organization_id, unit_id)
        REFERENCES units(organization_id, id),
    CHECK (asking_price >= 0)
);

CREATE TABLE IF NOT EXISTS inquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    listing_id UUID NOT NULL REFERENCES listings(id),
    prospect_name VARCHAR(180) NOT NULL,
    prospect_email VARCHAR(255),
    message TEXT,
    status VARCHAR(40) NOT NULL DEFAULT 'new',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    listing_id UUID NOT NULL REFERENCES listings(id),
    prospect_name VARCHAR(180) NOT NULL,
    scheduled_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'scheduled',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    listing_id UUID NOT NULL REFERENCES listings(id),
    applicant_user_id UUID,
    applicant_name VARCHAR(180) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'submitted',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    FOREIGN KEY (organization_id, applicant_user_id)
        REFERENCES users(organization_id, id)
);

CREATE TABLE IF NOT EXISTS leases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    unit_id UUID NOT NULL,
    application_id UUID REFERENCES applications(id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    monthly_rent NUMERIC(14,2) NOT NULL,
    security_deposit NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(40) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organization_id, unit_id)
        REFERENCES units(organization_id, id),
    CHECK (end_date > start_date),
    CHECK (monthly_rent >= 0),
    CHECK (security_deposit >= 0),
    UNIQUE (organization_id, id)
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leases_no_overlapping_active_periods'
    ) THEN
        ALTER TABLE leases
        ADD CONSTRAINT leases_no_overlapping_active_periods
        EXCLUDE USING gist (
            organization_id WITH =,
            unit_id WITH =,
            daterange(start_date, end_date, '[)') WITH &&
        )
        WHERE (status = 'active');
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS lease_occupants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    lease_id UUID NOT NULL REFERENCES leases(id),
    occupant_name VARCHAR(180) NOT NULL,
    occupant_email VARCHAR(255),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rent_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    lease_id UUID NOT NULL REFERENCES leases(id),
    due_date DATE NOT NULL,
    amount_due NUMERIC(14,2) NOT NULL,
    amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (amount_due >= 0),
    CHECK (amount_paid >= 0)
);

CREATE TABLE IF NOT EXISTS deposits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    lease_id UUID NOT NULL REFERENCES leases(id),
    amount NUMERIC(14,2) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    received_at TIMESTAMPTZ,
    refunded_at TIMESTAMPTZ,
    CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    lease_id UUID NOT NULL REFERENCES leases(id),
    rent_schedule_id UUID REFERENCES rent_schedules(id),
    deposit_id UUID REFERENCES deposits(id),
    amount NUMERIC(14,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    payment_method VARCHAR(40),
    external_reference VARCHAR(180),
    status VARCHAR(40) NOT NULL DEFAULT 'pending',
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (amount > 0),
    CHECK (
        (rent_schedule_id IS NOT NULL AND deposit_id IS NULL)
        OR
        (rent_schedule_id IS NULL AND deposit_id IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS maintenance_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    property_id UUID NOT NULL,
    unit_id UUID,
    reported_by UUID,
    title VARCHAR(220) NOT NULL,
    description TEXT,
    priority VARCHAR(30) NOT NULL DEFAULT 'normal',
    status VARCHAR(40) NOT NULL DEFAULT 'open',
    assigned_to UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (organization_id, property_id)
        REFERENCES properties(organization_id, id),
    FOREIGN KEY (organization_id, unit_id)
        REFERENCES units(organization_id, id),
    FOREIGN KEY (organization_id, reported_by)
        REFERENCES users(organization_id, id),
    FOREIGN KEY (organization_id, assigned_to)
        REFERENCES users(organization_id, id)
);

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    property_id UUID REFERENCES properties(id),
    lease_id UUID REFERENCES leases(id),
    uploaded_by UUID REFERENCES users(id),
    document_type VARCHAR(60) NOT NULL,
    storage_key TEXT NOT NULL,
    visibility VARCHAR(30) NOT NULL DEFAULT 'restricted',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    actor_user_id UUID REFERENCES users(id),
    event_type VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_properties_org_city
    ON properties(organization_id, city);

CREATE INDEX IF NOT EXISTS idx_properties_status
    ON properties(status);

CREATE INDEX IF NOT EXISTS idx_units_property
    ON units(organization_id, property_id);

CREATE INDEX IF NOT EXISTS idx_listings_status
    ON listings(organization_id, status);

CREATE INDEX IF NOT EXISTS idx_inquiries_listing
    ON inquiries(organization_id, listing_id);

CREATE INDEX IF NOT EXISTS idx_applications_status
    ON applications(organization_id, status);

CREATE INDEX IF NOT EXISTS idx_leases_unit_dates
    ON leases(organization_id, unit_id, start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_rent_schedules_due
    ON rent_schedules(organization_id, due_date, status);

CREATE INDEX IF NOT EXISTS idx_payments_status
    ON payments(organization_id, status);

CREATE INDEX IF NOT EXISTS idx_maintenance_status
    ON maintenance_requests(organization_id, status);

CREATE INDEX IF NOT EXISTS idx_audit_events_created
    ON audit_events(organization_id, created_at DESC);

INSERT INTO schema_migrations(version)
VALUES ('001_initial_property_schema.sql')
ON CONFLICT (version) DO NOTHING;