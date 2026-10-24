import { NextResponse } from "next/server";
import { getDb, backendKind, query } from "@/core/storage/connection";
import { MIGRATIONS } from "@/core/storage/migrations";

/**
 * GET /api/health/ready — readiness probe.
 *
 * Unlike /api/health/liveness (is the process alive?), readiness answers "can
 * this instance serve traffic right now?". A container orchestrator should
 * only route requests here once this returns 200, and should restart the
 * instance when it stops doing so.
 *
 * Checks performed (each reported individually so an operator sees WHICH
 * dependency is unhappy):
 *   - database connectivity (SELECT 1 on the resolved backend)
 *   - all schema migrations applied (drift = the schema cannot be trusted)
 *
 * Unauthenticated by design (probes have no session), but deliberately
 * minimal: component names, booleans and timings only — no connection
 * strings, no hostnames, no error internals beyond a short reason.
 */

// Never cache a probe result — every call must observe current state.
export const dynamic = "force-dynamic";

interface CheckResult {
  ok: boolean;
  durationMs: number;
  detail?: string;
}

async function check(fn: () => Promise<string | undefined>): Promise<CheckResult> {
  const start = Date.now();
  try {
    const detail = await fn();
    return { ok: true, durationMs: Date.now() - start, ...(detail ? { detail } : {}) };
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - start,
      // Short, non-sensitive reason only (never the full stack / DSN).
      detail: err instanceof Error ? err.message.slice(0, 120) : "unknown error",
    };
  }
}

export async function GET() {
  const checks: Record<string, CheckResult> = {};

  checks.database = await check(async () => {
    const { client } = await getDb();
    const res = await client.query("SELECT 1 AS ok");
    if (res.rows[0]?.ok !== 1) throw new Error("database responded unexpectedly");
    return undefined;
  });

  // Migrations only matter if the database itself answered.
  checks.migrations = await check(async () => {
    if (!checks.database.ok) throw new Error("skipped: database unreachable");
    const { rows } = await query("SELECT id FROM schema_migrations");
    const applied = new Set(rows.map((r) => r.id as string));
    const missing = MIGRATIONS.filter((m) => !applied.has(m.id)).map((m) => m.id);
    if (missing.length) throw new Error(`missing migrations: ${missing.join(", ")}`);
    return `${applied.size} applied`;
  });

  const ready = Object.values(checks).every((c) => c.ok);

  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      timestamp: new Date().toISOString(),
      service: "telcoqualify-core",
      // Backend label tells an operator whether this instance is on
      // PostgreSQL or the embedded dev database — never the connection string.
      backend: checks.database.ok ? await backendKind().catch(() => "unknown") : "unknown",
      checks,
    },
    { status: ready ? 200 : 503 }
  );
}
