ALTER TABLE users
ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    replaced_by UUID REFERENCES refresh_tokens(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_ip INET
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user
ON refresh_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expiry
ON refresh_tokens(expires_at);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_active
ON refresh_tokens(user_id, expires_at)
WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_org_role
ON users(organization_id, role);

CREATE TABLE IF NOT EXISTS authorization_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id),
    actor_user_id UUID REFERENCES users(id),
    event_type VARCHAR(80) NOT NULL,
    resource_type VARCHAR(80),
    resource_id VARCHAR(180),
    request_id VARCHAR(120),
    ip_address INET,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_authorization_events_org_date
ON authorization_events(organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_authorization_events_actor
ON authorization_events(actor_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS property_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    property_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assignment_role VARCHAR(40) NOT NULL
        CHECK (assignment_role IN ('broker', 'facility_manager')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, property_id, user_id, assignment_role),
    FOREIGN KEY (organization_id, property_id)
        REFERENCES properties(organization_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_property_assignments_user
ON property_assignments(organization_id, user_id);