import { describe, it, expect, beforeAll, vi } from "vitest";

/**
 * Demo-fixture purge tests — the default-off store hygiene.
 *
 * With ALLOW_DEMO_DATA unset (the default everywhere), a store that still
 * contains leftovers from an earlier opt-in run must be cleaned at startup:
 * demo personas and "(Demo)" customers/cases are removed, while REAL records
 * that reference a demo persona survive by being re-pointed at the founding
 * ROOT account (both FK columns are NOT NULL — a plain DELETE would violate
 * the constraint, which is exactly the bug this file regression-covers).
 */

// Must be set before the storage layer is first queried. An empty value means
// "in-memory PGlite", giving this file a virgin database per run.
// ALLOW_DEMO_DATA stays UNSET — this file asserts the default-OFF policy.
process.env.TELCO_PG_DATA_DIR = "";

const { DatabaseRepository, purgeDemoFixtures } = await import("./database");
const { query } = await import("./connection");

const now = () => new Date().toISOString();

describe("purgeDemoFixtures (default-off store hygiene)", () => {
  beforeAll(async () => {
    // First repository call: bootstrap creates the ROOT account, then the
    // one-shot purge runs as a no-op on the virgin store.
    await DatabaseRepository.getUsers();

    // Simulate leftovers from an earlier ALLOW_DEMO_DATA=true run.
    await query(
      `INSERT INTO users (id, email, name, role, department, avatar_url, password_hash, is_active)
       VALUES ('USR-PURGE-DEMO', 'purge.demo@example.test', 'Purge Persona (E2E)',
               'COMMERCIAL_AGENT', 'Fixtures', NULL, '$2a$10$OqqFW1z3Y6EUXMem4E/SueH/v3VgkyZbq4ayEb7EGl7wqTJ6Hrrj.', TRUE)
       ON CONFLICT (id) DO NOTHING`
    );
    // A demo-branded customer + its case (must both disappear).
    await query(
      `INSERT INTO customers (id, company_name, siren_or_vat, industry_segment,
                              account_manager_id, account_manager_name, primary_contact, created_at, updated_at)
       VALUES ('CUST-PURGE-DEMO', 'Purge Demo Co (Demo)', 'PURGE-DEMO-1', 'PME',
               'USR-PURGE-DEMO', 'Purge Persona (E2E)',
               '{"name":"P","email":"p@x.test","phone":"+33100000000","position":"DSI"}'::jsonb, $1, $1)`,
      [now()]
    );
    await query(
      `INSERT INTO cases (id, case_number, customer_id, title, assigned_commercial_id,
                          assigned_commercial_name, lifecycle_state, priority, classification,
                          created_at, updated_at)
       VALUES ('CASE-PURGE-DEMO', 'CASE-PURGE-DEMO', 'CUST-PURGE-DEMO', 'Demo case (Demo)',
               'USR-PURGE-DEMO', 'Purge Persona (E2E)', 'DRAFT', 'NORMAL', 'INTERNAL', $1, $1)`,
      [now()]
    );
    // A REAL customer/case still referencing the persona via NOT NULL FKs
    // (the constraint that broke the first purge implementation).
    await query(
      `INSERT INTO customers (id, company_name, siren_or_vat, industry_segment,
                              account_manager_id, account_manager_name, primary_contact, created_at, updated_at)
       VALUES ('CUST-PURGE-REAL', 'Purge Real Co', 'PURGE-REAL-1', 'PME',
               'USR-PURGE-DEMO', 'Purge Persona (E2E)',
               '{"name":"R","email":"r@x.test","phone":"+33100000001","position":"CTO"}'::jsonb, $1, $1)`,
      [now()]
    );
    await query(
      `INSERT INTO cases (id, case_number, customer_id, title, assigned_commercial_id,
                          assigned_commercial_name, lifecycle_state, priority, classification,
                          created_at, updated_at)
       VALUES ('CASE-PURGE-REAL', 'CASE-PURGE-REAL', 'CUST-PURGE-REAL', 'Real case',
               'USR-PURGE-DEMO', 'Purge Persona (E2E)', 'DRAFT', 'NORMAL', 'INTERNAL', $1, $1)`,
      [now()]
    );
  });

  it("removes demo fixtures and re-points real records at the ROOT account", async () => {
    await purgeDemoFixtures(); // must not throw (FK order regression guard)

    const { rows: persona } = await query(
      "SELECT COUNT(*)::int AS n FROM users WHERE email LIKE '%@example.test'"
    );
    expect(persona[0].n).toBe(0);

    const { rows: demo } = await query(
      "SELECT COUNT(*)::int AS n FROM customers WHERE company_name LIKE '%(Demo)'"
    );
    expect(demo[0].n).toBe(0);
    const { rows: demoCase } = await query(
      "SELECT COUNT(*)::int AS n FROM cases WHERE id = 'CASE-PURGE-DEMO'"
    );
    expect(demoCase[0].n).toBe(0);

    // Real records survive, re-pointed at the founding ROOT administrator.
    const { rows: realCustomer } = await query(
      "SELECT account_manager_id FROM customers WHERE id = 'CUST-PURGE-REAL'"
    );
    expect(realCustomer.length).toBe(1);
    expect(realCustomer[0].account_manager_id).toBe("USR-ADMIN-001");

    const { rows: realCase } = await query(
      "SELECT assigned_commercial_id FROM cases WHERE id = 'CASE-PURGE-REAL'"
    );
    expect(realCase.length).toBe(1);
    expect(realCase[0].assigned_commercial_id).toBe("USR-ADMIN-001");

    // The founding ROOT account itself is untouched.
    const { rows: root } = await query(
      "SELECT COUNT(*)::int AS n FROM users WHERE id = 'USR-ADMIN-001'"
    );
    expect(root[0].n).toBe(1);
  });

  it("is idempotent — a second purge is a silent no-op", async () => {
    await expect(purgeDemoFixtures()).resolves.toBeUndefined();
    const { rows: root } = await query(
      "SELECT COUNT(*)::int AS n FROM users WHERE id = 'USR-ADMIN-001'"
    );
    expect(root[0].n).toBe(1);
    const { rows: real } = await query(
      "SELECT COUNT(*)::int AS n FROM customers WHERE id = 'CUST-PURGE-REAL'"
    );
    expect(real[0].n).toBe(1);
  });

  it("boot flags survive a fresh module instance (dev per-route bundles)", async () => {
    // REGRESSION: Next.js dev compiles each route as its own bundle with its
    // own module instance. With module-scoped flags, every route's first
    // request re-ran ensureSeeded() → the purge deleted journey personas
    // mid-session ("Session refers to an account that no longer exists").
    // The flags live on globalThis, so a freshly evaluated module (simulated
    // here with vi.resetModules) must SKIP the purge and leave users intact.
    await query(
      `INSERT INTO users (id, email, name, role, department, avatar_url, password_hash, is_active)
       VALUES ('USR-HMR-TEST', 'hmr.bootflags@example.test', 'HMR Bootflags (E2E)',
               'COMMERCIAL_AGENT', 'Fixtures', NULL, '$2a$10$OqqFW1z3Y6EUXMem4E/SueH/v3VgkyZbq4ayEb7EGl7wqTJ6Hrrj.', TRUE)
       ON CONFLICT (id) DO NOTHING`
    );

    vi.resetModules(); // fresh module registry = a new route bundle
    const fresh = await import("./database");
    await fresh.DatabaseRepository.getUsers(); // runs the fresh ensureSeeded()

    const { rows } = await query(
      "SELECT COUNT(*)::int AS n FROM users WHERE id = 'USR-HMR-TEST'"
    );
    expect(
      rows[0].n,
      "a fresh module instance must not purge again — the flag is process-wide"
    ).toBe(1);

    // Cleanup directly: the purge is now (correctly) switched off for good.
    await query("DELETE FROM users WHERE id = 'USR-HMR-TEST'");
  });
});
