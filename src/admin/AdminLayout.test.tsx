import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminTeams } from "../test/admin";
import { adminMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, stubApi, testConfig, testUser } from "../test/fakeAuth";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function stubAdmin(me: Reply) {
  return stubApi({ "/api/v1/me": me, "/api/v1/teams": { body: adminTeams } });
}

describe("admin area", () => {
  it("shows an admin the Admin link, current on /admin/teams, and the Admin navigation with Teams", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/teams");

    const main = within(await screen.findByRole("banner")).getByRole("navigation", { name: "Main" });
    const admin = await within(main).findByRole("link", { name: "Admin" });
    expect(admin).toHaveAttribute("href", "/admin/teams");
    expect(admin).toHaveAttribute("aria-current", "page");

    const sub = await screen.findByRole("navigation", { name: "Admin" });
    const links = within(sub).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Teams"]);
    expect(links[0]).toHaveAttribute("href", "/admin/teams");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("heading", { name: "Teams" })).toBeInTheDocument();
  });

  it.each([
    ["an editor", editorMe],
    ["a viewer", viewerMe],
  ])("hides the Admin link from %s and tells them they need the admin role", async (_, me) => {
    stubAdmin({ body: me });
    renderAt("/admin/teams");

    expect(await screen.findByText("You need the admin role")).toHaveAttribute("role", "alert");
    const main = within(screen.getByRole("banner")).getByRole("navigation", { name: "Main" });
    expect(within(main).queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Teams" })).not.toBeInTheDocument();
  });

  it.each(["/admin", "/admin/nope"])("tells a non-admin they need the admin role on %s", async (path) => {
    stubAdmin({ body: viewerMe });
    renderAt(path);

    expect(await screen.findByText("You need the admin role")).toBeInTheDocument();
    expect(screen.queryByText("Page not found")).not.toBeInTheDocument();
  });

  it("shows the guard message when /me fails", async () => {
    stubAdmin({ status: 500, body: { title: "Internal Server Error", status: 500 } });
    renderAt("/admin/teams");

    expect(await screen.findByText("You need the admin role")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("redirects /admin to /admin/teams for an admin", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin");

    expect(await screen.findByRole("heading", { name: "Teams" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/admin/teams");
  });

  it("shows Page not found for an unknown admin path to an admin", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/nope");

    expect(await screen.findByText("Page not found")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Admin" })).toBeInTheDocument();
  });
});
