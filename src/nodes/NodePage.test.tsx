import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { formatTime } from "../changes/format";
import { adminMe, ordersEditorMe, shopEditorMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { teams } from "../test/landscape";
import {
  edgeTypes,
  emptyPage,
  incomingPage,
  lonelyNeighbourhood,
  neighbourhood1,
  neighbourhood2,
  ordersApi,
  outgoingPage1,
  outgoingPage2,
  pathsNeighbourhood,
  pathsOutgoingPage,
  prodGraph,
} from "../test/nodes";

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

/** neighbourhood1 at depth 1, neighbourhood2 at any other depth. */
function neighbourhoodByDepth(url: URL): Reply {
  return { body: (url.searchParams.get("depth") ?? "1") === "1" ? neighbourhood1 : neighbourhood2 };
}

/** Stubs /me, orders-api in prod with node, /edges with edges and its neighbourhood with neighbours. */
function stubNode(
  node: Reply | (() => Reply | Promise<Reply>),
  edges: Reply | ((url: URL) => Reply) = pagedEdges,
  neighbours: Reply | ((url: URL) => Reply | Promise<Reply>) = neighbourhoodByDepth,
) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/nodes/prod/orders-api": node,
    "/api/v1/nodes/prod/orders-api/neighbourhood": neighbours,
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

function neighbourhoodUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/nodes/prod/orders-api/neighbourhood");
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
    expect(await within(panel).findByRole("region", { name: "Calls / depends on" })).toBeInTheDocument();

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
    expect(screen.queryByRole("region", { name: "Calls / depends on" })).not.toBeInTheDocument();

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
    expect(
      await within(screen.getByRole("tabpanel", { name: "Overview" })).findByRole("region", { name: "Calls / depends on" }),
    ).toBeInTheDocument();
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
      "Network path",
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

    expect(await screen.findByRole("region", { name: "Calls / depends on" })).toBeInTheDocument();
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

/** /teams with orders, so its name shows. */
const ordersTeams = {
  items: [...teams.items, { id: "orders", name: "Orders team", created_at: "2026-01-01T00:00:00Z" }],
};

const staleMessage = "Someone else changed this node since you opened it.";

type Sent = { method: string; ifMatch: string | null };

/**
 * Stubs /me with me, /teams with orders, orders-api in prod (GET answers get(), DELETE remove(), each
 * DELETE landing in sent), its edges, its neighbourhood, and the prod landscape.
 */
function stubWrite({
  me = ordersEditorMe,
  get = () => ({ body: ordersApi }),
  remove = () => ({ status: 204, body: null }),
  edges = pagedEdges,
}: {
  me?: unknown | (() => Promise<Reply>);
  get?: () => Reply;
  remove?: () => Reply;
  edges?: (url: URL) => Reply;
} = {}) {
  const sent: Sent[] = [];
  const fetchMock = stubApi({
    "/api/v1/me": typeof me === "function" ? (me as () => Promise<Reply>) : { body: me },
    "/api/v1/teams": { body: ordersTeams },
    "/api/v1/nodes/prod/orders-api": (_url, request) => {
      if (request.method === "GET") return get();
      sent.push({ method: request.method, ifMatch: request.headers.get("If-Match") });
      return remove();
    },
    "/api/v1/nodes/prod/orders-api/neighbourhood": { body: neighbourhood1 },
    "/api/v1/edges": edges,
    "/api/v1/history": { body: emptyPage },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: { node_types: [], edge_types: [] } },
    "/api/v1/graph": { body: { environment: "prod", nodes: [], edges: [] } },
  });
  return { fetchMock, sent };
}

