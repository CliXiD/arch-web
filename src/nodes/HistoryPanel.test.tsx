import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { formatTime } from "../changes/format";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { emptyPage, historyPage1, historyPage2, incomingPage, ordersApi } from "../test/nodes";

const serverError: Reply = {
  status: 500,
  body: { type: "about:blank", title: "Internal Server Error", status: 500, detail: "database exploded" },
};

/** The history in two pages: history-2 is the cursor of the second. */
function pagedHistory(url: URL): Reply {
  return { body: url.searchParams.get("cursor") === "history-2" ? historyPage2 : historyPage1 };
}

/** Stubs /me, orders-api in prod, its edges and /history with history. */
function stubNode(history: Reply | ((url: URL) => Reply | Promise<Reply>) = pagedHistory) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/nodes/prod/orders-api": { body: ordersApi },
    "/api/v1/edges": { body: incomingPage },
    "/api/v1/history": history,
  });
}

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function historyUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/history");
}

const panel = () => screen.getByRole("tabpanel", { name: "History" });

/** The history list's entries, once it shows. */
async function entries() {
  const list = await within(await screen.findByRole("tabpanel", { name: "History" })).findByRole("list");
  return within(list).getAllByRole("listitem");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("node history tab", () => {
  it("lists the entries newest first with when, who, what and source", async () => {
    const user = userEvent.setup();
    const fetchMock = stubNode();
    renderAt("/nodes/prod/orders-api?tab=history");

    const items = await entries();
    expect(items).toHaveLength(4);
    const [update, edgeCreate, edgeDelete, nodeCreate] = items as HTMLElement[];

    const time = update?.querySelector("time");
    expect(time).toHaveAttribute("dateTime", "2026-12-19T08:00:00Z");
    expect(time).toHaveAttribute("title", formatTime("2026-12-19T08:00:00Z"));
    expect(time).toHaveTextContent("2 hours ago");
    expect(time).toHaveTextContent(formatTime("2026-12-19T08:00:00Z"));
    expect(update).toHaveTextContent("editor");
    expect(update).not.toHaveTextContent("(service)");
    expect(update).toHaveTextContent("Updated node");
    expect(within(update as HTMLElement).getByText("ui")).toBeInTheDocument();

    expect(edgeCreate).toHaveTextContent("arch-ci-platform (service)");
    expect(within(edgeCreate as HTMLElement).getByText("Created edge depends_on orders-api → payments-db")).toBeInTheDocument();
    expect(within(edgeCreate as HTMLElement).getByText("yaml")).toBeInTheDocument();
    expect(edgeCreate?.querySelector("time")).toHaveTextContent("yesterday");

    expect(within(edgeDelete as HTMLElement).getByText("Deleted edge calls web-shop → orders-api")).toBeInTheDocument();
    expect(within(edgeDelete as HTMLElement).getByText("api")).toBeInTheDocument();

    expect(within(nodeCreate as HTMLElement).getByText("Created node")).toBeInTheDocument();
    expect(within(nodeCreate as HTMLElement).getByText("import")).toBeInTheDocument();

    for (const item of [edgeCreate, edgeDelete, nodeCreate]) {
      expect(within(item as HTMLElement).queryByRole("table")).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: /payments-db/ })).not.toBeInTheDocument();

    // The time is reachable with Tab.
    await user.click(screen.getByRole("tab", { name: "History" }));
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(time);

    const urls = historyUrls(fetchMock);
    expect(urls).toHaveLength(1);
    const first = urls[0] as URL;
    expect(first.searchParams.get("entity")).toBe("node");
    expect(first.searchParams.get("environment")).toBe("prod");
    expect(first.searchParams.get("id")).toBe("orders-api");
    expect(first.searchParams.get("limit")).toBe("50");
    expect(first.searchParams.has("cursor")).toBe(false);
  });

  it("shows an update's changed fields only, with None for a missing value", async () => {
    stubNode();
    renderAt("/nodes/prod/orders-api?tab=history");

    const [update] = await entries();
    const table = within(update as HTMLElement).getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Field", "Before", "After"]);
    const rows = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell").map((c) => c.textContent));
    expect(rows).toEqual([
      ["description", "Takes customer orders.", "Takes and tracks customer orders."],
      ["attributes.port", "8080", "8443"],
      ["attributes.tls", "None", "true"],
    ]);
    expect(table).not.toHaveTextContent("version");
    expect(table).not.toHaveTextContent("updated_at");
  });

  it("loads more with the next cursor, appends the entries and hides the button", async () => {
    const user = userEvent.setup();
    const fetchMock = stubNode();
    renderAt("/nodes/prod/orders-api?tab=history");

    expect(await entries()).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => expect(within(panel()).getAllByRole("listitem")).toHaveLength(5));
    const last = within(panel()).getAllByRole("listitem")[4] as HTMLElement;
    expect(last).toHaveTextContent("Updated node");
    expect(last).toHaveTextContent("No field changes");
    expect(within(last).getByText("discovery")).toBeInTheDocument();
    expect(within(last).queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();

    const urls = historyUrls(fetchMock);
    expect(urls.map((u) => u.searchParams.get("cursor"))).toEqual([null, "history-2"]);
    expect(urls[1]?.searchParams.get("limit")).toBe("50");
    expect(urls[1]?.searchParams.get("id")).toBe("orders-api");
  });

  it("shows No changes recorded for an empty history", async () => {
    stubNode({ body: emptyPage });
    renderAt("/nodes/prod/orders-api?tab=history");

    expect(await screen.findByText("No changes recorded")).toBeInTheDocument();
    expect(within(panel()).queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("shows loading while the history is pending", async () => {
    stubNode(() => new Promise<Reply>(() => {}));
    renderAt("/nodes/prod/orders-api?tab=history");

    expect(await screen.findByText("Loading history…")).toHaveAttribute("role", "status");
  });

  it("shows an error without the problem's detail, and Try again requests the history again", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubNode((url) => (fail ? serverError : pagedHistory(url)));
    renderAt("/nodes/prod/orders-api?tab=history");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the history");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Internal Server Error/)).not.toBeInTheDocument();
    expect(historyUrls(fetchMock)).toHaveLength(1);

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await entries()).toHaveLength(4);
    expect(historyUrls(fetchMock)).toHaveLength(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the loaded entries when Load more fails, and Try again loads the next page", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubNode((url) =>
      url.searchParams.get("cursor") === "history-2" && fail ? serverError : pagedHistory(url),
    );
    renderAt("/nodes/prod/orders-api?tab=history");

    expect(await entries()).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Load more" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the history");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(within(panel()).getAllByRole("listitem")).toHaveLength(4);

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(panel()).getAllByRole("listitem")).toHaveLength(5));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(historyUrls(fetchMock).map((u) => u.searchParams.get("cursor"))).toEqual([null, "history-2", "history-2"]);
  });

  it.each(["", "?tab=edges"])("requests no history on the tab of %j", async (search) => {
    const fetchMock = stubNode();
    renderAt(`/nodes/prod/orders-api${search}`);

    await screen.findByRole("heading", { name: "Orders API" });
    if (search) await screen.findByRole("table", { name: "Outgoing" });
    expect(historyUrls(fetchMock)).toHaveLength(0);
  });
});
