import { test, expect, Page } from "@playwright/test";

/**
 * Shared helpers for E2E journeys.
 *
 * Dev personas are served by /api/dev/personas (403 in production), and every
 * persona shares the documented development password.
 *
 * Selector note: the login form's <label> elements are not associated with
 * their inputs (no htmlFor/id), so getByLabel() cannot resolve them — this is
 * logged as an accessibility finding in the overhaul audit. The specs use
 * input[type=...] selectors and placeholders instead.
 */

export const DEV_PASSWORD = "TelecomDemo2026!";

/**
 * The founding (FIRST, non-demo) administrator provisioned automatically by
 * src/core/storage/bootstrap-admin policy. It is a REAL account — not a
 * persona — so it never appears in /api/dev/personas or the quick-login panel.
 * In development it shares the documented demo password.
 */
export const BOOTSTRAP_ADMIN = {
  email: "admin@telcoqualify.local",
  id: "USR-ADMIN-001",
  role: "SUPER_ADMIN",
} as const;

export const PERSONAS = {
  commercial: "commercial.demo@example.test",
  manager: "manager.demo@example.test",
  networkExpert: "network.expert.demo@example.test",
  securityExpert: "security.expert.demo@example.test",
  telephonyExpert: "telephony.expert.demo@example.test",
  admin: "admin.demo@example.test",
  auditor: "auditor.demo@example.test",
} as const;

/**
 * Waits until the login page has actually hydrated.
 *
 * On a cold `next dev` compile the server-rendered HTML arrives while its
 * chunks are still compiling; a click in that window performs a NATIVE form
 * submit (GET /login?) with no JS handler — the exact race that made the
 * original "login is broken" report reproducible (audit §4). The demo-persona
 * panel only exists after a client-side fetch, so it is a reliable hydration
 * marker in dev; production builds fall back to network quiescence.
 */
export async function waitForHydration(page: Page): Promise<void> {
  const personaButton = page.getByRole("button", { name: /commercial agent \(demo\)/i });
  try {
    await personaButton.waitFor({ state: "visible", timeout: 10_000 });
  } catch {
    await page.waitForLoadState("networkidle");
  }
}

/** Login through the real form (forces EN unless already set so EN assertions hold). */
export async function login(page: Page, email: string, password = DEV_PASSWORD): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem("telco_app_lang")) {
      localStorage.setItem("telco_app_lang", "en");
    }
  });
  await page.goto("/login");
  await waitForHydration(page);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page
    .getByRole("button", { name: /se connecter|sign in/i })
    .click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15_000 });
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ends the session server-side (same endpoint the navbar logout uses). */
export async function logout(page: Page): Promise<void> {
  await page.request.post("/api/auth/logout");
}

/** The HttpOnly session cookie under test. */
export async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === "telco_token");
}

/**
 * Fetches JSON from the API using the page's own cookies, so specs can read
 * created record IDs without scraping the DOM.
 */
export async function apiGet<T>(page: Page, path: string): Promise<T> {
  const res = await page.request.get(path);
  expect(res.ok(), `GET ${path} should succeed, got ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}
