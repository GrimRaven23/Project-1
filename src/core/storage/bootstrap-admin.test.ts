import { describe, it, expect } from "vitest";
import bcrypt from "bcryptjs";

/**
 * Bootstrap administrator tests — the founding (FIRST) account of a store.
 *
 * Two layers are covered:
 *
 *   1. resolveBootstrapCredentials() — the PURE provisioning policy
 *      (production fail-loud vs. development defaults), plus the demo-data
 *      policy (shouldSeedDemoData: OFF by default in every environment).
 *   2. ensureBootstrapAdmin() — the store behaviour on a VIRGIN database:
 *      the admin must be literally the first row in `users`, be unique, hold
 *      a bcrypt hash (never plaintext), be audited, and coexist with the
 *      opt-in demo personas (ALLOW_DEMO_DATA=true) seeded after it.
 */

// Must be set before the storage layer is first queried. An empty value means
// "in-memory PGlite", giving this file a virgin database per run — which is
// exactly what "first account ever" needs to be provable.
process.env.TELCO_PG_DATA_DIR = "";
// This file asserts the OPT-IN seeding path (7 personas + bootstrap admin);
// the default-OFF policy is asserted separately in the pure-policy tests below.
process.env.ALLOW_DEMO_DATA = "true";

const {
  resolveBootstrapCredentials,
  shouldSeedDemoData,
  DEV_BOOTSTRAP_ADMIN_EMAIL,
  DEV_BOOTSTRAP_ADMIN_PASSWORD,
  DatabaseRepository,
} = await import("./database");
const { query } = await import("./connection");

/** Builds a ProcessEnv-shaped object (Next.js types require NODE_ENV). */
const envOf = (vars: Record<string, string | undefined>): NodeJS.ProcessEnv => ({
  NODE_ENV: "test",
  ...vars,
});

describe("resolveBootstrapCredentials (pure policy)", () => {
  it("fails loud in production when the store is empty and no credentials are set", () => {
    expect(() => resolveBootstrapCredentials(envOf({ NODE_ENV: "production" }), 0)).toThrow(
      /SECURITY FAULT/
    );
  });

  it("fails loud when only ONE production variable is present", () => {
    expect(() =>
      resolveBootstrapCredentials(
        envOf({ NODE_ENV: "production", BOOTSTRAP_ADMIN_EMAIL: "root@corp.example" }),
        0
      )
    ).toThrow(/SECURITY FAULT/);
    expect(() =>
      resolveBootstrapCredentials(
        envOf({ NODE_ENV: "production", BOOTSTRAP_ADMIN_PASSWORD: "VeryLongPassword123!" }),
        0
      )
    ).toThrow(/SECURITY FAULT/);
  });

  it("uses the explicit credentials in production on an empty store", () => {
    const env = envOf({
      NODE_ENV: "production",
      BOOTSTRAP_ADMIN_EMAIL: "root@corp.example",
      BOOTSTRAP_ADMIN_PASSWORD: "VeryLongPassword123!",
    });
    expect(resolveBootstrapCredentials(env, 0)).toEqual({
      email: "root@corp.example",
      password: "VeryLongPassword123!",
    });
  });

  it("refuses to bootstrap in production once ANY account exists", () => {
    expect(resolveBootstrapCredentials(envOf({ NODE_ENV: "production" }), 1)).toBeNull();
    // Even with stray env vars set, a provisioned store must not be touched.
    const env = envOf({
      NODE_ENV: "production",
      BOOTSTRAP_ADMIN_EMAIL: "root@corp.example",
      BOOTSTRAP_ADMIN_PASSWORD: "VeryLongPassword123!",
    });
    expect(resolveBootstrapCredentials(env, 42)).toBeNull();
  });

  it("provisions the documented local admin in development", () => {
    expect(resolveBootstrapCredentials(envOf({}), 0)).toEqual({
      email: DEV_BOOTSTRAP_ADMIN_EMAIL,
      password: DEV_BOOTSTRAP_ADMIN_PASSWORD,
    });
    // Documented values (README §Credentials) — changing them is a breaking change.
    expect(DEV_BOOTSTRAP_ADMIN_EMAIL).toBe("admin@telcoqualify.local");
    expect(DEV_BOOTSTRAP_ADMIN_PASSWORD).toBe("TelecomDemo2026!");
  });

  it("honours env overrides in development (the caller deduplicates)", () => {
    const env = envOf({
      BOOTSTRAP_ADMIN_EMAIL: "ops@corp.example",
      BOOTSTRAP_ADMIN_PASSWORD: "AnotherLongPassword999!",
    });
    expect(resolveBootstrapCredentials(env, 7)).toEqual({
      email: "ops@corp.example",
      password: "AnotherLongPassword999!",
    });
  });
});

