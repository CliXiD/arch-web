import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { cabMe, crList, shopEditorMe } from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function stubAwaiting(list: (url: URL) => Reply, me: unknown = shopEditorMe) {
  return stubApi({ "/api/v1/me": { body: me }, "/api/v1/change-requests": list });
}

const listUrls = (fetchMock: ReturnType<typeof stubApi>) =>
  requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/change-requests");

const awaiting = { items: [crList.items[0]], next_cursor: null };

describe("my approvals", () => {
  it("lists the CRs waiting for the user's decision, each linking to its page", async () => {
    const fetchMock = stubAwaiting(() => ({ body: awaiting }));
    renderAt("/approvals");

    expect(await screen.findByRole("heading", { name: "My approvals" })).toBeInTheDocument();
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["CR", "Title", "Status", "Environment", "Planned start", "Requester"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]!).getByRole("link", { name: "CR-9" })).toHaveAttribute("href", "/changes/9");
    expect(rows[0]).toHaveTextContent("Move orders-db");
    const urls = listUrls(fetchMock);
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get("awaiting")).toBe("me");
    expect([...urls[0]!.searchParams.keys()]).toEqual(["awaiting"]);
  });

  it("loads more while the API returns a next_cursor", async () => {
    const user = userEvent.setup();
    const fetchMock = stubAwaiting((url) =>
      url.searchParams.get("cursor") === "next"
        ? { body: { items: [crList.items[1]], next_cursor: null } }
        : { body: { items: [crList.items[0]], next_cursor: "next" } },
    );
    renderAt("/approvals");

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: "CR-7" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CR-9" })).toBeInTheDocument();
    expect(listUrls(fetchMock)[1]!.searchParams.get("awaiting")).toBe("me");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("says when nothing is waiting", async () => {
    stubAwaiting(() => ({ body: { items: [], next_cursor: null } }), cabMe);
    renderAt("/approvals");

    expect(await screen.findByText("Nothing waiting for your decision")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows loading, then an error with Try again", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubAwaiting(() =>
      fail ? { status: 500, body: { type: "about:blank", title: "Internal Server Error", status: 500 } } : { body: awaiting },
    );
    renderAt("/approvals");

    expect(await screen.findByText("Loading approvals…")).toBeInTheDocument();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load approvals");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "CR-9" })).toBeInTheDocument();
    expect(listUrls(fetchMock)).toHaveLength(2);
  });
});
