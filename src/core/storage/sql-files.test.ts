import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MIGRATIONS, SCHEMA_MIGRATIONS_DDL } from "./migrations";

/**
 * The standalone scripts in sql/ exist so operators can create a database
 * without running the app — but migrations.ts stays the single source of
 * truth (the app applies those exact statements at startup). This test keeps
 * the two representations byte-equivalent modulo formatting:
 *
 *   - every migration has exactly one sql/<id>_<name>.sql file, in order;
 *   - no stray .sql files exist alongside them;
 *   - each file contains exactly its migration's statements (plus, for the
 *     first migration, the schema_migrations bootstrap DDL so one file can
 *     create a database from nothing) — comments and whitespace excluded.
 *
 * Regenerate after editing MIGRATIONS: `node scripts/gen-sql.mjs`.
 */
const sqlDir = fileURLToPath(new URL("../../../sql/", import.meta.url));

/** Drop SQL comment lines and collapse whitespace so formatting never matters. */
const norm = (sql: string): string =>
  sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .replace(/\s+/g, " ")
    .trim();

describe("sql/ scripts stay in sync with MIGRATIONS", () => {
  const files = readdirSync(sqlDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  it("has exactly one file per migration, named <id>_<name>.sql", () => {
    expect(files).toEqual(MIGRATIONS.map((m) => `${m.id}_${m.name}.sql`));
  });

  it.each(MIGRATIONS.map((m) => [`${m.id}_${m.name}.sql`, m] as const))(
    "%s matches its migration statement-for-statement",
    (fileName, migration) => {
      const onDisk = norm(readFileSync(`${sqlDir}${fileName}`, "utf8"));
      const expected = norm(
        migration.id === MIGRATIONS[0].id
          ? `${SCHEMA_MIGRATIONS_DDL}\n${migration.sql}`
          : migration.sql
      );
      expect(onDisk).toBe(expected);
    }
  );
});
