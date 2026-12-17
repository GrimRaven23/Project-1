import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import type { User } from "@/core/domain/types";

// Must be set before the storage layer is first queried. An empty value means
// "in-memory PGlite", giving this file a virgin, auto-seeded database per run
// (same pin as api-guard.test.ts — never the shared .data/pglite that the dev
// server and e2e runs write to).
process.env.TELCO_PG_DATA_DIR = "";

const { DatabaseRepository } = await import("@/core/storage/database");
const { JwtService } = await import("@/core/security/jwt");
const { POST: postUser } = await import("./route");
const { PATCH: patchUser } = await import("./[id]/route");

/**
 * Route-level tests for the root-only admin tier (invariant 4 on both admin
 * user routes). The pure policy helpers live in rbac.test.ts; these prove the
 * HTTP handlers actually consult them, ahead of the DB writes, with a real
 * signed JWT going through the real ApiGuard.
 */

const mkUser = (
  id: string,
  name: string,
  email: string,
  role: User["role"]
): User => ({
  id,
  name,
  email,
  role,
  department: "Test",
  passwordHash: "not-a-real-hash-but-present",
  isActive: true,
});

const root = mkUser("USR-ROOT-GT", "Root Guard Test", "root-guard@example.test", "SUPER_ADMIN");
const platform = mkUser("USR-PLAT-GT", "Platform Guard Test", "platform-guard@example.test", "PLATFORM_ADMIN");
// Two distinct admin-level targets: rejection tests demote nothing, so the
// success test below can safely demote its own target regardless of order.
const adminTargetReject = mkUser("USR-TGT-REJ", "Admin Target Reject", "tgt-reject@example.test", "PLATFORM_ADMIN");
const adminTargetDemote = mkUser("USR-TGT-DEM", "Admin Target Demote", "tgt-demote@example.test", "PLATFORM_ADMIN");
const ordinaryTarget = mkUser("USR-TGT-ORD", "Ordinary Target", "tgt-ordinary@example.test", "COMMERCIAL_AGENT");

const tokens = new Map<string, string>();

function api(method: string, body: unknown, actor: User, url = "http://localhost/api/admin/users") {
  return new NextRequest(
    new Request(url, {
      method,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${tokens.get(actor.id)}`,
      },
      body: JSON.stringify(body),
    })
  );
}

const createUserBody = (overrides: Record<string, string>) => ({
  name: "Provisioned User",
  email: "provisioned@example.test",
  role: "COMMERCIAL_AGENT",
  department: "Sales",
  password: "S0meLongPassphrase!",
  ...overrides,
});

beforeAll(async () => {
  for (const u of [root, platform, adminTargetReject, adminTargetDemote, ordinaryTarget]) {
    await DatabaseRepository.saveUser(u);
    tokens.set(u.id, JwtService.signToken(u));
  }
});

describe("Root-only admin tier — POST /api/admin/users", () => {
  it("rejects a PLATFORM_ADMIN minting a PLATFORM_ADMIN with 403", async () => {
    const res = await postUser(
      api("POST", createUserBody({ email: "mint-peer@example.test", role: "PLATFORM_ADMIN" }), platform)
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Super Administrator/);
    expect(await DatabaseRepository.getUserByEmail("mint-peer@example.test")).toBeUndefined();
  });

  it("rejects a PLATFORM_ADMIN minting a SUPER_ADMIN with 403", async () => {
    const res = await postUser(
      api("POST", createUserBody({ email: "mint-root@example.test", role: "SUPER_ADMIN" }), platform)
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Super Administrator/);
    expect(await DatabaseRepository.getUserByEmail("mint-root@example.test")).toBeUndefined();
  });

  it("still lets a PLATFORM_ADMIN provision an ordinary role", async () => {
    const res = await postUser(
      api("POST", createUserBody({ email: "plat-agent@example.test" }), platform)
    );
    expect(res.status).toBe(201);
    const created = await DatabaseRepository.getUserByEmail("plat-agent@example.test");
    expect(created?.role).toBe("COMMERCIAL_AGENT");
  });

  it("lets SUPER_ADMIN mint an admin-level account", async () => {
    const res = await postUser(
      api("POST", createUserBody({ email: "root-mint-admin@example.test", role: "PLATFORM_ADMIN" }), root)
    );
    expect(res.status).toBe(201);
    const created = await DatabaseRepository.getUserByEmail("root-mint-admin@example.test");
    expect(created?.role).toBe("PLATFORM_ADMIN");
  });
});

describe("Root-only admin tier — PATCH /api/admin/users/[id]", () => {
  const patch = (target: User, body: Record<string, unknown>, actor: User) =>
    patchUser(api("PATCH", body, actor, `http://localhost/api/admin/users/${target.id}`), {
      params: Promise.resolve({ id: target.id }),
    });

  it("rejects a PLATFORM_ADMIN granting an admin-level role with 403", async () => {
    const res = await patch(ordinaryTarget, { role: "PLATFORM_ADMIN" }, platform);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/grant admin-level roles/);
    // The ordinary account must be untouched.
    expect((await DatabaseRepository.getUserById(ordinaryTarget.id))?.role).toBe("COMMERCIAL_AGENT");
  });

  it("rejects a PLATFORM_ADMIN demoting an admin-level account with 403", async () => {
    const res = await patch(adminTargetReject, { role: "COMMERCIAL_AGENT" }, platform);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/modify an admin-level account/);
    expect((await DatabaseRepository.getUserById(adminTargetReject.id))?.role).toBe("PLATFORM_ADMIN");
  });

  it("rejects a PLATFORM_ADMIN deactivating an admin-level account with 403", async () => {
    const res = await patch(adminTargetReject, { isActive: false }, platform);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/modify an admin-level account/);
    expect((await DatabaseRepository.getUserById(adminTargetReject.id))?.isActive).not.toBe(false);
  });

  it("keeps the self-lockout guard ahead of the root guard", async () => {
    // Changing your own role must stay a 400 self-lockout error even when the
    // requested role is admin-level — the root guard must not run first.
    const roleRes = await patch(platform, { role: "SUPER_ADMIN" }, platform);
    expect(roleRes.status).toBe(400);
    expect((await roleRes.json()).error).toMatch(/your own role/);

    const deactivateRes = await patch(platform, { isActive: false }, platform);
    expect(deactivateRes.status).toBe(400);
    expect((await deactivateRes.json()).error).toMatch(/your own account/);
  });

  it("still lets an admin change their own password", async () => {
    const res = await patch(platform, { password: "An0therLongPhrase!" }, platform);
    expect(res.status).toBe(200);
    const updated = await DatabaseRepository.getUserById(platform.id);
    expect(updated?.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
    // The response never echoes the hash.
    expect(JSON.stringify(await res.json())).not.toContain(updated?.passwordHash);
  });

  it("lets SUPER_ADMIN demote an admin-level account", async () => {
    const res = await patch(adminTargetDemote, { role: "COMMERCIAL_AGENT" }, root);
    expect(res.status).toBe(200);
    expect((await DatabaseRepository.getUserById(adminTargetDemote.id))?.role).toBe("COMMERCIAL_AGENT");
  });
});
