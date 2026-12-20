import { expect, test } from "@playwright/test";

test("the impact of core-banking lists Payments API upstream", async ({ page }) => {
  await page.goto("/nodes/prod/core-banking");
  await page.getByRole("link", { name: "Impact", exact: true }).click();

  await expect(page).toHaveURL(/\/impact\/prod\/core-banking/);
  await expect(page.getByRole("heading", { name: "Impact analysis", level: 2 })).toBeVisible();
  const upstream = page.getByRole("region", { name: "Upstream (impacted)" });
  await expect(upstream.getByRole("link", { name: "Payments API" })).toBeVisible();
});
