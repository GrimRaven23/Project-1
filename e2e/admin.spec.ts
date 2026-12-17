import { test, expect } from "@playwright/test";
import { login, logout, ensurePersona, BOOTSTRAP_ADMIN, DEV_PASSWORD, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY — RBAC provisioning by the founding ROOT administrator.
 *
 * The bootstrap admin (src/core/storage/bootstrap-admin policy) is a REAL
 * account and the FIRST row of the store — no demo data is seeded at all.
 * These journeys prove the full loop an operator actually uses:
 *
 *   1. sign in as the founding admin → provision an account through the UI
 *   2. the provisioned account signs in with its temporary password and is
 *      refused user management (least privilege), and the founding admin
 *      never leaks into the dev persona endpoint
 *   3. self-lockout guards: no controls on your own row, and the API rejects
 *      self-deactivation / self-role-change
 */
test.describe("journey: admin RBAC provisioning", () => {
  // Unique per run so repeated runs never trip the DB-level UNIQUE(email).
  const stamp = Date.now().toString().slice(-8);
  const createdEmail = `created.${stamp}@telcoqualify.local`;
  const createdPassword = `E2E-Provision-${stamp}!`;

  test("founding admin provisions an account through the admin workspace", async ({ page }) => {
    await login(page, BOOTSTRAP_ADMIN.email, DEV_PASSWORD);
    await page.goto("/admin");

    // The provisioning form is visible to admin:manage_users holders.
    await expect(page.getByRole("heading", { name: /provision new account/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /enterprise user directory/i })).toBeVisible();

    // Labels ARE associated with inputs on this form (htmlFor/id) → getByLabel.
    await page.getByLabel(/^Full name \*$/).fill("E2E Provisioned");
    await page.getByLabel(/^Email \*$/).fill(createdEmail);
    await page.getByLabel(/^Department \*$/).fill("E2E Provisioning");
    await page.getByLabel(/^Temporary password \*$/).fill(createdPassword);

    await page.getByRole("button", { name: /create account/i }).click();

    // Success banner + the account lands in the live directory.
    await expect(page.getByText(`Account created: ${createdEmail}`)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("p", { hasText: createdEmail })).toBeVisible();
  });

  test("provisioned account signs in but is refused user management", async ({ page }) => {
    // Signs in with the TEMPORARY password set by the founding admin — proves
    // the bcrypt hash written by POST /api/admin/users verifies end-to-end.
    await login(page, createdEmail, createdPassword);

    // Least privilege: a fresh default account must not reach the directory.
    const res = await page.request.get("/api/admin/users");
    expect(res.status()).toBe(403);

    // ...and it must not be able to provision accounts either.
    const createAttempt = await page.request.post("/api/admin/users", {
      data: {
        name: "Escalation Attempt",
        email: `escalation.${stamp}@telcoqualify.local`,
        department: "Nowhere",
        password: "Escalation-Pass-123!",
        role: "ROOT",
      },
    });
    expect(createAttempt.status()).toBe(403);

    await logout(page);
  });

  test("self-lockout guards hide own-row controls and the API rejects them", async ({ page }) => {
    await login(page, BOOTSTRAP_ADMIN.email, DEV_PASSWORD);

    // A non-self row must exist to prove the controls are hidden only on the
    // own row. The persona is provisioned on demand (no demo accounts are
    // seeded) BEFORE the directory renders, so its row is present without a
    // refresh — and its real ID is resolved from the API instead of assuming
    // a seeded one.
    await ensurePersona(page.request, PERSONAS.commercial);
    const usersRes = await page.request.get("/api/admin/users");
    expect(
      usersRes.ok(),
      `the directory must be readable for ROOT, got ${usersRes.status()}`
    ).toBeTruthy();
    const users = (await usersRes.json()) as { data: Array<{ id: string; email: string }> };
    const otherRow = users.data.find((u) => u.email === PERSONAS.commercial);
    expect(otherRow, "the provisioned persona must appear in the directory").toBeTruthy();

    await page.goto("/admin");

    // Own row renders NO role select / deactivate control (the API would
    // reject them anyway — this avoids a guaranteed user-visible error).
    await expect(page.locator(`#role-${BOOTSTRAP_ADMIN.id}`)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: `Deactivate ${BOOTSTRAP_ADMIN.email}` })
    ).toHaveCount(0);

    // Other rows DO have controls — the hiding is specific to the own row.
    await expect(page.locator(`#role-${otherRow!.id}`)).toBeVisible({ timeout: 15_000 });

    // Server-side invariants (the UI is not the security boundary).
    const deactivateSelf = await page.request.patch(
      `/api/admin/users/${BOOTSTRAP_ADMIN.id}`,
      { data: { isActive: false } }
    );
    expect(deactivateSelf.status()).toBe(400);
    expect((await deactivateSelf.json()).error).toMatch(/your own account/i);

    const demoteSelf = await page.request.patch(`/api/admin/users/${BOOTSTRAP_ADMIN.id}`, {
      data: { role: "COMMERCIAL_AGENT" },
    });
    expect(demoteSelf.status()).toBe(400);
    expect((await demoteSelf.json()).error).toMatch(/your own role/i);

    // The founding admin is a real account → it must NEVER appear in the
    // dev persona endpoint (which serves only @example.test fixtures).
    // The fixture persona is provisioned on demand — no demo data is seeded.
    await ensurePersona(page.request, PERSONAS.commercial);
    const personasRes = await page.request.get("/api/dev/personas");
    if (personasRes.status() !== 403) {
      const body = (await personasRes.json()) as { data: Array<{ email: string }> };
      expect(body.data.length).toBeGreaterThan(0);
      for (const p of body.data) expect(p.email.endsWith("@example.test")).toBe(true);
      expect(body.data.some((p) => p.email === BOOTSTRAP_ADMIN.email)).toBe(false);
    }

    // The journey personas remain usable E2E fixtures (provisioned on demand).
    expect(Object.values(PERSONAS)).toContain("commercial.demo@example.test");
  });
});
