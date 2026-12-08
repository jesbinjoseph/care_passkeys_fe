import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end test against a running stack (see README "End-to-end test"):
 * care backend with care_passkeys, care_fe with the LoginActions slot on
 * http://localhost:4000, and this plug served on :4173 and enabled.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.CARE_FE_URL ?? "http://localhost:4031",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
