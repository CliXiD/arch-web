import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminTeams, adminTypes } from "../test/admin";
import { adminMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function stubAdmin(me: Reply) {
  return stubApi({
    "/api/v1/me": me,
    "/api/v1/teams": { body: adminTeams },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: adminTypes },
    "/api/v1/history": { body: { items: [], next_cursor: null } },
  });
}

describe("admin area", () => {
  it("shows an admin the Admin link, current on /admin/teams, and the Admin navigation with Teams, Environments, Types and Audit", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/teams");

    const main = within(await screen.findByRole("banner")).getByRole("navigation", { name: "Main" });
    const admin = await within(main).findByRole("link", { name: "Admin" });
    expect(admin).toHaveAttribute("href", "/admin/teams");
    expect(admin).toHaveAttribute("aria-current", "page");

    const sub = await screen.findByRole("navigation", { name: "Admin" });
    const links = within(sub).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Teams", "Environments", "Types", "Audit"]);
    expect(links[0]).toHaveAttribute("href", "/admin/teams");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).toHaveAttribute("href", "/admin/environments");
    expect(links[1]).not.toHaveAttribute("aria-current");
    expect(links[2]).toHaveAttribute("href", "/admin/types");
    expect(links[2]).not.toHaveAttribute("aria-current");
    expect(links[3]).toHaveAttribute("href", "/admin/audit");
    expect(links[3]).not.toHaveAttribute("aria-current");
    expect(await screen.findByRole("heading", { name: "Teams" })).toBeInTheDocument();
  });

  it("marks Audit current on /admin/audit for an admin", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/audit");

    const main = within(await screen.findByRole("banner")).getByRole("navigation", { name: "Main" });
    expect(await within(main).findByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page");
    const sub = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(sub).getByRole("link", { name: "Audit" })).toHaveAttribute("aria-current", "page");
    expect(within(sub).getByRole("link", { name: "Teams" })).not.toHaveAttribute("aria-current");
    expect(await screen.findByRole("heading", { name: "Audit" })).toBeInTheDocument();
  });

  it("marks Environments current on /admin/environments, with the Admin link still current", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/environments");

    const main = within(await screen.findByRole("banner")).getByRole("navigation", { name: "Main" });
    expect(await within(main).findByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page");
    const sub = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(sub).getByRole("link", { name: "Environments" })).toHaveAttribute("aria-current", "page");
    expect(within(sub).getByRole("link", { name: "Teams" })).not.toHaveAttribute("aria-current");
    expect(await screen.findByRole("heading", { name: "Environments" })).toBeInTheDocument();
  });

  it("marks Types current on /admin/types for an admin", async () => {
    stubAdmin({ body: adminMe });
    renderAt("/admin/types");

    const sub = await screen.findByRole("navigation", { name: "Admin" });
    expect(within(sub).getByRole("link", { name: "Types" })).toHaveAttribute("aria-current", "page");
    expect(within(sub).getByRole("link", { name: "Teams" })).not.toHaveAttribute("aria-current");
    expect(await screen.findByRole("heading", { name: "Types" })).toBeInTheDocument();
  });

  it.each([
    ["an editor", editorMe],
    ["a viewer", viewerMe],
  ])("shows %s only the guard message on /admin/environments, and writes nothing", async (_, me) => {
    const fetchMock = stubAdmin({ body: me });
    renderAt("/admin/environments");

    expect(await screen.findByText("You need the admin role")).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("navigation", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Environments" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const writes = fetchMock.mock.calls.filter(([input]) => {
      const request = input instanceof Request ? input : new Request(String(input));
      return request.method !== "GET" && new URL(request.url).pathname.startsWith("/api/v1/environments");
    });
    expect(writes).toEqual([]);
  });

  it.each([
    ["an editor", editorMe],
    ["a viewer", viewerMe],
  ])("tells %s on /admin/types they need the admin role, without loading or writing types", async (_, me) => {
    const fetchMock = stubAdmin({ body: me });
    renderAt("/admin/types");

    expect(await screen.findByText("You need the admin role")).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("heading", { name: "Types" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(requestedUrls(fetchMock).filter((u) => u.pathname.startsWith("/api/v1/admin/types"))).toEqual([]);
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