describe("node page Edit and Delete", () => {
  it.each([
    ["an admin", adminMe],
    ["an editor of the owner team", ordersEditorMe],
  ])("shows %s Edit to the edit page and Delete", async (_who, me) => {
    stubWrite({ me });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByRole("link", { name: "Edit" })).toHaveAttribute("href", "/nodes/prod/orders-api/edit");
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.queryByText(/Owned by/)).not.toBeInTheDocument();
  });

  it.each([
    ["a viewer", viewerMe],
    ["an editor of another team", shopEditorMe],
  ])("shows %s Owned by the team's name, without Edit or Delete", async (_who, me) => {
    stubWrite({ me });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByText("Owned by Orders team")).toBeInTheDocument();
    expect(await screen.findByText(me.name)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("shows Owned by while /me is unresolved", async () => {
    stubWrite({ me: () => new Promise<Reply>(() => {}) });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByText("Owned by Orders team")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("confirms Delete in the page with the edge count, focusing Cancel, which closes it and refocuses Delete", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    stubWrite();
    renderAt("/nodes/prod/orders-api");

    const opener = await screen.findByRole("button", { name: "Delete" });
    await user.click(opener);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Orders API? This also removes 3 edges." });
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent)).toEqual(["Delete", "Cancel"]);
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each(["/nodes/prod/orders-api", "/nodes/prod/orders-api/edit"])(
    "anchors the confirmation to the page header on %s, so it can't overflow when the header wraps",
    async (path) => {
      const user = userEvent.setup();
      stubWrite({
        get: () => ({ body: { ...ordersApi, name: "A very long node name that wraps the page header" } }),
      });
      renderAt(path);

      await user.click(await screen.findByRole("button", { name: "Delete" }));
      const dialog = await screen.findByRole("alertdialog", { name: /This also removes 3 edges/ });
      expect(dialog).toHaveClass("absolute", "right-0", "top-full", "w-80", "max-w-full");
      // The nearest positioned ancestor (Tailwind's relative/absolute/fixed) is the header with the heading.
      let anchor = dialog.parentElement;
      while (anchor && !/\b(relative|absolute|fixed|sticky)\b/.test(anchor.className)) anchor = anchor.parentElement;
      expect(anchor).toContainElement(screen.getByRole("heading", { level: 2 }));
    },
  );

  it("shows Counting edges… with Delete disabled while the edges load", async () => {
    const user = userEvent.setup();
    stubWrite({ edges: () => new Promise<Reply>(() => {}) as never });
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Orders API?" });
    expect(within(dialog).getByRole("status")).toHaveTextContent("Counting edges…");
    expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("shows Couldn't count the edges with Try again and no enabled Delete", async () => {
    const user = userEvent.setup();
    let fail = true;
    stubWrite({ edges: (url) => (fail ? serverError : pagedEdges(url)) });
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Orders API?" });
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't count the edges");
    expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Delete Orders API? This also removes 3 edges." }),
    ).toBeInTheDocument();
  });

  it("deletes with If-Match and opens the landscape with Orders API was deleted", async () => {
    const user = userEvent.setup();
    const { sent } = stubWrite();
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: /This also removes 3 edges/ });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Orders API was deleted")).toHaveAttribute("role", "status");
    expect(window.location.pathname + window.location.search).toBe("/?env=prod");
    expect(sent).toEqual([{ method: "DELETE", ifMatch: '"4"' }]);
  });

  it("says 1 edge, and on a 412 closes the confirmation and shows the stale alert, whose Reload refetches the node", async () => {
    const user = userEvent.setup();
    let version = 4;
    const selfLoop = { ...incomingPage.items[0], uid: "uid-self", from: "orders-api", to: "orders-api" };
    const { fetchMock } = stubWrite({
      get: () => ({ body: version === 4 ? ordersApi : { ...ordersApi, name: "Orders service", version: 5 } }),
      remove: () => {
        version = 5;
        return {
          status: 412,
          body: { type: "/problems/stale", title: "Precondition Failed", status: 412, detail: "stale" },
        };
      },
      edges: () => ({ body: { items: [selfLoop], next_cursor: null } }),
    });
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Orders API? This also removes 1 edge." });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(staleMessage);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    const before = nodeUrls(fetchMock).length;
    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    expect(await screen.findByRole("heading", { name: "Orders service" })).toBeInTheDocument();
    expect(nodeUrls(fetchMock).length).toBeGreaterThan(before);
    await waitFor(() => expect(screen.queryByText(staleMessage)).not.toBeInTheDocument());
  });

  it.each([
    [403, "You may only delete your team's nodes", "You may only delete your team's nodes"],
    [403, undefined, "You can't delete this node"],
    [500, "db down", "Couldn't delete the node"],
  ])("shows a %s with detail %s as %s", async (status, detail, message) => {
    const user = userEvent.setup();
    stubWrite({ remove: () => ({ status, body: { title: "Error", status, detail } }) });
    renderAt("/nodes/prod/orders-api");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: /This also removes 3 edges/ });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/db down/)).not.toBeInTheDocument();
  });
});

