import { expect, test } from "@playwright/test";

import { authFile } from "./auth";

test.describe("as viewer", () => {
  test.use({ storageState: authFile("viewer") });

  test("shows the landscape without Add node", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Landscape", exact: true })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Search nodes" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Add node" })).toHaveCount(0);
  });
});

test.describe("as editor", () => {
  test.use({ storageState: authFile("editor") });

  test("shows Add node on the landscape", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Add node" })).toBeVisible();
  });
});
