import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { crList, ordersEditorMe, teams, viewerMe } from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function stubList(list: (url: URL) => Reply, me: unknown = ordersEditorMe) {
  return stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/environments": { body: environments },
    "/api/v1/teams": { body: teams },
    "/api/v1/change-requests": list,
  });
}

const listUrls = (fetchMock: ReturnType<typeof stubApi>) =>
  requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/change-requests");

describe("change requests list", () => {
  it("lists the change requests in the API's order, each linking to its page", async () => {
    stubList(() => ({ body: crList }));
    renderAt("/changes");

    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["CR", "Title", "Status", "Environment", "Planned start", "Requester"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[1]?.textContent)).toEqual(["Move orders-db", "Upgrade orders-api"]);
    expect(within(rows[0]!).getByRole("link", { name: "CR-9" })).toHaveAttribute("href", "/changes/9");
    expect(within(rows[1]!).getByRole("link", { name: "CR-7" })).toHaveAttribute("href", "/changes/7");
    expect(rows[0]).toHaveTextContent("Submitted");
    expect(rows[1]).toHaveTextContent("Draft");
    expect(screen.getByRole("link", { name: "New change request" })).toHaveAttribute("href", "/changes/new");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("sends the status, environment and team filters", async () => {
    const user = userEvent.setup();
    const fetchMock = stubList(() => ({ body: crList }));
    renderAt("/changes");
    await screen.findByRole("table");
    await screen.findByRole("option", { name: "Orders" });
    await screen.findByRole("option", { name: "prod" });

    await user.selectOptions(screen.getByLabelText("Status"), "submitted");
    await user.selectOptions(screen.getByLabelText("Environment"), "prod");
    await user.selectOptions(screen.getByLabelText("Team"), "orders");

    await expect
      .poll(() => listUrls(fetchMock).at(-1)?.search)
      .toBe("?status=submitted&environment=prod&team=orders");
    expect(listUrls(fetchMock)[0]?.search).toBe("");
  });

  it("filters by the outcome statuses", async () => {
    const user = userEvent.setup();
    const fetchMock = stubList(() => ({ body: crList }));
    renderAt("/changes");
    await screen.findByRole("table");

    const status = screen.getByLabelText("Status");
    for (const name of ["Implemented", "Failed", "Closed"]) {
      expect(within(status).getByRole("option", { name })).toBeInTheDocument();
    }
    await user.selectOptions(status, "Implemented");
    await expect.poll(() => listUrls(fetchMock).at(-1)?.href).toBe("http://api.test/api/v1/change-requests?status=implemented");
  });

  it("loads the next page while there is a cursor", async () => {
    const user = userEvent.setup();
    const fetchMock = stubList((url) =>
      url.searchParams.get("cursor") === "next"
        ? { body: { items: [crList.items[1]], next_cursor: null } }
        : { body: { items: [crList.items[0]], next_cursor: "next" } },
    );
    renderAt("/changes");
    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: "CR-7" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CR-9" })).toBeInTheDocument();
    expect(listUrls(fetchMock).at(-1)?.searchParams.get("cursor")).toBe("next");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("says when there is none, and hides New change request from a viewer", async () => {
    stubList(() => ({ body: { items: [], next_cursor: null } }), viewerMe);
    renderAt("/changes");
    expect(await screen.findByText("No change requests yet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New change request" })).not.toBeInTheDocument();
  });

  it("shows loading, then an error with Try again", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubList(() =>
      fail ? { status: 500, body: { type: "about:blank", title: "Internal Server Error", status: 500 } } : { body: crList },
    );
    renderAt("/changes");
    expect(await screen.findByText("Loading change requests…")).toHaveAttribute("role", "status");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load change requests");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(listUrls(fetchMock)).toHaveLength(2);
  });

  it("is reachable from the header", async () => {
    const user = userEvent.setup();
    stubList(() => ({ body: crList }));
    renderAt("/");
    await user.click(await screen.findByRole("link", { name: "Change requests" }));
    expect(await screen.findByRole("heading", { name: "Change requests" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/changes");
  });
});
