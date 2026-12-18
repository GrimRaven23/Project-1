import { test, expect } from "@playwright/test";
import {
  login,
  apiGet,
  ensureFixtures,
  PERSONAS,
  BOOTSTRAP_ADMIN,
  DEV_PASSWORD
} from "./helpers";

/**
 * E2E JOURNEY 3 — Customer-first case creation wizard.
 *
 * The wizard is ONE page with FOUR numbered sections in a single <form>:
 *
 *   1. WHO is the customer — inline creation is the FIRST option and never
 *      leaves the page; existing accounts are a pick away; the
 *      ?customerId= deep link preselects them;
 *   2. case details + the grouped qualification questionnaire;
 *   3. optional expert flag — the escalation notifies domain specialists;
 *   4. optional offer draft — totals are computed server-side from the BOM.
 *
 * Journeys:
 *   A. create a customer inline → case → expert flag → offer draft, and
 *      find every artifact persisted after a full reload;
 *   B. the ?customerId= deep link preselects an existing customer;
 *   C. customer, questionnaire, expert request and offer all survive
 *      through the API with the right shapes;
 *   D. unauthenticated callers cannot list cases (IDOR baseline).
 */
test.describe("journey: solution case wizard", () => {
  const stamp = Date.now().toString().slice(-8);
  const caseTitle = `E2E Wizard Qualification ${stamp}`;
  const wizardCompany = `E2E Wizard Co (Demo) ${stamp}`;
  const expertTitle = `E2E Wizard escalation ${stamp}`;
  const offerTitle = `E2E Wizard offer ${stamp}`;

  /**
   * Dev-server warm-up: `next dev` compiles each route lazily on its first
   * hit, and a cold compile chain (expert-request 4.5s + offer 1.4s +
   * /cases/[id] 7.3s + …) can outlast the assertions that follow it — it
   * also emits HMR hot-updates mid-test. Touching every route this journey
   * uses, up front and authenticated, moves all of that outside the timed
   * flow. In CI the suite runs against a warmed `next build` cache, so this
   * costs a few hundred milliseconds there.
   */
  test("warm up the lazily compiled routes before the timed journey", async ({ request }) => {
    const signIn = await request.post("/api/auth/login", {
      data: { email: BOOTSTRAP_ADMIN.email, password: DEV_PASSWORD }
    });
    expect(signIn.ok(), "ROOT login must succeed to warm authenticated routes").toBeTruthy();

    const warm: Array<[method: "GET" | "POST", path: string]> = [
      ["GET", "/cases/new"],
      ["GET", "/cases/CASE-WARMUP0"],
      ["GET", "/api/cases/CASE-WARMUP0"],
      ["GET", "/api/audit?caseId=CASE-WARMUP0&limit=1"],
      ["POST", "/api/cases/CASE-WARMUP0/expert-request"],
      ["POST", "/api/cases/CASE-WARMUP0/offer"],
      ["GET", "/api/customers"]
    ];
    for (const [method, path] of warm) {
      const res = await request.fetch(path, {
        method,
        ...(method === "POST" ? { data: {} } : {})
      });
      // 404/400 are fine — the route module loaded and compiled either way.
      expect(res.status(), `${method} ${path} must not 5xx during warm-up`).toBeLessThan(500);
    }
  });

  test("customer-first wizard: inline customer, expert flag and offer draft", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    await page.goto("/cases/new");
    await expect(
      page.getByRole("heading", { name: /initialize new customer solution case/i })
    ).toBeVisible();

    // --- step 1: creating a new customer is the FIRST option -------------
    const newCard = page.getByRole("radio", { name: /create a new customer/i });
    await expect(newCard).toBeVisible();
    await expect(newCard).toBeChecked();

    await page.locator("#cust-company").fill(wizardCompany);
    await page.locator("#cust-vat").fill(`E2E-WIZ-${stamp}`);
    await page.locator("#cust-contact-name").fill("E2E Wizard Contact");
    await page.locator("#cust-contact-email").fill(`wizard.${stamp}@example.test`);
    await page.locator("#cust-contact-phone").fill("+33 1 44 55 66 77");
    await page.locator("#cust-contact-position").fill("IT Director");

    await page.getByRole("button", { name: /create customer & continue/i }).click();

    // The customer is created WITHOUT leaving the wizard…
    await expect(page.getByText(/customer ready/i)).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/cases\/new/);

    // --- step 2: case details + questionnaire ----------------------------
    await page.getByPlaceholder(/multi-site fiber/i).fill(caseTitle);
    // First number input on the page is the telephony endpoint count.
    await page.locator('input[type="number"]').first().fill("24");

    // --- step 3: flag the expert need ------------------------------------
    await page.getByRole("checkbox", { name: /expert review is needed/i }).check();
    await page.locator("#expert-domain").selectOption("TELEPHONY");
    await page.locator("#expert-title").fill(expertTitle);
    await page.locator("#expert-detail").fill(
      "Validate FTTO eligibility and cloud PBX migration capacity for this wizard journey."
    );

    // --- step 4: optional offer draft ------------------------------------
    await page.getByRole("checkbox", { name: /prepare an initial offer draft/i }).check();
    await page.locator("#offer-title").fill(offerTitle);
    await page.locator("#offer-term").selectOption("48");
    await page.locator("#offer-assumptions").fill("Sous reserve d eligibility optique.\nGTR 4h ouvrées.");

    await page.getByRole("button", { name: /create case workspace/i }).click();

    // Redirects into the case workspace (never /cases/new itself).
    await page.waitForURL(
      (url) => /\/cases\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith("/new"),
      { timeout: 45_000 }
    );
    const caseId = new URL(page.url()).pathname.split("/").pop()!;
    const titleHeading = page.getByRole("heading", { name: caseTitle });
    try {
      await expect(titleHeading).toBeVisible({ timeout: 10_000 });
    } catch {
      // Dev-server hazard (cannot occur in CI, which pre-builds): the first
      // hit of a lazily compiled API route emits an HMR hot-update that can
      // cancel the workspace's in-flight initial load, wedging it on the
      // "Loading case…" spinner. The routes are warm by now, so a single
      // reload recovers deterministically.
      await page.reload();
      await expect(titleHeading).toBeVisible({ timeout: 20_000 });
    }
    await expect(page.getByText(/CASE-\d{4}-\d+/).first()).toBeVisible();

    // The expert escalation landed on the Specialists tab…
    await page.getByRole("tab", { name: "Specialists" }).click();
    await expect(
      page.getByRole("heading", { name: /specialist engineering escalations \(1\)/i })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: expertTitle })).toBeVisible();

    // …and the offer draft on the Offer Draft tab.
    await page.getByRole("tab", { name: "Offer Draft" }).click();
    await expect(page.getByRole("heading", { name: offerTitle })).toBeVisible();

    // --- persistence proof: FULL reload ----------------------------------
    await page.reload();
    await expect(page.getByRole("heading", { name: caseTitle })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/CASE-\d{4}-\d+/).first()).toBeVisible();

    // Appears in the case list too.
    await page.goto("/cases");
    await expect(page.getByText(caseTitle)).toBeVisible({ timeout: 15_000 });

    // The inline customer is a real account owned by this journey.
    const customers = await apiGet<{ data: Array<{ id: string; companyName: string }> }>(
      page,
      "/api/customers"
    );
    const wizardCustomer = customers.data.find((c) => c.companyName === wizardCompany);
    expect(wizardCustomer, "the inline-created customer must exist in the directory").toBeTruthy();

    const single = await page.request.get(`/api/cases/${caseId}`);
    expect(single.status()).toBe(200);
    const body = (await single.json()) as {
      data: {
        customerId: string;
        expertRequests: Array<{ questionTitle: string }>;
        offers: Array<{ title: string; contractTermMonths: number; status: string }>;
      };
    };
    expect(body.data.customerId).toBe(wizardCustomer!.id);
    expect(body.data.expertRequests).toHaveLength(1);
    expect(body.data.expertRequests[0].questionTitle).toBe(expertTitle);
    expect(body.data.offers).toHaveLength(1);
    expect(body.data.offers[0].contractTermMonths).toBe(48);
    expect(body.data.offers[0].status).toBe("DRAFT");
  });

  test("the ?customerId= deep link preselects an existing customer", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    const fx = await ensureFixtures(page);

    await page.goto(`/cases/new?customerId=${fx.customerId}`);
    const existingCard = page.getByRole("radio", { name: /use an existing customer/i });
    await expect(existingCard).toBeVisible();
    await expect(existingCard).toBeChecked();
    await expect(page.locator("#new-case-customer")).toHaveValue(fx.customerId);
  });

  test("created case carries the full questionnaire through the API", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    const cases = await apiGet<{
      data: Array<{ id: string; title: string; questionnaire: { telephonyEndpointsCount?: number } }>;
    }>(page, "/api/cases");
    const mine = cases.data.find((c) => c.title === caseTitle);
    expect(mine, "case created by the wizard must be listable").toBeTruthy();
    expect(mine!.questionnaire, "questionnaire snapshot must be stored").toBeTruthy();
    // The wizard's grouped form filled 24 endpoints — not the old default 10.
    expect(mine!.questionnaire.telephonyEndpointsCount).toBe(24);

    // Fetching the case directly must 200 (ownership scoping intact).
    const single = await page.request.get(`/api/cases/${mine!.id}`);
    expect(single.status()).toBe(200);
  });

  test("a case cannot be read by an unauthenticated caller (IDOR baseline)", async ({ request }) => {
    const casesRes = await request.get("/api/cases");
    expect(casesRes.status()).toBe(401);
  });
});
