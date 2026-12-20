import { expect, test as setup } from "@playwright/test";

import { authFile, type User } from "./auth";

// Tokens stay in memory, so each spec signs in again; Keycloak's session cookie in the saved state
// makes that redirect return at once.
for (const user of ["viewer", "editor"] satisfies User[]) {
  setup(`sign in as ${user}`, async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Username or email").fill(user);
    await page.getByLabel("Password", { exact: true }).fill("password");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("heading", { name: "Architecture E2E" })).toBeVisible();
    await page.context().storageState({ path: authFile(user) });
  });
}
