#!/usr/bin/env node
/**
 * Regenerates the standalone SQL scripts in sql/ from the canonical
 * migration source, src/core/storage/migrations.ts.
 *
 * Why this exists: operators asked for plain .sql files that can create the
 * database without running the app. The application still applies the very
 * same statements itself at startup (tracked in `schema_migrations`), so the
 * two representations must never drift — src/core/storage/sql-files.test.ts
 * fails CI the moment they do, and this script is how you fix it after
 * editing MIGRATIONS.
 *
 * Usage: node scripts/gen-sql.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "src", "core", "storage", "migrations.ts"), "utf8");

const ddl = source.match(/SCHEMA_MIGRATIONS_DDL = `([^`]*)`;/)?.[1];
if (!ddl) {
  throw new Error("SCHEMA_MIGRATIONS_DDL not found in migrations.ts");
}

const entries = [...source.matchAll(/id: "(\d+)",\s*name: "([\w-]+)",\s*sql: `([^`]*)`,/g)];
if (entries.length === 0) {
  throw new Error("no MIGRATIONS entries found in migrations.ts");
}

mkdirSync(join(root, "sql"), { recursive: true });

for (const [, id, name, sql] of entries) {
  const header = [
    "-- TelcoQualify Enterprise — standalone SQL script",
    "--",
    `-- ${id}_${name}.sql — derived from src/core/storage/migrations.ts (MIGRATIONS entry ${id}).`,
    "-- Do not edit by hand: change migrations.ts and run `node scripts/gen-sql.mjs`.",
    "-- src/core/storage/sql-files.test.ts fails CI if this file drifts.",
    "--",
    `-- Apply with:  psql "$DATABASE_URL" -f sql/${id}_${name}.sql`,
    "-- (the app applies the same statements itself at startup; all DDL is idempotent)",
    ""
  ].join("\n");

  // The bootstrap tracking table joins the initial schema so this one file
  // alone can create a database from nothing.
  const body =
    id === entries[0][1] ? `${ddl.trim()}\n\n${sql.trim()}\n` : `${sql.trim()}\n`;

  const fileName = `${id}_${name}.sql`;
  writeFileSync(join(root, "sql", fileName), header + body, "utf8");
  console.log(`wrote sql/${fileName}`);
}
