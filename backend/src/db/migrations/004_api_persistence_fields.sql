-- Additive compatibility columns for the public REST resource contracts.
-- Existing rows and identifiers are preserved.
ALTER TABLE properties ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS locality VARCHAR(160) NOT NULL DEFAULT '';
ALTER TABLE properties ADD COLUMN IF NOT EXISTS monthly_rent NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS bedrooms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS bathrooms NUMERIC(3,1) NOT NULL DEFAULT 0;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS area_sqft NUMERIC(12,2);
ALTER TABLE units ADD COLUMN IF NOT EXISTS monthly_rent NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS title VARCHAR(220);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS phone VARCHAR(80);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS monthly_income NUMERIC(14,2);
ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS property_id UUID;
ALTER TABLE visits ADD COLUMN IF NOT EXISTS property_id UUID;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS property_id UUID;
ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
ALTER TABLE visits ADD COLUMN IF NOT EXISTS created_by_user_id UUID;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS property_id UUID;
ALTER TABLE leases ADD COLUMN IF NOT EXISTS tenant_name VARCHAR(180);

CREATE INDEX IF NOT EXISTS idx_properties_org_status_created ON properties(organization_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_units_org_property ON units(organization_id,property_id);
CREATE INDEX IF NOT EXISTS idx_listings_org_property ON listings(organization_id,property_id);

INSERT INTO schema_migrations(version) VALUES ('004_api_persistence_fields.sql') ON CONFLICT(version) DO NOTHING;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inquiries_org_property_fk') THEN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_org_property_fk FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='visits_org_property_fk') THEN
    ALTER TABLE visits ADD CONSTRAINT visits_org_property_fk FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='applications_org_property_fk') THEN
    ALTER TABLE applications ADD CONSTRAINT applications_org_property_fk FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='leases_org_property_fk') THEN
    ALTER TABLE leases ADD CONSTRAINT leases_org_property_fk FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inquiries_org_creator_fk') THEN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_org_creator_fk FOREIGN KEY (organization_id,created_by_user_id) REFERENCES users(organization_id,id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='visits_org_creator_fk') THEN
    ALTER TABLE visits ADD CONSTRAINT visits_org_creator_fk FOREIGN KEY (organization_id,created_by_user_id) REFERENCES users(organization_id,id);
  END IF;
END $$;
