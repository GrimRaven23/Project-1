import { test, expect } from "@playwright/test";
import { login, logout, apiGet, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY 4 — Expert flow, including restricted-note confidentiality.
 *
 * Commercial raises a specialist escalation → domain expert answers with a
 * client-safe recommendation AND internal SECURITY_SENSITIVE notes →
 * commercial sees the recommendation and MUST NOT see the internal notes,
 * in the page body or in any API payload.
 *
 * Runs serially by design (shared development database).
 */
test.describe("journey: expert flow", () => {
  const stamp = Date.now().toString().slice(-8);
  const recSentinel = `E2E-REC-CLIENT-SAFE-${stamp}`;
  const secretSentinel = `E2E-SECRET-INTERNAL-${stamp}`;

  let caseId = "";
  let caseNumber = "";

  test.describe.configure({ mode: "serial" });

  test("commercial raises a specialist escalation", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    // Find a real case through the API, then open it in the UI.
    const cases = await apiGet<{ data: Array<{ id: string; caseNumber: string }> }>(
      page,
      "/api/cases"
    );
    expect(cases.data.length, "seeded development case required").toBeGreaterThan(0);
    caseId = cases.data[0].id;
    caseNumber = cases.data[0].caseNumber;

    await page.goto(`/cases/${caseId}`);
    await expect(page.getByText(caseNumber).first()).toBeVisible({ timeout: 20_000 });

    // TabsTrigger renders a plain <button> without role="tab" (a11y finding).
    await page.getByRole("button", { name: /^specialists/i }).click();
    await page.getByRole("button", { name: /new escalation/i }).click();

    // The new request appears in OPEN state in the specialists tab.
    await expect(
      page.locator("text=/NETWORK SDWAN Architecture & Throughput Review/").first()
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("text=OPEN").first()).toBeVisible();
  });

  test("domain expert answers with client-safe and internal notes", async ({ page }) => {
    await logout(page);
    await login(page, PERSONAS.networkExpert);

    await page.goto("/experts");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Newest matching request (API returns desc by createdAt).
    const card = page
      .locator("div.rounded-2xl")
      .filter({ hasText: "Architecture & Throughput Review" })
      .filter({ hasText: "OPEN" })
      .first();
    await expect(card).toBeVisible({ timeout: 20_000 });

    await card.getByRole("button", { name: /review & add notes/i }).click();

    // Modal open: both fields are editable for this role
    // (has expert_requests:respond + expert_notes:view_confidential).
    const rec = page.getByPlaceholder(/provide clear, authoritative/i);
    const notes = page.getByPlaceholder(/internal engineering calculations/i);
    await expect(rec).toBeVisible({ timeout: 10_000 });
    await expect(notes).toBeVisible();

    await rec.fill(`${recSentinel} — dual-link SD-WAN design validated, BOM attached.`);
    await notes.fill(`${secretSentinel} raw topology, unmasked supplier pricing.`);

    await page
      .getByRole("button", { name: /submit expert recommendation|soumettre l'avis technique/i })
      .click();

    // Modal closes; the request now shows COMPLETED in the refreshed queue.
    // (Re-locate without the OPEN filter — the card no longer matches it.)
    await expect(page.getByPlaceholder(/provide clear, authoritative/i)).toBeHidden({
      timeout: 15_000,
    });
    const completedCard = page
      .locator("div.rounded-2xl")
      .filter({ hasText: "Architecture & Throughput Review" })
      .filter({ hasText: "COMPLETED" })
      .first();
    await expect(completedCard).toBeVisible({ timeout: 15_000 });
  });

  test("commercial sees the recommendation but NOT the restricted notes", async ({ page }) => {
    await logout(page);
    await login(page, PERSONAS.commercial);

    await page.goto(`/cases/${caseId}`);
    await page.getByRole("button", { name: /^specialists/i }).click();

    // Client-safe recommendation is visible…
    await expect(page.getByText(recSentinel, { exact: false }).first()).toBeVisible({
      timeout: 20_000,
    });
    // …and the internal sentinel appears NOWHERE on the commercial's screen.
    await expect(page.locator("body")).not.toContainText(secretSentinel);

    // Opening the review modal must show the redaction notice, not the notes.
    // Scope to OUR request's card — previous runs may have left other completed
    // requests on the same seeded case (strict-mode: multiple matches otherwise).
    const ourCard = page
      .locator("div.rounded-2xl")
      .filter({ hasText: recSentinel })
      .first();
    await ourCard.getByRole("button", { name: /open full review/i }).click();
    await expect(page.getByText(/\[REDACTED: RESTRICTED TO DOMAIN SPECIALISTS/)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByPlaceholder(/internal engineering calculations/i)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(secretSentinel);
  });

  test("API responses never leak restricted notes to the commercial", async ({ page }) => {
    await logout(page);
    await login(page, PERSONAS.commercial);

    const res = await page.request.get(`/api/cases/${caseId}`);
    expect(res.status()).toBe(200);
    const raw = await res.text();
    expect(raw).toContain(recSentinel);
    expect(raw).not.toContain(secretSentinel);

    // The expert queue itself must stay 403 for this role.
    const queue = await page.request.get("/api/experts");
    expect(queue.status()).toBe(403);
  });
});
