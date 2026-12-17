import { test, expect, Page, APIRequestContext } from "@playwright/test";

/**
 * Shared helpers for E2E journeys.
 *
 * The application seeds NO demo data by default (ALLOW_DEMO_DATA is off in
 * every environment), so the journeys provision what they need through the
 * real APIs — exactly as an operator would:
 *
 *   - login() auto-provisions any persona from PERSONA_DEFS by asking the ROOT
 *     administrator to create it (idempotent: an existing account is reused),
 *   - ensureFixtures() creates a customer and a case when the store is empty.
 *
 * Selector note: the login form's <label> elements are not associated with
 * their inputs (no htmlFor/id), so getByLabel() cannot resolve them — the
 * specs use input[type=...] selectors and placeholders instead.
 */

export const DEV_PASSWORD = "TelecomDemo2026!";

/**
 * The founding ROOT administrator provisioned automatically by the
 * src/core/storage/bootstrap-admin policy — the FIRST account of every store,
 * and the only one that exists on a fresh install.
 */
export const BOOTSTRAP_ADMIN = {
  email: "admin@telcoqualify.local",
  id: "USR-ADMIN-001",
  role: "ROOT",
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
 * Provisioning definitions for the journey personas. The accounts are created
 * on demand through POST /api/admin/users (see ensurePersona) — they are
 * test fixtures, never seed data, and they only exist while E2E runs.
 */
export const PERSONA_DEFS: Record<
  string,
  { name: string; role: string; department: string }
> = {
  [PERSONAS.commercial]: {
    name: "Commercial Agent (E2E)",
    role: "COMMERCIAL_AGENT",
    department: "B2B Sales PME/PMI",
  },
  [PERSONAS.manager]: {
    name: "Commercial Manager (E2E)",
    role: "COMMERCIAL_MANAGER",
    department: "Commercial Direction",
  },
  [PERSONAS.networkExpert]: {
    name: "Network Expert (E2E)",
    role: "NETWORK_EXPERT",
    department: "IP Network & SD-WAN Infrastructure",
  },
  [PERSONAS.securityExpert]: {
    name: "Security Expert (E2E)",
    role: "SECURITY_EXPERT",
    department: "Cybersecurity & Firewall Engineering",
  },
  [PERSONAS.telephonyExpert]: {
    name: "Telephony Expert (E2E)",
    role: "TELEPHONY_EXPERT",
    department: "Unified Communications & Cloud PBX",
  },
  [PERSONAS.admin]: {
    name: "Platform Admin (E2E)",
    role: "PLATFORM_ADMIN",
    department: "IT Operations & Security",
  },
  [PERSONAS.auditor]: {
    name: "Compliance Auditor (E2E)",
    role: "AUDITOR_COMPLIANCE",
    department: "Internal Audit & Compliance",
  },
};

/**
 * Creates the given persona through the real RBAC provisioning API, using the
 * ROOT administrator's session. Idempotent: an existing account (409) is fine.
 *
 * The root session cookie is intentionally left in place — callers either
 * follow up with a UI login (which overwrites it) or are already root.
 */
export async function ensurePersona(
  request: APIRequestContext,
  email: string
): Promise<void> {
  const def = PERSONA_DEFS[email];
  if (!def) return; // not a journey persona (bootstrap admin, created accounts…)

  const existing = await request.get("/api/admin/users");
  if (existing.ok()) {
    const body = (await existing.json()) as { data: Array<{ email: string }> };
    if (body.data.some((u) => u.email === email)) return;
  } else {
    // Not signed in as root yet — establish the ROOT session first.
    const signIn = await request.post("/api/auth/login", {
      data: { email: BOOTSTRAP_ADMIN.email, password: DEV_PASSWORD },
    });
    expect(
      signIn.ok(),
      `ROOT login must succeed to provision ${email}, got ${signIn.status()}`
    ).toBeTruthy();
  }

  const created = await request.post("/api/admin/users", {
    data: {
      name: def.name,
      email,
      department: def.department,
      password: DEV_PASSWORD,
      role: def.role,
    },
  });
  expect(
    [201, 409].includes(created.status()),
    `provisioning ${email} must return 201 (created) or 409 (exists), got ${created.status()}`
  ).toBeTruthy();
}

export interface E2EFixtures {
  customerId: string;
  companyName: string;
  caseId: string;
  caseNumber: string;
}

/**
 * Ensures at least one customer and one case exist in the store, creating
 * them through the real APIs when empty (the default — no demo data is
 * seeded). Specs that browse "the first customer/case" call this first.
 *
 * Ownership contract: call this while signed in as the persona that must own
 * the fixtures. Customer ownership derives from the authenticated actor
 * (accountManagerId = caller), and customer/case reads are scoped per role —
 * so the current journeys call it right after `login(page, PERSONAS.commercial)`
 * and the fixtures are created as (and visible to) that commercial persona.
 */
export async function ensureFixtures(page: Page): Promise<E2EFixtures> {
  const stamp = Date.now().toString().slice(-8);

  // --- customer ------------------------------------------------------------
  const customers = await apiGet<{
    data: Array<{ id: string; companyName: string }>;
  }>(page, "/api/customers");

  let customerId: string;
  let companyName: string;
  if (customers.data.length > 0) {
    customerId = customers.data[0].id;
    companyName = customers.data[0].companyName;
  } else {
    companyName = `E2E Fixture Co ${stamp}`;
    const res = await page.request.post("/api/customers", {
      data: {
        companyName,
        sirenOrVat: `E2E-${stamp}`,
        industrySegment: "PME",
        primaryContact: {
          name: `E2E Contact ${stamp}`,
          email: `fixture.${stamp}@example.test`,
          phone: "+33 1 44 55 66 77",
          position: "IT Director",
        },
      },
    });
    expect(
      res.status(),
      `fixture customer creation must succeed, got ${res.status()}`
    ).toBe(201);
    const body = (await res.json()) as { data: { id: string; companyName: string } };
    customerId = body.data.id;
    companyName = body.data.companyName;
  }

  // --- case ----------------------------------------------------------------
  const cases = await apiGet<{
    data: Array<{ id: string; caseNumber: string; customerId: string }>;
  }>(page, "/api/cases");

  let caseId: string;
  let caseNumber: string;
  const reusable = cases.data.find((c) => c.customerId === customerId) ?? cases.data[0];
  if (reusable) {
    caseId = reusable.id;
    caseNumber = reusable.caseNumber;
  } else {
    const res = await page.request.post("/api/cases", {
      data: {
        customerId,
        title: `E2E Fixture Workspace ${stamp}`,
        priority: "NORMAL",
        classification: "INTERNAL",
        siteIds: [],
      },
    });
    expect(
      res.status(),
      `fixture case creation must succeed, got ${res.status()}`
    ).toBe(201);
    const body = (await res.json()) as { data: { id: string; caseNumber: string } };
    caseId = body.data.id;
    caseNumber = body.data.caseNumber;
  }

  return { customerId, companyName, caseId, caseNumber };
}

/**
 * Waits until the login page can be safely driven.
 *
 * On a cold `next dev` compile the server-rendered HTML arrives while its
 * chunks are still compiling; a click in that window performs a NATIVE form
 * submit (GET /login?) with no JS handler — the exact race that made the
 * original "login is broken" report reproducible (audit §4). There is no
 * reliable DOM hydration marker on this page anymore (the old demo-persona
 * panel is gone), so this waits for network quiescence best-effort and
 * login() retries the submit if the page was not hydrated yet.
 */
export async function waitForHydration(page: Page): Promise<void> {
  try {
    await page.waitForLoadState("networkidle", { timeout: 5_000 });
  } catch {
    // Dev servers keep a live HMR connection open — fall through after the
    // timeout; login()'s retry loop covers a too-early click.
  }
}

/**
 * Login through the real form (forces EN unless already set so EN assertions
 * hold). Journey personas are provisioned on demand first, so the store never
 * needs pre-seeded demo accounts.
 */
export async function login(page: Page, email: string, password = DEV_PASSWORD): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem("telco_app_lang")) {
      localStorage.setItem("telco_app_lang", "en");
    }
  });

  if (email !== BOOTSTRAP_ADMIN.email) {
    await ensurePersona(page.request, email);
  }

  // Two attempts: the first guards against a not-yet-hydrated click performing
  // a native form submit (the page reloads and stays on /login).
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto("/login");
    await waitForHydration(page);
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: /se connecter|sign in/i }).click();
    try {
      await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 10_000 });
      break;
    } catch {
      if (attempt === 1) throw new Error(`login did not leave /login for ${email}`);
    }
  }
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