describe("node page focus graph", () => {
  const columnNames = [
    "Called by / depended on by",
    "Calls / depends on",
    "Runs on",
    "Stores data in",
    "Owned by",
    "Other links",
  ];

  it("shows the named columns around the node, with None in the empty ones", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    const panel = await screen.findByRole("tabpanel", { name: "Overview" });
    await within(panel).findByRole("region", { name: "Calls / depends on" });
    expect(within(panel).getAllByRole("region").map((r) => r.querySelector("h3")?.textContent)).toEqual(columnNames);
    const column = (name: string) => within(panel).getByRole("region", { name });
    expect(column("Runs on")).toHaveTextContent("None");
    for (const name of columnNames.filter((n) => n !== "Runs on")) {
      expect(column(name)).not.toHaveTextContent("None");
    }
    // The node sits between the incoming and the outgoing columns.
    const root = within(panel).getByText("Orders API");
    expect(column("Called by / depended on by").compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root.compareDocumentPosition(column("Calls / depends on")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(column("Other links")).toHaveTextContent("audits (outgoing)");
    const urls = neighbourhoodUrls(fetchMock);
    expect(urls).toHaveLength(1);
    expect(urls[0]?.searchParams.get("depth")).toBe("1");
  });

  it("links each neighbour to its page and leaves out outgoing routes_via", async () => {
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    const panel = await screen.findByRole("tabpanel", { name: "Overview" });
    const column = async (name: string) => within(panel).findByRole("region", { name });
    const links: [string, string, string][] = [
      ["Calls / depends on", "Payments API", "payments-api"],
      ["Stores data in", "Orders DB", "orders-db"],
      ["Called by / depended on by", "Web shop", "web-shop"],
      ["Owned by", "Orders team", "orders-team"],
      ["Other links", "Audit log", "audit-log"],
    ];
    for (const [name, label, id] of links) {
      expect(within(await column(name)).getByRole("link", { name: label })).toHaveAttribute("href", `/nodes/prod/${id}`);
    }
    expect(within(await column("Calls / depends on")).getByRole("listitem")).toHaveTextContent("service · payments");
    expect(within(panel).queryByRole("link", { name: "VPC prod" })).not.toBeInTheDocument();
    expect(panel).not.toHaveTextContent("vpc-prod");
  });

  it("changes Depth in the URL, keeping other params, and shows deeper nodes under their parent", async () => {
    const user = userEvent.setup();
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api?view=keep");

    const depth = await screen.findByRole("combobox", { name: "Depth" });
    expect(depth).toHaveValue("1");
    await screen.findByRole("region", { name: "Calls / depends on" });
    expect(screen.queryByText("2 hops")).not.toBeInTheDocument();

    await user.selectOptions(depth, "2");
    expect(window.location.search).toBe("?view=keep&depth=2");
    expect(screen.getByRole("combobox", { name: "Depth" })).toHaveValue("2");
    const calls = screen.getByRole("region", { name: "Calls / depends on" });
    const paymentsDb = await within(calls).findByRole("link", { name: "Payments DB" });
    expect(paymentsDb).toHaveAttribute("href", "/nodes/prod/payments-db");
    const parent = within(calls).getByRole("link", { name: "Payments API" }).closest("li") as HTMLElement;
    expect(within(parent).getByRole("link", { name: "Payments DB" }).closest("li")).toHaveTextContent("2 hops");
    const calledBy = screen.getByRole("region", { name: "Called by / depended on by" });
    const webShop = within(calledBy).getByRole("link", { name: "Web shop" }).closest("li") as HTMLElement;
    expect(within(webShop).getByRole("link", { name: "Mobile app" }).closest("li")).toHaveTextContent("2 hops");

    expect(neighbourhoodUrls(fetchMock).map((u) => u.searchParams.get("depth"))).toEqual(["1", "2"]);

    await user.click(screen.getByRole("tab", { name: "Edges" }));
    expect(window.location.search).toBe("?view=keep&depth=2&tab=edges");
  });

  it("reads the depth from the URL, and 1 for any other value", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    const { unmount } = renderAt("/nodes/prod/orders-api?depth=3");
    expect(await screen.findByRole("combobox", { name: "Depth" })).toHaveValue("3");
    await screen.findByRole("region", { name: "Calls / depends on" });
    unmount();

    renderAt("/nodes/prod/orders-api?depth=7");
    expect(await screen.findByRole("combobox", { name: "Depth" })).toHaveValue("1");
    await screen.findByRole("region", { name: "Calls / depends on" });
    expect(neighbourhoodUrls(fetchMock).map((u) => u.searchParams.get("depth"))).toEqual(["3", "1"]);
  });

  it("shows loading until the neighbourhood arrives", async () => {
    let reply: (r: Reply) => void = () => {};
    const deferred = new Promise<Reply>((resolve) => {
      reply = resolve;
    });
    stubNode({ body: ordersApi }, pagedEdges, () => deferred);
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByText("Loading the focus graph…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("region", { name: "Calls / depends on" })).not.toBeInTheDocument();

    reply({ body: neighbourhood1 });
    expect(await screen.findByRole("region", { name: "Calls / depends on" })).toBeInTheDocument();
    expect(screen.queryByText("Loading the focus graph…")).not.toBeInTheDocument();
  });

  it("shows an error without the problem's detail, and Try again requests it again", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubNode({ body: ordersApi }, pagedEdges, (url) => (fail ? serverError : neighbourhoodByDepth(url)));
    renderAt("/nodes/prod/orders-api");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the focus graph");
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(neighbourhoodUrls(fetchMock)).toHaveLength(1);

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Calls / depends on" })).toBeInTheDocument();
    expect(neighbourhoodUrls(fetchMock)).toHaveLength(2);
  });

  it("shows This node has no links yet without the Depth control", async () => {
    stubNode({ body: ordersApi }, pagedEdges, { body: lonelyNeighbourhood });
    renderAt("/nodes/prod/orders-api");

    expect(await screen.findByText("This node has no links yet")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Depth" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Calls / depends on" })).not.toBeInTheDocument();
  });

  it("requests no neighbourhood on the History tab", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api?tab=history");

    const history = await screen.findByRole("tabpanel", { name: "History" });
    expect(await within(history).findByText("No changes recorded")).toBeInTheDocument();
    expect(neighbourhoodUrls(fetchMock)).toHaveLength(0);
  });

  it("requests the neighbourhood once on the Edges tab, at the page's depth", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api?tab=edges&depth=2");

    expect(await screen.findByRole("table", { name: "Outgoing" })).toBeInTheDocument();
    await waitFor(() => expect(neighbourhoodUrls(fetchMock)).toHaveLength(1));
    expect(neighbourhoodUrls(fetchMock)[0]?.searchParams.get("depth")).toBe("2");
  });

  it("requests no neighbourhood for a missing node", async () => {
    const fetchMock = stubNode({ body: ordersApi });
    renderAt("/nodes/prod/missing");

    expect(await screen.findByRole("alert")).toHaveTextContent("Node prod/missing not found");
    expect(requestedUrls(fetchMock).filter((u) => u.pathname.endsWith("/neighbourhood"))).toHaveLength(0);
  });
});

