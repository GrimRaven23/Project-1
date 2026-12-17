import { test, expect } from "@playwright/test";
import { login, logout, waitForHydration, sessionCookie, ensurePersona, PERSONAS, DEV_PASSWORD } from "./helpers";

/**
 * E2E JOURNEY 1 — Authentication.
 *
 * Covers: valid login, wrong password, logout, session cookie behaviour.
 * This is the journey reported as "login does not work" in the overhaul
 * request; the audit root-caused it to a stale dev server, and this spec is
 * the permanent proof that the real login works end to end.
 */
test.describe("journey: login", () => {
  test("valid credentials sign in and land on the dashboard", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    // Landed on the authenticated dashboard, not bounced back to /login.
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("body")).toContainText(/dashboard|tableau/i);

    // HttpOnly session cookie exists and is not readable from JS.
    const cookie = await sessionCookie(page);
    expect(cookie, "telco_token cookie must exist after login").toBeTruthy();
    expect(cookie!.httpOnly).toBe(true);
    const fromJs = await page.evaluate(() => document.cookie);
    expect(fromJs).not.toContain("telco_token");
  });

  test("wrong password is rejected with an error and no session", async ({ page }) => {
    await page.goto("/login");
    await waitForHydration(page);
    await page.locator('input[type="email"]').fill(PERSONAS.commercial);
    await page.locator('input[type="password"]').fill("definitely-not-the-password");
    await page.getByRole("button", { name: /se connecter|sign in/i }).click();

    // Still on the login page with a visible error, no redirect.
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("text=/échec|failed|invalid|invalide|password/i").first()).toBeVisible();

    // No session cookie was issued.
    const cookie = await sessionCookie(page);
    expect(cookie).toBeUndefined();
  });

  test("an authenticated session can log out and loses access", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    expect(await sessionCookie(page)).toBeTruthy();

    await logout(page);

    const cookie = await sessionCookie(page);
    expect(cookie, "cookie must be cleared by logout").toBeUndefined();

    // Protected API now rejects the caller.
    const res = await page.request.get("/api/customers");
    expect(res.status()).toBe(401);
  });

  test("an unauthenticated visitor is redirected away from protected pages", async ({ page }) => {
    await page.goto("/customers");
    await page.waitForURL(/\/login/, { timeout: 15_000 });
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });

  test("dev personas endpoint exposes only @example.test identities", async ({ page }) => {
    // Development-only endpoint; must never contain real addresses. The
    // journey persona is provisioned on demand (no demo data is seeded).
    await ensurePersona(page.request, PERSONAS.commercial);
    const res = await page.request.get("/api/dev/personas");
    if (res.status() === 403) test.skip(); // production build — endpoint correctly disabled
    const body = await res.json();
    expect(body.data.length).toBeGreaterThan(0);
    for (const p of body.data) {
      expect(p.email.endsWith("@example.test")).toBe(true);
    }
    // Shared documented development password constant sanity (guard against drift).
    expect(DEV_PASSWORD).toBe("TelecomDemo2026!");
  });
});
