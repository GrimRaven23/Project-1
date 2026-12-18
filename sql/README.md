# SQL Scripts

Standalone DDL for TelcoQualify Enterprise, so a database can be created
**without running the application**. The canonical source of these statements
is [`src/core/storage/migrations.ts`](../src/core/storage/migrations.ts) —
the app applies the same migrations itself at startup.

| Script | Purpose |
|--------|---------|
| `001_core_schema.sql` | `schema_migrations` tracking table + the full core schema: `users`, `customers`, `contacts`, `sites`, `cases`, `audit_log` (with indexes and the append-only audit rules) |
| `002_rename_super_admin_to_root.sql` | Renames the founding role token `SUPER_ADMIN` → `ROOT` (and its display name); a no-op on a fresh database |

All statements are **idempotent** (`IF NOT EXISTS`, guarded `DO` blocks), so
re-running a script is always safe.

## Apply

```bash
psql "$DATABASE_URL" -f sql/001_core_schema.sql
psql "$DATABASE_URL" -f sql/002_rename_super_admin_to_root.sql
```

Or simply start the app — it applies the identical statements automatically
and records them in `schema_migrations` (production refuses to start without
`DATABASE_URL`; local development uses file-backed PGlite under `.data/`).

## Keeping them in sync

The files are **generated** — never edit them by hand:

```bash
node scripts/gen-sql.mjs        # regenerate sql/ from migrations.ts
```

[`src/core/storage/sql-files.test.ts`](../src/core/storage/sql-files.test.ts)
runs in CI and fails the build the moment `sql/` drifts from `migrations.ts`
(missing migration, extra file, or any statement difference).
