import { test, expect } from "@playwright/test";
import { login, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY 2 — Create a customer and prove it persists.
 *
 * This doubles as a user-visible persistence proof: create → full page reload →
 * record must still exist (it is served from SQL, not from client state).
 */
test.describe("journey: customer creation", () => {
  // Unique per run so repeated runs never collide on the DB-level
  // UNIQUE(siren_or_vat) constraint.
  const stamp = Date.now().toString().slice(-8);
  const companyName = `E2E Navigator (Demo) ${stamp}`;
  const vat = `FR-E2E-${stamp}`;
  const contactEmail = `navigator.${stamp}@example.test`;

  test("create customer, survive reload, find via search", async ({ page }) => {
    await login(page, PERSONAS.commercial);

    // --- create -------------------------------------------------------
    await page.goto("/customers");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("button", { name: /new customer/i }).click();

    const modal = page.locator("div.fixed.inset-0");
    await expect(modal).toBeVisible();

    // Labels are not associated with inputs (a11y finding) → placeholders.
    await modal.locator('input[placeholder="AeroTech Solutions"]').fill(companyName);
    await modal.locator('input[placeholder="FR12345678901"]').fill(vat);
    await modal.locator('input[placeholder="Full name"]').fill("E2E Navigator");
    await modal.locator('input[placeholder="name@company.com"]').fill(contactEmail);
    await modal.locator('input[placeholder="+33 1 23 45 67 89"]').fill("+33 1 99 88 77 66");
    await modal.locator('input[placeholder="DSI / CTO"]').fill("DSI");

    await modal.getByRole("button", { name: /create customer/i }).click();

    // Modal closes and the new card renders.
    await expect(modal).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(companyName)).toBeVisible();

    // --- persistence proof: FULL reload --------------------------------
    await page.reload();
    await expect(page.getByText(companyName)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(vat)).toBeVisible();

    // --- search -------------------------------------------------------
    await page.getByPlaceholder(/search by company/i).fill(vat);
    await expect(page.getByText(companyName)).toBeVisible({ timeout: 10_000 });
    // Seeded customers must be filtered out by the unique VAT search.
    await expect(page.getByText("AeroTech Solutions (Demo)")).toBeHidden();

    // Nonsense search → explicit empty state, not a blank screen.
    await page.getByPlaceholder(/search by company/i).fill("zzz-no-such-customer-zzz");
    await expect(page.getByText(/no customers match your search/i)).toBeVisible();
  });

  test("duplicate VAT is rejected by the database with a visible error", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    await page.goto("/customers");

    await page.getByRole("button", { name: /new customer/i }).click();
    const modal = page.locator("div.fixed.inset-0");
    await modal.locator('input[placeholder="AeroTech Solutions"]').fill(`E2E Duplicate (Demo) ${Date.now()}`);
    // Reuse the VAT created by the previous test → must trip UNIQUE(siren_or_vat).
    await modal.locator('input[placeholder="FR12345678901"]').fill(vat);
    await modal.locator('input[placeholder="Full name"]').fill("Dup Contact");
    await modal.locator('input[placeholder="name@company.com"]').fill(`dup.${Date.now()}@example.test`);
    await modal.locator('input[placeholder="+33 1 23 45 67 89"]').fill("+33 1 00 00 00 00");
    await modal.locator('input[placeholder="DSI / CTO"]').fill("DSI");

    await modal.getByRole("button", { name: /create customer/i }).click();

    // The modal stays open and surfaces the error (no silent failure).
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/conflict|exists|already|409|duplicate/i).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test("unauthenticated caller cannot read the customer directory", async ({ request }) => {
    const res = await request.get("/api/customers");
    expect(res.status()).toBe(401);
  });
});
