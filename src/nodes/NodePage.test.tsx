import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { formatTime } from "../changes/format";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { emptyPage, incomingPage, ordersApi, outgoingPage1, outgoingPage2 } from "../test/nodes";

const placeholder = "The focus graph is coming with the next release";

const notFound: Reply = {
  status: 404,
  body: { type: "/problems/not-found", title: "Not Found", status: 404, detail: "node not found" },
};
const serverError: Reply = {
  status: 500,
  body: { type: "about:blank", title: "Internal Server Error", status: 500, detail: "database exploded" },
};

/** Outgoing edges in two pages, incoming in one. */
function pagedEdges(url: URL): Reply {
  if (url.searchParams.get("from") === "orders-api") {
    return { body: url.searchParams.get("cursor") === "cursor-2" ? outgoingPage2 : outgoingPage1 };
  }
  return { body: incomingPage };
}

/** Stubs /me, orders-api in prod with node, and /edges with edges. */
function stubNode(node: Reply | (() => Reply | Promise<Reply>), edges: Reply | ((url: URL) => Reply) = pagedEdges) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/nodes/prod/orders-api": node,
    "/api/v1/nodes/prod/missing": notFound,
    "/api/v1/edges": edges,
    "/api/v1/history": { body: emptyPage },
  });
}

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function edgeUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/edges");
}

function nodeUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/nodes/prod/orders-api");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("node page", () => {
  it("shows the node's details, attributes and last change", async () => {
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
    const details = screen.getAllByRole("definition");
    const valueOf = (term: string) => {
      const dt = screen.getAllByRole("term").find((t) => t.textContent === term);
      return dt?.nextElementSibling;
    };
    expect(details.length).toBeGreaterThan(0);
    expect(valueOf("Id")).toHaveTextContent("orders-api");
    expect(valueOf("Environment")).toHaveTextContent("prod");
    expect(valueOf("Kind")).toHaveTextContent("application");
    expect(valueOf("Type")).toHaveTextContent("service");
    expect(valueOf("Owner team")).toHaveTextContent("orders");
    const tags = within(valueOf("Tags") as HTMLElement).getAllByRole("listitem");
    expect(tags.map((t) => t.textContent)).toEqual(["payments", "tier-1"]);
    expect(valueOf("Description")).toHaveTextContent("Takes and tracks customer orders.");
    expect(valueOf("Source")).toHaveTextContent("yaml");

    const attributes = screen.getByRole("region", { name: "Attributes" });
    const terms = within(attributes).getAllByRole("term");
    expect(terms.map((t) => t.textContent)).toEqual(["criticality", "lifecycle", "port", "runtime"]);
    expect(terms[3]?.nextElementSibling).toHaveTextContent("go");

    const time = valueOf("Last change")?.querySelector("time");
    expect(time).toHaveAttribute("dateTime", "2026-12-16T10:00:00Z");
    expect(time).toHaveTextContent("3 days ago");
    expect(time).toHaveTextContent(formatTime("2026-12-16T10:00:00Z"));
  });

  it("shows None for no tags and an empty description, and No attributes", async () => {
    stubNode({ body: { ...ordersApi, tags: [], description: "", attributes: {} } });
    renderAt("/nodes/prod/orders-api");

    await screen.findByRole("heading", { name: "Orders API" });
    const valueOf = (term: string) => screen.getAllByRole("term").find((t) => t.textContent === term)?.nextElementSibling;
    expect(valueOf("Tags")).toHaveTextContent("None");
    expect(valueOf("Description")).toHaveTextContent("None");
    expect(screen.getByRole("region", { name: "Attributes" })).toHaveTextContent("No attributes");
  });

  it("shows criticality as a badge, a retired lifecycle with Retired, and non-string values as JSON", async () => {
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    const attributes = await screen.findByRole("region", { name: "Attributes" });
    const valueOf = (term: string) =>
      within(attributes)
        .getAllByRole("term")
        .find((t) => t.textContent === term)?.nextElementSibling as HTMLElement;
    expect(valueOf("criticality")).toHaveTextContent("Criticality: High");
    expect(within(valueOf("criticality")).getByText("High")).toBeInTheDocument();
    expect(valueOf("lifecycle")).toHaveTextContent("retired");
    expect(within(valueOf("lifecycle")).getByText("Retired")).toBeInTheDocument();
    expect(valueOf("port").textContent).toBe("443");
  });

  it("links Impact to the node's impact and has no Edit action", async () => {
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByRole("link", { name: "Impact" })).toHaveAttribute("href", "/impact/prod/orders-api");
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("switches tabs by click and keyboard, keeping the active tab in ?tab=", async () => {
    const user = userEvent.setup();
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api?view=keep");

    const tablist = await screen.findByRole("tablist", { name: "Node sections" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Overview", "Edges", "History"]);
    const overview = screen.getByRole("tab", { name: "Overview" });
    expect(overview).toHaveAttribute("aria-selected", "true");
    expect(overview).toHaveAttribute("tabIndex", "0");
    expect(screen.getByRole("tab", { name: "Edges" })).toHaveAttribute("tabIndex", "-1");
    const panel = screen.getByRole("tabpanel", { name: "Overview" });
    expect(overview).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveTextContent(placeholder);

    await user.click(screen.getByRole("tab", { name: "Edges" }));
    expect(window.location.search).toBe("?view=keep&tab=edges");
    expect(screen.getByRole("tab", { name: "Edges" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Edges" })).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(window.location.search).toBe("?view=keep&tab=history");
    const history = screen.getByRole("tab", { name: "History" });
    expect(history).toHaveFocus();
    expect(history).toHaveAttribute("aria-selected", "true");
    expect(await within(screen.getByRole("tabpanel", { name: "History" })).findByText("No changes recorded")).toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "History" })).not.toHaveTextContent(placeholder);

    await user.keyboard("{ArrowRight}");
    expect(window.location.search).toBe("?view=keep");
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(window.location.search).toBe("?view=keep&tab=history");

    await user.keyboard("{Home}");
    expect(window.location.search).toBe("?view=keep");
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{End}");
    expect(window.location.search).toBe("?view=keep&tab=history");
  });

  it("selects Overview with Home and removes tab", async () => {
    const user = userEvent.setup();
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("tab", { name: "Edges" }));
    expect(window.location.search).toBe("?tab=edges");
    await user.keyboard("{ArrowRight}");
    expect(window.location.search).toBe("?tab=history");
    expect(await within(screen.getByRole("tabpanel", { name: "History" })).findByText("No changes recorded")).toBeInTheDocument();
    await user.keyboard("{Home}");
    expect(window.location.search).toBe("");
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the tab from the URL, and Overview for an unknown tab", async () => {
    stubNode({ body: ordersApi });
    const { unmount } = renderAt("/nodes/prod/orders-api?tab=edges");
    expect(await screen.findByRole("tab", { name: "Edges" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Edges" })).toBeInTheDocument();
    unmount();

    renderAt("/nodes/prod/orders-api?tab=bogus");
    expect(await screen.findByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Overview" })).toHaveTextContent(placeholder);
  });

  it("lists every outgoing edge across pages and every incoming edge", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api?tab=edges");

    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    const outRows = within(outgoing).getAllByRole("row").slice(1);
    expect(outRows).toHaveLength(2);
    expect(within(outgoing).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Type",
      "To",
      "Attributes",
    ]);
    expect(outRows[0]).toHaveTextContent("stores_data_in");
    expect(within(outRows[0] as HTMLElement).getByRole("link", { name: "orders-db" })).toHaveAttribute(
      "href",
      "/nodes/prod/orders-db",
    );
    expect(within(outRows[0] as HTMLElement).getAllByRole("term").map((t) => t.textContent)).toEqual([
      "port",
      "protocol",
    ]);
    expect(outRows[0]).toHaveTextContent("postgres");
    expect(outRows[0]).toHaveTextContent("5432");
    expect(outRows[1]).toHaveTextContent("runs_on");
    expect(within(outRows[1] as HTMLElement).getByRole("link", { name: "eks-prod" })).toHaveAttribute(
      "href",
      "/nodes/prod/eks-prod",
    );
    expect(outRows[1]).toHaveTextContent("None");

    const incoming = screen.getByRole("table", { name: "Incoming" });
    expect(within(incoming).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Type",
      "From",
      "Attributes",
    ]);
    const inRows = within(incoming).getAllByRole("row").slice(1);
    expect(inRows).toHaveLength(1);
    expect(inRows[0]).toHaveTextContent("calls");
    expect(inRows[0]).toHaveTextContent("https");
    expect(within(inRows[0] as HTMLElement).getByRole("link", { name: "web-shop" })).toHaveAttribute(
      "href",
      "/nodes/prod/web-shop",
    );

    const urls = edgeUrls(fetchMock);
    expect(urls).toHaveLength(3);
    for (const u of urls) {
      expect(u.searchParams.get("environment")).toBe("prod");
      expect(u.searchParams.get("limit")).toBe("500");
    }
    const out = urls.filter((u) => u.searchParams.get("from") === "orders-api");
    expect(out.map((u) => u.searchParams.get("cursor"))).toEqual([null, "cursor-2"]);
    const into = urls.filter((u) => u.searchParams.get("to") === "orders-api");
    expect(into).toHaveLength(1);
    expect(into[0]?.searchParams.has("from")).toBe(false);
  });

  it("shows No outgoing edges and No incoming edges without tables", async () => {
    stubNode({ body: ordersApi }, { body: emptyPage });
    renderAt("/nodes/prod/orders-api?tab=edges");

    expect(await screen.findByText("No outgoing edges")).toBeInTheDocument();
    expect(screen.getByText("No incoming edges")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("requests no edges on the Overview tab", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByRole("tabpanel", { name: "Overview" })).toHaveTextContent(placeholder);
    expect(edgeUrls(fetchMock)).toHaveLength(0);
  });

  it("shows a not-found alert for a missing node and requests no edges", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/missing?tab=edges");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Node prod/missing not found");
    expect(within(alert).getByRole("link", { name: "Go to the landscape" })).toHaveAttribute("href", "/");
    expect(edgeUrls(fetchMock)).toHaveLength(0);
    expect(screen.queryByText("Couldn't load the edges")).not.toBeInTheDocument();
  });

  it("shows loading while the node is pending", async () => {
    stubNode(() => new Promise<Reply>(() => {}));
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByText("Loading orders-api…")).toHaveAttribute("role", "status");
  });

  it("shows an error without the problem's detail, and Try again loads the node", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubNode(() => (fail ? serverError : { body: ordersApi }));
    renderAt("/nodes/prod/orders-api");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load node orders-api");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(nodeUrls(fetchMock)).toHaveLength(1);

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
    expect(nodeUrls(fetchMock)).toHaveLength(2);
  });

  it("shows an edge error with Try again, which requests the edges again", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubNode({ body: ordersApi }, (url) => (fail ? serverError : pagedEdges(url)));
    renderAt("/nodes/prod/orders-api?tab=edges");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the edges");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    const before = edgeUrls(fetchMock).length;

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Outgoing" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("table", { name: "Incoming" })).toBeInTheDocument());
    expect(edgeUrls(fetchMock).length).toBeGreaterThan(before);
  });
});
