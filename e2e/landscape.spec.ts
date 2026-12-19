import { expect, type Page, test } from "@playwright/test";

/** The landscape of prod, the sample graph's environment. */
async function openProd(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.getByRole("combobox", { name: "Environment" }).selectOption("prod");
  return page.getByRole("region", { name: "Landscape graph" });
}

test("renders the sample nodes of prod", async ({ page }) => {
  const graph = await openProd(page);
  await expect(page.getByRole("heading", { name: "Landscape", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Environment" })).toHaveValue("prod");
  await expect(graph.getByLabel(/^Payments API, /)).toBeVisible();
  await expect(graph.getByLabel(/^Core banking, /)).toBeVisible();
});

test("search chooses Payments API", async ({ page }) => {
  const graph = await openProd(page);
  await expect(graph.getByLabel(/^Payments API, /)).toBeVisible();

  await page.getByRole("combobox", { name: "Search nodes" }).fill("payments");
  const option = page.getByRole("listbox", { name: "Search results" }).getByRole("option", { name: /^Payments API/ });
  await expect(option).toBeVisible();
  await option.click();

  await expect(page.getByRole("listbox", { name: "Search results" })).toBeHidden();
  await expect(graph.getByLabel(/^Payments API, .*, search result$/)).toBeVisible();
});
