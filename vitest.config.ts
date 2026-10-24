import { defineConfig } from "vitest/config";

/**
 * Vitest scope: unit + integration tests under src/ only.
 *
 * The Playwright journeys in e2e/ use `*.spec.ts` too — without this config
 * vitest's default include picks them up, tries to run Playwright tests under
 * the wrong runner, and reports bogus failures. E2E runs via `npm run test:e2e`.
 */
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["node_modules/**", "e2e/**", "test-results/**", "playwright-report/**"],
    // Each persistence test file provisions its own isolated PGlite instance.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
