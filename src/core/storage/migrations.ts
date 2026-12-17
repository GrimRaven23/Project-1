/**
 * SQL migrations for TelcoQualify Enterprise.
 *
 * Applied in order at startup and tracked in `schema_migrations`. All DDL is
 * idempotent (IF NOT EXISTS) so a crash mid-migration cannot brick the next
 * boot; the migration record is written only after its statements succeed.
 *
 * Integrity invariants enforced here (not in application code alone):
 *   - siren_or_vat is UNIQUE  → duplicate customer detection survives restarts
 *   - case_number is UNIQUE
 *   - cases.customer_id REFERENCES customers(id) → no orphan cases
 *   - sites/contacts CASCADE from customers
 *   - CHECK constraints forbid negative physical counts (floors/area/staff)
 *   - completeness_percentage bounded 0..100, version bounded >= 0
 *   - audit_log is append-only (UPDATE/DELETE neutered by rules)
 */

export interface Migration {
  id: string;
  name: string;
  sql: string;
}

export const SCHEMA_MIGRATIONS_DDL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`;

export const MIGRATIONS: Migration[] = [
  {
    id: "001",
    name: "core_schema",
    sql: `
-- Identity -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT NOT NULL,
  avatar_url TEXT,
  password_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Customers ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  siren_or_vat TEXT NOT NULL UNIQUE,
  industry_segment TEXT NOT NULL CHECK (industry_segment IN ('SMB','PME','PMI','ENTERPRISE','PUBLIC_SECTOR')),
  account_manager_id TEXT NOT NULL REFERENCES users(id),
  account_manager_name TEXT NOT NULL,
  primary_contact JSONB NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customers_account_manager ON customers(account_manager_id);
CREATE INDEX IF NOT EXISTS idx_customers_company_name ON customers(company_name);

-- Contacts -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  position TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contacts_customer ON contacts(customer_id);

-- Sites ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  site_name TEXT NOT NULL,
  address TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  building_type TEXT NOT NULL,
  floors_count INT NOT NULL CHECK (floors_count >= 0),
  area_square_meters INT NOT NULL CHECK (area_square_meters >= 0),
  total_staff_count INT NOT NULL CHECK (total_staff_count >= 0),
  areas JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sites_customer ON sites(customer_id);

-- Solution cases -------------------------------------------------------
-- Scalar/indexed attributes are relational; the embedded telecom
-- sub-structures (questionnaire, assets, expert requests, BOM, offers,
-- documents) are stored as JSONB snapshots, preserving the domain model
-- exactly while still giving FK integrity, uniqueness and version control
-- on everything that identifies or constrains a case.
CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  case_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  title TEXT NOT NULL,
  assigned_commercial_id TEXT NOT NULL REFERENCES users(id),
  assigned_commercial_name TEXT NOT NULL,
  participating_expert_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  lifecycle_state TEXT NOT NULL,
  priority TEXT NOT NULL,
  classification TEXT NOT NULL,
  version INT NOT NULL DEFAULT 0 CHECK (version >= 0),
  completeness_percentage INT NOT NULL DEFAULT 0 CHECK (completeness_percentage BETWEEN 0 AND 100),
  sites JSONB NOT NULL DEFAULT '[]'::jsonb,
  existing_assets JSONB NOT NULL DEFAULT '[]'::jsonb,
  questionnaire JSONB,
  qualification_result JSONB,
  expert_requests JSONB NOT NULL DEFAULT '[]'::jsonb,
  bom_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  offers JSONB NOT NULL DEFAULT '[]'::jsonb,
  documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cases_customer ON cases(customer_id);
CREATE INDEX IF NOT EXISTS idx_cases_lifecycle ON cases(lifecycle_state);
CREATE INDEX IF NOT EXISTS idx_cases_commercial ON cases(assigned_commercial_id);

-- Audit log ------------------------------------------------------------
-- Append-only: application-level rules neuter UPDATE and DELETE so the
-- history cannot be rewritten by any code path, including bugs.
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  case_id TEXT,
  case_number TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  previous_state JSONB,
  new_state JSONB,
  ip_address TEXT,
  correlation_id TEXT NOT NULL,
  timestamp TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_case ON audit_log(case_id);
CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_log(resource, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp DESC);

DO $$ BEGIN
  CREATE RULE audit_log_no_update AS ON UPDATE TO audit_log DO INSTEAD NOTHING;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE RULE audit_log_no_delete AS ON DELETE TO audit_log DO INSTEAD NOTHING;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
`,
  },
  {
    id: "002",
    name: "rename_super_admin_to_root",
    sql: `
-- The founding administrator's role token was renamed SUPER_ADMIN -> ROOT
-- (there is exactly ONE root account per store). Idempotent: matches nothing
-- on a fresh store or one already migrated. Historical audit_log rows are
-- append-only by design and are intentionally NOT rewritten — they remain an
-- immutable record of the state at the time.
UPDATE users SET role = 'ROOT' WHERE role = 'SUPER_ADMIN';
UPDATE users SET name = 'Root Administrator' WHERE name = 'Super Administrator';
`,
  },
];
