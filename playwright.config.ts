import { defineConfig, devices } from "@playwright/test";

import { authFile } from "./e2e/auth";

/**
 * The e2e suite against the hub's local stack: Keycloak on 8180, arch-api on 8080 with the sample
 * graph, and the SPA on 5173 (the only origin the realm's arch-web client accepts). It reuses a
 * running dev server, or starts one. Read-only: it writes nothing to the model.
 */
export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
    video: "off",
  },
  projects: [
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: authFile("viewer") },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: "pnpm dev --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
  },
});
