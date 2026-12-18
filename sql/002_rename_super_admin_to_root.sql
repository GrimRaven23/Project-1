-- TelcoQualify Enterprise — standalone SQL script
--
-- 002_rename_super_admin_to_root.sql — derived from src/core/storage/migrations.ts (MIGRATIONS entry 002).
-- Do not edit by hand: change migrations.ts and run `node scripts/gen-sql.mjs`.
-- src/core/storage/sql-files.test.ts fails CI if this file drifts.
--
-- Apply with:  psql "$DATABASE_URL" -f sql/002_rename_super_admin_to_root.sql
-- (the app applies the same statements itself at startup; all DDL is idempotent)
-- The founding administrator's role token was renamed SUPER_ADMIN -> ROOT
-- (there is exactly ONE root account per store). Idempotent: matches nothing
-- on a fresh store or one already migrated. Historical audit_log rows are
-- append-only by design and are intentionally NOT rewritten — they remain an
-- immutable record of the state at the time.
UPDATE users SET role = 'ROOT' WHERE role = 'SUPER_ADMIN';
UPDATE users SET name = 'Root Administrator' WHERE name = 'Super Administrator';