describe("shouldSeedDemoData (demo-fixture policy)", () => {
  it("is OFF by default in every environment (root-only fresh installs)", () => {
    expect(shouldSeedDemoData(envOf({}))).toBe(false);
    expect(shouldSeedDemoData(envOf({ NODE_ENV: "development" }))).toBe(false);
    expect(shouldSeedDemoData(envOf({ NODE_ENV: "production" }))).toBe(false);
  });

  it("is ON only for an explicit ALLOW_DEMO_DATA=true", () => {
    expect(shouldSeedDemoData(envOf({ ALLOW_DEMO_DATA: "true" }))).toBe(true);
    // Anything else — "false", "1", "" — stays off (no truthy guessing).
    expect(shouldSeedDemoData(envOf({ ALLOW_DEMO_DATA: "false" }))).toBe(false);
    expect(shouldSeedDemoData(envOf({ ALLOW_DEMO_DATA: "1" }))).toBe(false);
    expect(shouldSeedDemoData(envOf({ ALLOW_DEMO_DATA: "" }))).toBe(false);
  });
});

describe("bootstrap administrator (virgin store)", () => {
  it("is the FIRST row ever written to `users` (before the demo personas)", async () => {
    // First repository call triggers bootstrap, then demo seeding.
    await DatabaseRepository.getUsers();
    const { rows } = await query("SELECT email FROM users ORDER BY ctid");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].email).toBe("admin@telcoqualify.local");
  });

  it("creates exactly ONE founding admin alongside the 7 demo personas", async () => {
    const users = await DatabaseRepository.getUsers();
    expect(users.length).toBe(8); // 1 bootstrap admin + 7 seeded personas

    const founders = users.filter((u) => u.email === DEV_BOOTSTRAP_ADMIN_EMAIL);
    expect(founders.length).toBe(1);
    expect(founders[0].id).toBe("USR-ADMIN-001");
    expect(founders[0].role).toBe("ROOT"); // manages RBAC
    expect(founders[0].isActive).not.toBe(false);

    // Demo fixtures were NOT suppressed by the bootstrap admin.
    const personas = users.filter((u) => u.email.endsWith("@example.test"));
    expect(personas.length).toBe(7);
  });

  it("stores a bcrypt hash that verifies the documented dev password", async () => {
    const admin = await DatabaseRepository.getUserByEmail(DEV_BOOTSTRAP_ADMIN_EMAIL);
    expect(admin).toBeDefined();
    expect(admin!.passwordHash).toBeDefined();
    // Never plaintext.
    expect(admin!.passwordHash).not.toBe(DEV_BOOTSTRAP_ADMIN_PASSWORD);
    expect(admin!.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(bcrypt.compareSync(DEV_BOOTSTRAP_ADMIN_PASSWORD, admin!.passwordHash!)).toBe(true);
    expect(bcrypt.compareSync("wrong-password-never-matches", admin!.passwordHash!)).toBe(false);
  });

  it("records the bootstrap event in the append-only audit log", async () => {
    const { rows } = await query(
      "SELECT actor_id, resource_id FROM audit_log WHERE action = 'BOOTSTRAP_ADMIN_CREATED'"
    );
    expect(rows.length).toBe(1);
    expect(rows[0].actor_id).toBe("USR-ADMIN-001");
    expect(rows[0].resource_id).toBe("USR-ADMIN-001");
  });

  it("is idempotent — repeated repository calls never duplicate accounts", async () => {
    await DatabaseRepository.getUsers();
    await DatabaseRepository.getUsers();
    await DatabaseRepository.getUserByEmail(DEV_BOOTSTRAP_ADMIN_EMAIL);
    const { rows } = await query("SELECT COUNT(*)::int AS n FROM users");
    expect(rows[0].n).toBe(8);
    const { rows: byId } = await query(
      "SELECT COUNT(*)::int AS n FROM users WHERE id = 'USR-ADMIN-001'"
    );
    expect(byId[0].n).toBe(1);
  });
});
