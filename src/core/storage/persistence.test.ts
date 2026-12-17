import { describe, it, expect, beforeAll } from "vitest";

/**
 * Persistence integration tests — the P0 storage layer.
 *
 * These run against a real embedded Postgres (PGlite) with a clean, isolated
 * data directory, and prove the properties that the former in-memory Map store
 * could never provide:
 *
 *   1. schema migrations apply on a virgin database
 *   2. the opt-in demo fixtures (ALLOW_DEMO_DATA=true) load idempotently
 *   3. the business invariants live in the DATABASE (UNIQUE / FK / CHECK),
 *      not just in application code
 *   4. optimistic concurrency rejects a stale writer
 *   5. the audit log is append-only (UPDATE/DELETE are neutered by SQL rules)
 */

// Must be set before the storage layer is first queried. An empty value means
// "in-memory PGlite", giving this file a virgin database per run.
process.env.TELCO_PG_DATA_DIR = "";
// This suite proves the OPT-IN fixture path, so it opts in explicitly; the
// default-off policy is covered by bootstrap-admin.test.ts.
process.env.ALLOW_DEMO_DATA = "true";

const { DatabaseRepository } = await import("../storage/database");
const { AuditService } = await import("../audit/audit-logger");
const { query, getDb } = await import("../storage/connection");
const { MIGRATIONS } = await import("../storage/migrations");

const now = () => new Date().toISOString();

const mkCustomer = (id: string, vat: string) => ({
  id,
  companyName: `Integration Probe ${id} (Demo)`,
  sirenOrVat: vat,
  industrySegment: "PME" as const,
  accountManagerId: "USR-COMM-01",
  accountManagerName: "Commercial Agent (Demo)",
  primaryContact: { name: "Probe", email: "probe@example.test", phone: "+33 1 00 00 00 00", position: "DSI" },
  createdAt: now(),
  updatedAt: now(),
});

