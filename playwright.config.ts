import { defineConfig, devices } from "@playwright/test";

/**
 * E2E configuration.
 *
 * Locally: reuses the already-running dev server on :3000 (fast iteration,
 * no port fights — see F-DX-01) and does NOT start a second one.
 * CI: starts its own server via webServer and waits for /api/health/liveness.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Serial by default: the journeys share one seeded development database and
  // create records; parallel runs would fight over the same fixtures.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.CI
    ? {
        command: "npm run dev",
        url: "http://localhost:3000/api/health/liveness",
        reuseExistingServer: false,
        timeout: 120_000,
      }
    : undefined,
});
