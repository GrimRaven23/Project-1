/**
 * Database connection & migration runner.
 *
 * Two interchangeable backends behind one minimal query interface:
 *
 *   - DATABASE_URL set  → real PostgreSQL via `pg` (staging/production).
 *   - DATABASE_URL unset → PGlite (Postgres engine compiled to WASM), file
 *     backed under `.data/pglite`. This gives local development genuine
 *     Postgres semantics — transactions, constraints, JSONB, indexes — with
 *     zero infrastructure, and the data SURVIVES server restarts.
 *
 * SECURITY: production refuses to start without DATABASE_URL. Falling back to
 * an embedded file in production would be an unbacked, unmonitored datastore.
 *
 * The singleton lives on globalThis so Next.js dev-server HMR re-evaluations
 * reuse one connection instead of leaking a new one per hot reload.
 */

import { MIGRATIONS, SCHEMA_MIGRATIONS_DDL } from "./migrations";

export interface DbClient {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, any>[] }>;
  /**
   * Runs a multi-statement SQL script (migrations/DDL) as a single batch.
   * `query()` uses the extended protocol and rejects multiple commands, so
   * schema scripts must go through here.
   */
  exec(script: string): Promise<void>;
}

type StorageConfig =
  | { kind: "postgres"; url: string }
  | { kind: "pglite"; dataDir: string | null };

export function resolveStorageConfig(): StorageConfig {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return { kind: "postgres", url: databaseUrl };
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "[TelcoQualify] DATABASE_URL is required in production. Refusing to start with an " +
        "embedded development database. Set DATABASE_URL to your PostgreSQL connection string."
    );
  }
  // Explicit empty string → in-memory PGlite (used by integration tests).
  const dir = process.env.TELCO_PG_DATA_DIR;
  if (dir === "") return { kind: "pglite", dataDir: null };
  return { kind: "pglite", dataDir: dir ?? ".data/pglite" };
}

async function createPgClient(url: string): Promise<DbClient> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 10 });
  // surfaced by the readiness probe
  (pool as any).on?.("error", (err: Error) => {
    console.error("[TelcoQualify] Postgres pool error:", err.message);
  });
  return {
    query: async (text, params) => {
      const res = await pool.query(text, params as any[]);
      return { rows: res.rows as Record<string, any>[] };
    },
    exec: async (script) => {
      // node-postgres uses the simple query protocol when no params are bound,
      // which accepts a multi-statement script.
      await pool.query(script);
    },
  };
}

async function createPgliteClient(dataDir: string | null): Promise<DbClient> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) {
    // PGlite creates the leaf directory but not missing parents; a fresh clone
    // (or a cleaned `.data/`) must not fail with ENOENT.
    const fs = await import("node:fs/promises");
    await fs.mkdir(dataDir, { recursive: true });
  }
  const db = dataDir ? await PGlite.create(dataDir) : new PGlite();
  return {
    query: async (text, params) => {
      const res = await db.query(text, params as any[]);
      return { rows: res.rows as Record<string, any>[] };
    },
    exec: async (script) => {
      // PGlite: exec() runs the script via the simple protocol (multi-statement).
      await db.exec(script);
    },
  };
}

async function createAndMigrate(): Promise<{ client: DbClient; backend: string }> {
  const config = resolveStorageConfig();
  const client =
    config.kind === "postgres"
      ? await createPgClient(config.url)
      : await createPgliteClient(config.dataDir);

  await client.exec(SCHEMA_MIGRATIONS_DDL);
  const applied = await client.query("SELECT id FROM schema_migrations");
  const appliedIds = new Set(applied.rows.map((r) => r.id as string));

  for (const migration of MIGRATIONS) {
    if (appliedIds.has(migration.id)) continue;
    await client.exec(migration.sql);
    await client.query(
      "INSERT INTO schema_migrations (id, name, applied_at) VALUES ($1, $2, $3)",
      [migration.id, migration.name, new Date().toISOString()]
    );
    console.log(`[TelcoQualify] Applied migration ${migration.id} (${migration.name})`);
  }

  return { client, backend: config.kind === "postgres" ? "postgresql" : "pglite" };
}

const globalStore = globalThis as unknown as { __telcoDb?: Promise<{ client: DbClient; backend: string }> };

export function getDb(): Promise<{ client: DbClient; backend: string }> {
  if (!globalStore.__telcoDb) {
    globalStore.__telcoDb = createAndMigrate().catch((err) => {
      // Allow the next request to retry instead of caching a poisoned promise.
      globalStore.__telcoDb = undefined;
      throw err;
    });
  }
  return globalStore.__telcoDb;
}

/** The bare query client; every repository call goes through this. */
export async function query(text: string, params?: unknown[]): Promise<{ rows: Record<string, any>[] }> {
  const { client } = await getDb();
  return client.query(text, params);
}

/**
 * Runs `fn` inside a real transaction (BEGIN/COMMIT/ROLLBACK).
 * With the pg pool a dedicated connection is checked out for the duration so
 * every statement in the callback is guaranteed to hit the same transaction.
 */
export async function withTransaction<T>(fn: (q: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, any>[] }>) => Promise<T>): Promise<T> {
  const config = resolveStorageConfig();
  if (config.kind === "pglite") {
    const { client } = await getDb();
    await client.query("BEGIN");
    try {
      const result = await fn((text, params) => client.query(text, params));
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
  const { Pool } = await import("pg");
  // Reuse the shared pool from the singleton client by opening a dedicated one-off
  // connection through a fresh pooled client; simplest correct approach for pg.
  const pool = new Pool({ connectionString: config.url, max: 1 });
  try {
    await pool.query("BEGIN");
    const result = await fn(async (text, params) => {
      const res = await pool.query(text, params as any[]);
      return { rows: res.rows as Record<string, any>[] };
    });
    await pool.query("COMMIT");
    return result;
  } catch (err) {
    await pool.query("ROLLBACK");
    throw err;
  } finally {
    await pool.end();
  }
}

/** Backend label for the readiness probe. */
export async function backendKind(): Promise<string> {
  const { backend } = await getDb();
  return backend;
}