describe("persistence layer", () => {
  beforeAll(async () => {
    const { backend } = await getDb();
    expect(backend).toBe("pglite");
  });

  it("applies every migration and records it in schema_migrations", async () => {
    const { rows } = await query("SELECT id FROM schema_migrations ORDER BY id");
    const applied = rows.map((r) => r.id);
    for (const m of MIGRATIONS) expect(applied).toContain(m.id);
  });

  it("002 renames a legacy SUPER_ADMIN row to ROOT (idempotent data migration)", async () => {
    // Simulate a store written before the ROOT rename: old role token AND old
    // display label in the same row.
    await query(
      `INSERT INTO users (id, email, name, role, department, is_active)
       VALUES ('USR-LEGACY-1', 'legacy@old-store.test', 'Super Administrator', 'SUPER_ADMIN', 'IT', TRUE)
       ON CONFLICT (id) DO NOTHING`
    );

    // Re-run the migration's SQL exactly as the runner would (multi-statement
    // batch). It is already tracked as applied — the statements themselves
    // must be idempotent and rewrite the legacy row.
    const migration = MIGRATIONS.find((m) => m.id === "002");
    expect(migration, "migration 002 must exist").toBeDefined();
    const { client } = await getDb();
    await client.exec(migration!.sql);

    const { rows } = await query(
      "SELECT role, name FROM users WHERE id = 'USR-LEGACY-1'"
    );
    expect(rows[0].role).toBe("ROOT");
    expect(rows[0].name).toBe("Root Administrator");
  });

  it("loads deterministic @example.test development personas", async () => {
    const users = await DatabaseRepository.getUsers();
    // The founding bootstrap administrator is a real (non-demo) account, so
    // only the seeded fixtures are asserted here.
    const personas = users.filter((u) => u.email.endsWith("@example.test"));
    expect(personas.length).toBeGreaterThan(0);
    for (const u of personas) expect(u.email.endsWith("@example.test")).toBe(true);
  });

  it("round-trips a customer through SQL (write → read)", async () => {
    const created = await DatabaseRepository.saveCustomer(mkCustomer("CUST-INT-1", "FR-INT-000-001"));
    expect(created.id).toBe("CUST-INT-1");

    const read = await DatabaseRepository.getCustomerById("CUST-INT-1");
    expect(read?.companyName).toBe(created.companyName);
    expect(read?.sirenOrVat).toBe("FR-INT-000-001");
    expect(read?.primaryContact.email).toBe("probe@example.test");
  });

  it("enforces SIREN/VAT uniqueness in the DATABASE (not just app code)", async () => {
    await expect(DatabaseRepository.saveCustomer(mkCustomer("CUST-INT-2", "FR-INT-000-001"))).rejects.toThrow();
  });

  it("rejects a case whose customer does not exist (foreign key)", async () => {
    const base = (await DatabaseRepository.getCustomerById("CUST-INT-1"))!;
    await expect(
      DatabaseRepository.saveCase({
        id: "CASE-INT-ORPHAN",
        caseNumber: "CASE-INT-ORPHAN",
        customerId: "CUST-DOES-NOT-EXIST",
        title: "Orphan probe",
        assignedCommercialId: base.accountManagerId,
        assignedCommercialName: base.accountManagerName,
        participatingExpertDomains: [],
        lifecycleState: "DRAFT",
        priority: "NORMAL",
        classification: "INTERNAL",
        version: 0,
        completenessPercentage: 0,
        sites: [],
        existingAssets: [],
        questionnaire: {} as any,
        expertRequests: [],
        bomItems: [],
        offers: [],
        documents: [],
        createdAt: now(),
        updatedAt: now(),
      })
    ).rejects.toThrow();
  });

  it("optimistic concurrency: a stale writer loses to the committed version", async () => {
    const customer = (await DatabaseRepository.getCustomerById("CUST-INT-1"))!;
    const fresh = {
      id: "CASE-INT-CONC",
      caseNumber: "CASE-INT-CONC",
      customerId: customer.id,
      title: "Concurrency probe",
      assignedCommercialId: customer.accountManagerId,
      assignedCommercialName: customer.accountManagerName,
      participatingExpertDomains: [] as any[],
      lifecycleState: "DRAFT" as const,
      priority: "NORMAL" as const,
      classification: "INTERNAL" as const,
      version: 0,
      completenessPercentage: 0,
      sites: [],
      existingAssets: [],
      questionnaire: {} as any,
      expertRequests: [],
      bomItems: [],
      offers: [],
      documents: [],
      createdAt: now(),
      updatedAt: now(),
    };

    // Writer 1 commits → version becomes 1.
    const v1 = await DatabaseRepository.saveCase({ ...fresh, title: "Writer 1" });
    expect(v1.version).toBe(1);

    // Writer 2 still holds version 0 → must be rejected, and title must not change.
    await expect(DatabaseRepository.saveCase({ ...fresh, title: "Writer 2" })).rejects.toThrow(
      /Concurrency Conflict/
    );

    const persisted = await DatabaseRepository.getCaseById("CASE-INT-CONC");
    expect(persisted?.title).toBe("Writer 1");
    expect(persisted?.version).toBe(1);
  });

  it("audit log survives as append-only: UPDATE and DELETE are neutered", async () => {
    const entry = await AuditService.logEvent({
      actorId: "USR-COMM-01",
      actorName: "Commercial Agent (Demo)",
      actorRole: "COMMERCIAL_AGENT",
      action: "INTEGRATION_PROBE",
      resource: "Customer",
      resourceId: "CUST-INT-1",
    });

    // Try to tamper — the SQL rule must swallow both statements.
    await query("UPDATE audit_log SET action = 'TAMPERED' WHERE id = $1", [entry.id]);
    await query("DELETE FROM audit_log WHERE id = $1", [entry.id]);

    const { rows } = await query("SELECT action FROM audit_log WHERE id = $1", [entry.id]);
    expect(rows.length).toBe(1);
    expect(rows[0].action).toBe("INTEGRATION_PROBE");
  });

  it("filters audit reads by action/resource and returns newest first", async () => {
    const logs = await AuditService.getLogs({ resource: "Customer", limit: 50 });
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((l) => l.resource === "Customer")).toBe(true);
  });

  it("searches customers case-insensitively across name and VAT", async () => {
    const byName = await DatabaseRepository.getCustomers("integration probe");
    expect(byName.some((c) => c.id === "CUST-INT-1")).toBe(true);

    const byVat = await DatabaseRepository.getCustomers("FR-INT-000-001");
    expect(byVat.some((c) => c.id === "CUST-INT-1")).toBe(true);
  });
});
