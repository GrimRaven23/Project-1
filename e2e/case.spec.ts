import { test, expect } from "@playwright/test";
import { login, apiGet, ensureFixtures, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY 3 — Solution case creation and requirements capture.
 *
 * Customer → new solution case → intake questionnaire → save → reload →
 * the case and its answers must come back from the database.
 *
 * No demo data is seeded: the journey provisions its own fixtures through the
 * real APIs (ensureFixtures) before driving the UI.
 */
test.describe("journey: solution case", () => {
  const stamp = Date.now().toString().slice(-8);
  const caseTitle = `E2E Multi-Site Qualification ${stamp}`;

  test("create a case with intake answers and persist it", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    await ensureFixtures(page);

    await page.goto("/cases/new");
    await expect(
      page.getByRole("heading", { name: /initialize new customer solution case/i })
    ).toBeVisible();

    // Customer select defaults to the first account; pick explicitly so the
    // intent is clear even if ordering changes.
    const customerSelect = page.locator("select").first();
    await customerSelect.selectOption({ index: 0 });

    // Title (label not associated → placeholder selector).
    await page
      .getByPlaceholder(/multi-site fiber/i)
      .fill(caseTitle);

    // Intake questionnaire — real inputs drive the qualification engine.
    const endpoints = page.locator('input[type="number"]').first();
    await endpoints.fill("24");

    await page.getByRole("button", { name: /create case workspace/i }).click();

    // Redirects into the case workspace.
    await page.waitForURL(/\/cases\/[^/]+$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: caseTitle })).toBeVisible();
    // Case number badge is rendered (CASE-YYYY-NNN format).
    await expect(page.getByText(/CASE-\d{4}-\d+/).first()).toBeVisible();

    // --- persistence proof: FULL reload --------------------------------
    await page.reload();
    await expect(page.getByRole("heading", { name: caseTitle })).toBeVisible({
      timeout: 15_000,
    });

    // Appears in the case list too.
    await page.goto("/cases");
    await expect(page.getByText(caseTitle)).toBeVisible({ timeout: 15_000 });
  });

  test("created case carries the questionnaire through the API", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    const cases = await apiGet<{ data: Array<{ id: string; title: string; questionnaire: unknown }> }>(
      page,
      "/api/cases"
    );
    const mine = cases.data.find((c) => c.title === caseTitle);
    expect(mine, "case created by the previous test must be listable").toBeTruthy();
    expect(mine!.questionnaire, "questionnaire snapshot must be stored").toBeTruthy();

    // Fetching the case directly must 200 (ownership scoping intact).
    const single = await page.request.get(`/api/cases/${mine!.id}`);
    expect(single.status()).toBe(200);
  });

  test("a case cannot be read by an unauthenticated caller (IDOR baseline)", async ({ request }) => {
    const casesRes = await request.get("/api/cases");
    expect(casesRes.status()).toBe(401);
  });
});