/** The links of the list named "Network path to <target>" in container, as [name, href]. */
function pathLinks(container: HTMLElement, target: string): [string, string | null][] {
  const list = within(container).getByRole("list", { name: `Network path to ${target}` });
  return within(list)
    .getAllByRole("link")
    .map((a) => [a.textContent ?? "", a.getAttribute("href")]);
}

const paymentsPath: [string, string][] = [
  ["Orders API", "/nodes/prod/orders-api"],
  ["VPC prod", "/nodes/prod/vpc-prod"],
  ["transit-gw", "/nodes/prod/transit-gw"],
  ["Payments API", "/nodes/prod/payments-api"],
];

/** Outgoing edges matching pathsNeighbourhood, incoming as usual. */
function pathEdges(url: URL): Reply {
  return url.searchParams.get("from") === "orders-api" ? { body: pathsOutgoingPage } : { body: incomingPage };
}

describe("node page network paths", () => {
  it("shows the path of a called node under it in Calls / depends on, in order, each a link to its page", async () => {
    stubNode({ body: ordersApi }, pathEdges, { body: pathsNeighbourhood });
    renderAt("/nodes/prod/orders-api");

    const calls = await screen.findByRole("region", { name: "Calls / depends on" });
    // The entry's own link comes first; the path ends with another link to the same node.
    const entry = within(calls).getAllByRole("link", { name: "Payments API" })[0] as HTMLElement;
    const payments = entry.closest("li") as HTMLElement;
    expect(pathLinks(payments, "Payments API")).toEqual(paymentsPath);
    expect(within(payments).getByRole("list", { name: "Network path to Payments API" })).toHaveTextContent(
      "Orders API → VPC prod → transit-gw → Payments API",
    );
    expect(within(payments).queryByText("No network path modelled")).not.toBeInTheDocument();
  });

  it("shows No network path modelled under a called node without a path", async () => {
    stubNode({ body: ordersApi }, pathEdges, { body: pathsNeighbourhood });
    renderAt("/nodes/prod/orders-api");

    const calls = await screen.findByRole("region", { name: "Calls / depends on" });
    const ledger = within(calls).getByRole("link", { name: "Ledger" }).closest("li") as HTMLElement;
    expect(within(ledger).getByText("No network path modelled")).toBeInTheDocument();
    expect(within(ledger).queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows no path line under a depends_on-only entry or in other columns", async () => {
    stubNode({ body: ordersApi }, pathEdges, { body: pathsNeighbourhood });
    renderAt("/nodes/prod/orders-api");

    const calls = await screen.findByRole("region", { name: "Calls / depends on" });
    const billing = within(calls).getByRole("link", { name: "Billing" }).closest("li") as HTMLElement;
    expect(within(billing).queryByText("No network path modelled")).not.toBeInTheDocument();
    expect(within(billing).queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getAllByText("No network path modelled")).toHaveLength(1);
  });

  it("shows No network path modelled for neighbour1's call, which has no path", async () => {
    stubNode({ body: ordersApi });
    renderAt("/nodes/prod/orders-api");

    const calls = await screen.findByRole("region", { name: "Calls / depends on" });
    expect(calls).toHaveTextContent("No network path modelled");
  });

  it("shows the Network path column on Outgoing only: links, No network path modelled, or empty", async () => {
    stubNode({ body: ordersApi }, pathEdges, { body: pathsNeighbourhood });
    renderAt("/nodes/prod/orders-api?tab=edges");

    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    const headers = within(outgoing)
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual(["Type", "To", "Attributes", "Network path"]);
    const rows = within(outgoing).getAllByRole("row").slice(1) as HTMLElement[];
    const pathCell = (row: HTMLElement) => within(row).getAllByRole("cell")[3] as HTMLElement;
    expect(rows.map((r) => within(r).getAllByRole("cell")[0]?.textContent)).toEqual(["calls", "calls", "depends_on"]);

    expect(await within(pathCell(rows[0] as HTMLElement)).findByText("No network path modelled")).toBeInTheDocument();
    expect(pathLinks(pathCell(rows[1] as HTMLElement), "Payments API")).toEqual(paymentsPath);
    expect(pathCell(rows[1] as HTMLElement)).toHaveTextContent("Orders API → VPC prod → transit-gw → Payments API");
    expect(pathCell(rows[2] as HTMLElement)).toBeEmptyDOMElement();

    const incoming = screen.getByRole("table", { name: "Incoming" });
    expect(within(incoming).queryByRole("columnheader", { name: "Network path" })).not.toBeInTheDocument();
  });

  it("shows Loading… in calls cells until the neighbourhood arrives", async () => {
    let reply: (r: Reply) => void = () => {};
    const deferred = new Promise<Reply>((resolve) => {
      reply = resolve;
    });
    stubNode({ body: ordersApi }, pathEdges, () => deferred);
    renderAt("/nodes/prod/orders-api?tab=edges");

    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    expect(within(outgoing).getAllByText("Loading…")).toHaveLength(2);

    reply({ body: pathsNeighbourhood });
    expect(await within(outgoing).findByText("No network path modelled")).toBeInTheDocument();
    expect(within(outgoing).queryByText("Loading…")).not.toBeInTheDocument();
  });

  it("shows Couldn't load the network path in calls cells when the neighbourhood fails, keeping the edges", async () => {
    stubNode({ body: ordersApi }, pathEdges, serverError);
    renderAt("/nodes/prod/orders-api?tab=edges");

    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    expect(await within(outgoing).findAllByText("Couldn't load the network path")).toHaveLength(2);
    expect(screen.queryByText(/database exploded/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/** Stubs the Edges tab of orders-api in prod for me, with the prod graph (graph: false answers 500). */
function stubEdgesTab(me: unknown | (() => Promise<Reply>), { graph = true }: { graph?: boolean } = {}) {
  return stubApi({
    "/api/v1/me": typeof me === "function" ? (me as () => Promise<Reply>) : { body: me },
    "/api/v1/teams": { body: ordersTeams },
    "/api/v1/nodes/prod/orders-api": { body: ordersApi },
    "/api/v1/nodes/prod/orders-api/neighbourhood": { body: neighbourhood1 },
    "/api/v1/edges": pagedEdges,
    "/api/v1/history": { body: emptyPage },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: edgeTypes },
    "/api/v1/graph": graph ? { body: prodGraph } : serverError,
  });
}

describe("node page Edges tab actions", () => {
  it.each([
    ["an editor of the owner team", ordersEditorMe],
    ["an admin", adminMe],
  ])("shows %s Add edge above Outgoing and Edit and Delete on each outgoing edge only", async (_who, me) => {
    stubEdgesTab(me);
    renderAt("/nodes/prod/orders-api?tab=edges");

    const add = await screen.findByRole("button", { name: "Add edge" });
    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    expect(add.compareDocumentPosition(outgoing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(outgoing).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Type",
      "To",
      "Attributes",
      "Network path",
      "Actions",
    ]);
    const rows = within(outgoing).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(
      await within(rows[0] as HTMLElement).findByRole("button", { name: "Edit Stores data in edge to Orders DB" }),
    ).toHaveTextContent("Edit");
    expect(
      within(rows[0] as HTMLElement).getByRole("button", { name: "Delete Stores data in edge to Orders DB" }),
    ).toHaveTextContent("Delete");
    expect(within(rows[1] as HTMLElement).getByRole("button", { name: "Edit Runs on edge to EKS prod" })).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByRole("button", { name: "Delete Runs on edge to EKS prod" })).toBeInTheDocument();

    const incoming = screen.getByRole("table", { name: "Incoming" });
    expect(within(incoming).queryByRole("button")).not.toBeInTheDocument();
    expect(within(incoming).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Type",
      "From",
      "Attributes",
    ]);
    const inRow = within(incoming).getAllByRole("row")[1] as HTMLElement;
    expect(await within(inRow).findByText("Managed by Shop team")).toBeInTheDocument();
    expect(inRow).toHaveTextContent("calls");
    expect(within(inRow).getByRole("link", { name: "web-shop" })).toBeInTheDocument();
    expect(inRow).toHaveTextContent("https");
  });

  it.each([
    ["a viewer", viewerMe],
    ["an editor of another team", shopEditorMe],
  ])("shows %s no Add edge, Edit or Delete", async (_who, me) => {
    stubEdgesTab(me);
    renderAt("/nodes/prod/orders-api?tab=edges");

    const outgoing = await screen.findByRole("table", { name: "Outgoing" });
    expect(await screen.findByText(me.name)).toBeInTheDocument();
    expect(await screen.findByText("Managed by Shop team")).toBeInTheDocument();
    const panel = screen.getByRole("tabpanel", { name: "Edges" });
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    expect(within(outgoing).getAllByRole("columnheader")).toHaveLength(4);
  });

  it("shows no Add edge, Edit or Delete while /me is pending", async () => {
    stubEdgesTab(() => new Promise<Reply>(() => {}));
    renderAt("/nodes/prod/orders-api?tab=edges");

    await screen.findByRole("table", { name: "Outgoing" });
    expect(await screen.findByText("Managed by Shop team")).toBeInTheDocument();
    expect(within(screen.getByRole("tabpanel", { name: "Edges" })).queryByRole("button")).not.toBeInTheDocument();
  });

  it("names targets by id and says Managed by the owner of the source while the graph is unknown", async () => {
    stubEdgesTab(ordersEditorMe, { graph: false });
    renderAt("/nodes/prod/orders-api?tab=edges");

    expect(await screen.findByText("Managed by the owner of web-shop")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Edit Runs on edge to eks-prod" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Stores data in edge to orders-db" })).toBeInTheDocument();
  });
});
