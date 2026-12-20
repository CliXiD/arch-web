import { expect, test } from "@playwright/test";

test("the node page shows Payments API, its edges and the Impact action", async ({ page }) => {
  await page.goto("/nodes/prod/payments-api");
  await expect(page.getByRole("heading", { name: "Payments API", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Impact", exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Edges" }).click();
  const outgoing = page.getByRole("table", { name: "Outgoing" });
  await expect(outgoing.getByRole("link", { name: "orders-db", exact: true })).toBeVisible();
  await expect(outgoing.getByRole("link", { name: "core-banking", exact: true })).toBeVisible();
});
