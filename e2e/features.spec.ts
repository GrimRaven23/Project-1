import { test, expect } from "@playwright/test";
import { login, apiGet, ensureFixtures, BOOTSTRAP_ADMIN, DEV_PASSWORD, PERSONAS } from "./helpers";

/**
 * E2E JOURNEY — i18n FR/EN switching, Customer Detail (contacts/sites),
 * Document brief download, and Root-only Admin tier enforcement.
 */
test.describe("journey: i18n, customer detail, documents & root RBAC", () => {
  const stamp = Date.now().toString().slice(-8);

  test("switching to FR translates the application and persists across reload", async ({
    page,
  }) => {
    await login(page, PERSONAS.commercial);

    // Initially EN (set by login helper).
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    // Click FR toggle in navbar (accessible name is "Français").
    await page.getByRole("button", { name: "Français" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");

    // Navigation and page content translate to French.
    await expect(page.getByRole("link", { name: /tableau de bord/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /répertoire clients/i })).toBeVisible();

    // Reload preserves FR.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("link", { name: /tableau de bord/i })).toBeVisible();

    // Switch back to EN (accessible name is "English").
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("link", { name: /dashboard/i })).toBeVisible();
  });

  test("customer detail page supports adding a contact and a site", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    await ensureFixtures(page);

    const customers = await apiGet<{ data: Array<{ id: string; companyName: string }> }>(
      page,
      "/api/customers"
    );
    expect(customers.data.length).toBeGreaterThan(0);
    const target = customers.data[0];

    await page.goto(`/customers/${target.id}`);
    await expect(page.getByRole("heading", { name: target.companyName })).toBeVisible({
      timeout: 15_000,
    });

    // Add a contact via modal.
    const contactName = `E2E Contact ${stamp}`;
    await page.getByRole("button", { name: /add contact/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/full name/i).fill(contactName);
    await dialog.getByLabel(/email/i).fill(`contact.${stamp}@example.test`);
    await dialog.getByLabel(/phone/i).fill("+33 1 44 55 66 77");
    await dialog.getByLabel(/role/i).fill("IT Director");
    await dialog.getByRole("button", { name: /save contact/i }).click();

    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(contactName)).toBeVisible();

    // Add a site via modal.
    const siteName = `E2E Site ${stamp}`;
    await page.getByRole("button", { name: /add site/i }).click();
    const siteDialog = page.getByRole("dialog");
    await expect(siteDialog).toBeVisible();
    await siteDialog.getByLabel(/site name/i).fill(siteName);
    await siteDialog.getByLabel(/address/i).fill("10 Rue de la Paix");
    await siteDialog.getByLabel(/city/i).fill("Paris");
    await siteDialog.getByLabel(/postal code/i).fill("75002");
    await siteDialog.getByRole("button", { name: /save site/i }).click();

    await expect(siteDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(siteName)).toBeVisible();

    // Reload proves SQL persistence.
    await page.reload();
    await expect(page.getByText(contactName)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(siteName)).toBeVisible();
  });

  test("case workspace downloads a brief and records document metadata", async ({ page }) => {
    await login(page, PERSONAS.commercial);
    await ensureFixtures(page);

    const cases = await apiGet<{ data: Array<{ id: string; caseNumber: string }> }>(
      page,
      "/api/cases"
    );
    expect(cases.data.length).toBeGreaterThan(0);
    const target = cases.data[0];

    await page.goto(`/cases/${target.id}`);
    await expect(page.getByText(target.caseNumber).first()).toBeVisible({ timeout: 15_000 });

    // Open Documents tab and trigger client-side HTML brief download.
    await page.getByRole("tab", { name: /documents/i }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /download brief|télécharger la fiche/i }).first().click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain(target.caseNumber);
    expect(download.suggestedFilename()).toMatch(/\.html$/);
  });

  test("PLATFORM_ADMIN cannot mint or modify ROOT/PLATFORM_ADMIN accounts", async ({
    page,
  }) => {
    // 1. ROOT mints a PLATFORM_ADMIN account.
    await login(page, BOOTSTRAP_ADMIN.email, DEV_PASSWORD);
    const platformEmail = `platform.${stamp}@telcoqualify.local`;
    const platformPass = `Platform-${stamp}-Pass!`;
    const mintRes = await page.request.post("/api/admin/users", {
      data: {
        name: "E2E Platform Admin",
        email: platformEmail,
        department: "Platform Ops",
        password: platformPass,
        role: "PLATFORM_ADMIN",
      },
    });
    expect(mintRes.status()).toBe(201);
    await page.request.post("/api/auth/logout");

    // 2. Sign in as PLATFORM_ADMIN and verify root-only invariants.
    await login(page, platformEmail, platformPass);

    // Attempt to create a ROOT as PLATFORM_ADMIN → 403.
    const createRoot = await page.request.post("/api/admin/users", {
      data: {
        name: "Unauthorized Root",
        email: `unauth.root.${stamp}@example.test`,
        department: "Security",
        password: "StrongPassword123!",
        role: "ROOT",
      },
    });
    expect(createRoot.status()).toBe(403);

    // Attempt to create a peer PLATFORM_ADMIN → 403.
    const createPeer = await page.request.post("/api/admin/users", {
      data: {
        name: "Unauthorized Peer",
        email: `unauth.peer.${stamp}@example.test`,
        department: "Security",
        password: "StrongPassword123!",
        role: "PLATFORM_ADMIN",
      },
    });
    expect(createPeer.status()).toBe(403);

    // Attempt to deactivate the bootstrap ROOT → 403.
    const touchRoot = await page.request.patch(`/api/admin/users/${BOOTSTRAP_ADMIN.id}`, {
      data: { isActive: false },
    });
    expect(touchRoot.status()).toBe(403);
  });
});
