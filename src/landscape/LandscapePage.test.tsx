import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { devGraph, landscapeTypes, teams } from "../test/landscape";
import { ordersApi } from "../test/nodes";

// ELK runs in a web worker, which jsdom lacks: the canvas keeps the grid from toLandscapeFlow.
vi.mock("../graph/layout", () => ({ layoutGraph: vi.fn(async (nodes: unknown[]) => nodes) }));

beforeEach(() => {
  // React Flow measures its pane and nodes, and draws an edge only between measured nodes: a
  // node measures 200 × 80, every other element (the pane) 1600 × 800, and an observed one reports
  // at once.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) {
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  // React Flow reads the viewport's scale from its CSS transform.
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      readonly m22: number;
      constructor(transform: string) {
        this.m22 = Number(/scale\(([\d.]+)\)/.exec(transform)?.[1] ?? 1);
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("react-flow__node") ? 200 : 1600;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("react-flow__node") ? 80 : 800;
  });
  // An edge label measures its text; jsdom has no SVG layout.
  Object.defineProperty(SVGElement.prototype, "getBBox", {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 40, height: 12 }),
  });
});

afterEach(() => {
  delete (SVGElement.prototype as { getBBox?: unknown }).getBBox;
});

/** Stubs /me, /environments, /types, /teams, and /graph with graph(url). */
function stubLandscape(graph: (url: URL) => Reply | Promise<Reply>) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: landscapeTypes },
    "/api/v1/teams": { body: teams },
    "/api/v1/graph": graph,
  });
}

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function graphUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/graph");
}

describe("landscape page", () => {
  it("shows every node with its name, type and owner, and the calls edge's protocol and port", async () => {
    stubLandscape((url) => ({ body: { ...devGraph, environment: url.searchParams.get("environment") } }));
    renderAt("/landscape?env=prod");

    expect(await screen.findByRole("heading", { name: "Landscape" })).toBeInTheDocument();
    const graph = await screen.findByRole("region", { name: "Landscape graph" });

    const ordersApi = await within(graph).findByLabelText("Orders API, application Service, owner orders");
    expect(ordersApi.firstElementChild).toHaveClass("w-44");
    expect(ordersApi).toHaveTextContent("Orders API");
    expect(ordersApi).toHaveTextContent("Service");
    expect(ordersApi).toHaveTextContent("orders");

    const webShop = await within(graph).findByLabelText("Web shop, application Service, owner Shop team");
    expect(webShop).toHaveTextContent("Shop team");
    expect(within(graph).getByLabelText("EKS dev, infrastructure Kubernetes cluster, owner Platform team")).toHaveTextContent(
      "Kubernetes cluster",
    );
    expect(within(graph).getByLabelText("Orders DB, infrastructure database, owner orders")).toHaveTextContent("database");
    expect(within(graph).getByText("https:443")).toBeInTheDocument();
  });

  it("shows only icons, with no edge labels, beyond 500 nodes when zoomed out", async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({
      id: `n${i}`,
      kind: "application" as const,
      type: "service",
      name: `Node ${i}`,
      owner: "shop",
      tags: [],
    }));
    stubLandscape(() => ({ body: { ...devGraph, nodes: [...devGraph.nodes, ...many] } }));
    renderAt("/");

    const graph = await screen.findByRole("region", { name: "Landscape graph" });
    // Fitting 505 nodes zooms out below LABEL_ZOOM.
    const webShop = await within(graph).findByLabelText("Web shop, application Service, owner Shop team");
    await waitFor(() => expect(webShop).not.toHaveTextContent("Web shop"));
    expect(webShop.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // A compact card with the icon centred, not the labelled card's fixed width.
    expect(webShop.firstElementChild).not.toHaveClass("w-44");
    expect(webShop.firstElementChild).toHaveClass("justify-center");
    expect(within(graph).queryByText("https:443")).not.toBeInTheDocument();
  });

  it("shows the first environment and requests its graph when env is missing", async () => {
    const fetchMock = stubLandscape(() => ({ body: devGraph }));
    renderAt("/");

    await screen.findByRole("region", { name: "Landscape graph" });
    expect(screen.getByRole("combobox", { name: "Environment" })).toHaveValue("dev");
    expect(graphUrls(fetchMock).map((u) => u.searchParams.get("environment"))).toEqual(["dev"]);
    expect(window.location.search).toBe("");
  });

  it("lists the environments in the API's order, by name", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/");

    const select = await screen.findByRole("combobox", { name: "Environment" });
    await waitFor(() =>
      expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["dev", "uat", "prod"]),
    );
  });

  it("sets ?env= and requests the chosen environment's graph", async () => {
    const fetchMock = stubLandscape(() => ({ body: devGraph }));
    renderAt("/");

    await screen.findByRole("region", { name: "Landscape graph" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");

    await waitFor(() => expect(window.location.search).toBe("?env=prod"));
    expect(window.location.pathname).toBe("/");
    await waitFor(() =>
      expect(graphUrls(fetchMock).map((u) => u.searchParams.get("environment"))).toEqual(["dev", "prod"]),
    );
    expect(screen.getByRole("combobox", { name: "Environment" })).toHaveValue("prod");
  });

  it("says an unknown environment doesn't exist, without requesting its graph", async () => {
    const fetchMock = stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=nope");

    expect(await screen.findByRole("alert")).toHaveTextContent("Environment nope doesn't exist");
    const select = screen.getByRole("combobox", { name: "Environment" });
    expect(select).toBeEnabled();
    expect(select).toHaveValue("nope");
    expect(graphUrls(fetchMock)).toHaveLength(0);

    await userEvent.selectOptions(select, "uat");
    await screen.findByRole("region", { name: "Landscape graph" });
    expect(graphUrls(fetchMock).map((u) => u.searchParams.get("environment"))).toEqual(["uat"]);
  });

  it("says the environment doesn't exist on a 422 from the graph", async () => {
    stubLandscape(() => ({
      status: 422,
      body: { title: "Unprocessable Entity", status: 422, errors: [{ location: "query.environment" }] },
    }));
    renderAt("/landscape?env=prod");

    expect(await screen.findByRole("alert")).toHaveTextContent("Environment prod doesn't exist");
  });

  it("shows Loading the landscape… while the graph loads", async () => {
    stubLandscape(() => new Promise<Reply>(() => {}));
    renderAt("/");

    expect(await screen.findByText("Loading the landscape…")).toHaveAttribute("role", "status");
  });

  it("says nothing is modelled in an empty environment", async () => {
    stubLandscape(() => ({ body: { environment: "dev", nodes: [], edges: [] } }));
    renderAt("/");

    expect(await screen.findByText("Nothing modelled in dev yet")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Landscape graph" })).not.toBeInTheDocument();
  });

  it("says no environments are configured when there are none", async () => {
    stubApi({ "/api/v1/me": { body: editorMe }, "/api/v1/environments": { body: { items: [] } } });
    renderAt("/");

    expect(await screen.findByText("No environments are configured")).toBeInTheDocument();
  });

  it("shows Couldn't load the landscape on a 500, and Try again requests the graph again", async () => {
    let fail = true;
    const fetchMock = stubLandscape(() =>
      fail ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: devGraph },
    );
    renderAt("/");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the landscape");
    expect(graphUrls(fetchMock)).toHaveLength(1);

    fail = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(graphUrls(fetchMock)).toHaveLength(2));
    expect(await screen.findByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
  });

  it("shows Couldn't load the landscape when the environments fail, and Try again requests them again", async () => {
    let fail = true;
    const fetchMock = stubApi({
      "/api/v1/me": { body: editorMe },
      "/api/v1/environments": () => (fail ? { status: 500, body: { status: 500 } } : { body: environments }),
      "/api/v1/graph": { body: devGraph },
    });
    renderAt("/");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the landscape");
    fail = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
    expect(requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/environments")).toHaveLength(2);
  });

  it("shows ids for types and owners when /types and /teams fail", async () => {
    stubApi({
      "/api/v1/me": { body: editorMe },
      "/api/v1/environments": { body: environments },
      "/api/v1/graph": { body: devGraph },
    });
    renderAt("/");

    const graph = await screen.findByRole("region", { name: "Landscape graph" });
    expect(await within(graph).findByLabelText("Web shop, application service, owner shop")).toBeInTheDocument();
  });
});

/**
 * The canvas node announced as name, once laid out: the layout remounts the canvas, so a node found
 * on the grid before it is gone. Tests click it with fireEvent: d3-zoom reads the view of
 * user-event's mousedown, which jsdom leaves null.
 */
async function canvasNode(name: string) {
  const graph = await screen.findByRole("region", { name: "Landscape graph" });
  const label = new RegExp(`^${name}, `);
  await within(graph).findByLabelText(label);
  await act(async () => {});
  return within(graph).getByLabelText(label);
}

describe("landscape node details", () => {
  it("opens a dialog with the node's details and Focus and Impact links when a node is clicked", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Web shop"));

    const dialog = await screen.findByRole("dialog", { name: "Web shop" });
    const details = Object.fromEntries(
      within(dialog)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(details).toEqual({
      Id: "web-shop",
      Kind: "application",
      Type: "Service",
      Owner: "Shop team",
      Tags: "None",
    });
    expect(within(dialog).getByRole("link", { name: "Focus Web shop" })).toHaveAttribute("href", "/nodes/dev/web-shop");
    expect(within(dialog).getByRole("link", { name: "Impact Web shop" })).toHaveAttribute(
      "href",
      "/impact/dev/web-shop",
    );
    expect(within(dialog).getByRole("button", { name: "Close details" })).toHaveFocus();
    expect(screen.getByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
  });

  it("replaces the dialog's content when another node is clicked", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Web shop"));
    await screen.findByRole("dialog", { name: "Web shop" });
    fireEvent.click(await canvasNode("Orders API"));

    const dialog = await screen.findByRole("dialog", { name: "Orders API" });
    expect(within(dialog).getByText("orders")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("closes on Escape and on Close details, and gives focus back to the node", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    const webShop = await canvasNode("Web shop");
    fireEvent.click(webShop);
    await screen.findByRole("dialog", { name: "Web shop" });
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await canvasNode("Web shop")).toHaveFocus();

    fireEvent.click(await canvasNode("Web shop"));
    await userEvent.click(await screen.findByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await canvasNode("Web shop")).toHaveFocus();
  });

  it("focuses the canvas on close when the node that opened the dialog is gone", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    const webShop = await canvasNode("Web shop");
    fireEvent.click(webShop);
    await screen.findByRole("dialog", { name: "Web shop" });
    // As if React Flow culled the node after a pan.
    webShop.remove();
    await userEvent.click(screen.getByRole("button", { name: "Close details" }));

    expect(screen.getByRole("region", { name: "Landscape graph" })).toHaveFocus();
  });

  it("closes the dialog when the environment changes", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Web shop"));
    await screen.findByRole("dialog", { name: "Web shop" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");

    await canvasNode("Web shop");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the dialog when the node is no longer in the graph", async () => {
    let graph = devGraph;
    stubLandscape(() => ({ body: graph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Web shop"));
    await screen.findByRole("dialog", { name: "Web shop" });
    graph = { ...devGraph, nodes: devGraph.nodes.filter((n) => n.id !== "web-shop"), edges: [] };
    // The graph refetches when the window regains focus.
    act(() => focusManager.setFocused(true));
    focusManager.setFocused(undefined);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("goes to the focus path when a node is double-clicked", async () => {
    stubApi({
      "/api/v1/me": { body: editorMe },
      "/api/v1/environments": { body: environments },
      "/api/v1/types": { body: landscapeTypes },
      "/api/v1/teams": { body: teams },
      "/api/v1/graph": { body: devGraph },
      "/api/v1/nodes/dev/orders-api": { body: { ...ordersApi, environment: "dev" } },
    });
    renderAt("/landscape?env=dev");

    fireEvent.doubleClick(await canvasNode("Orders API"));

    await waitFor(() => expect(window.location.pathname).toBe("/nodes/dev/orders-api"));
    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
  });

  it("reaches a canvas node with Tab and opens its dialog with Enter", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await canvasNode("Web shop");

    for (let i = 0; i < 30 && !document.activeElement?.classList.contains("react-flow__node"); i++) {
      await userEvent.tab();
    }
    const focused = document.activeElement as HTMLElement;
    expect(focused).toHaveClass("react-flow__node");
    const name = focused.getAttribute("aria-label")?.split(",")[0] ?? "";

    await userEvent.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });
});

describe("landscape list view", () => {
  it("switches to two tables with List, keeping env, and back to the canvas with Graph", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });

    const view = screen.getByRole("group", { name: "View" });
    expect(within(view).getByRole("button", { name: "Graph" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(view).getByRole("button", { name: "List" }));

    const search = new URLSearchParams(window.location.search);
    expect(search.get("env")).toBe("dev");
    expect(search.get("view")).toBe("list");
    expect(within(view).getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    expect(within(view).getByRole("button", { name: "Graph" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("region", { name: "Landscape graph" })).not.toBeInTheDocument();

    const nodes = screen.getByRole("table", { name: "Nodes" });
    expect(
      within(nodes)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Name", "Id", "Kind", "Type", "Owner", "Tags"]);
    const nodeRows = within(nodes).getAllByRole("row").slice(1);
    expect(nodeRows).toHaveLength(4);
    const ordersApi = nodeRows[1]!;
    expect(within(ordersApi).getByRole("button", { name: "Orders API" })).toBeInTheDocument();
    expect(within(ordersApi).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "Orders API",
      "orders-api",
      "application",
      "Service",
      "orders",
      "",
    ]);

    const edges = screen.getByRole("table", { name: "Edges" });
    const edgeRows = within(edges).getAllByRole("row").slice(1);
    expect(edgeRows).toHaveLength(3);
    expect(within(edgeRows[0]!).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "calls",
      "Web shop",
      "Orders API",
      "https:443",
    ]);
    expect(within(edgeRows[1]!).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "runs_on",
      "Orders API",
      "EKS dev",
      "",
    ]);

    await userEvent.click(within(view).getByRole("button", { name: "Graph" }));
    expect(window.location.search).toBe("?env=dev");
    expect(await screen.findByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Nodes" })).not.toBeInTheDocument();
  });

  it("shows an edge end's id when the node is not in the graph", async () => {
    stubLandscape(() => ({
      body: {
        ...devGraph,
        edges: [{ uid: "uid-x", type: "depends_on", from: "web-shop", to: "elsewhere", attributes: {} }],
      },
    }));
    renderAt("/landscape?env=dev&view=list");

    const edges = await screen.findByRole("table", { name: "Edges" });
    const row = within(edges).getAllByRole("row")[1]!;
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "depends_on",
      "Web shop",
      "elsewhere",
      "",
    ]);
  });

  it("opens the dialog from a name in the list, and Escape gives focus back to it", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");

    const nodes = await screen.findByRole("table", { name: "Nodes" });
    const ordersDb = within(nodes).getByRole("button", { name: "Orders DB" });
    await userEvent.click(ordersDb);

    const dialog = await screen.findByRole("dialog", { name: "Orders DB" });
    expect(within(dialog).getByRole("link", { name: "Focus Orders DB" })).toHaveAttribute(
      "href",
      "/nodes/dev/orders-db",
    );
    expect(within(dialog).getByRole("link", { name: "Impact Orders DB" })).toHaveAttribute(
      "href",
      "/impact/dev/orders-db",
    );
    expect(within(dialog).getByRole("button", { name: "Close details" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ordersDb).toHaveFocus();
  });

  it("closes the dialog when the view changes", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");

    await userEvent.click(await screen.findByRole("button", { name: "Orders DB" }));
    await screen.findByRole("dialog", { name: "Orders DB" });
    await userEvent.click(screen.getByRole("button", { name: "Graph" }));

    await screen.findByRole("region", { name: "Landscape graph" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps view=list when the environment changes", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");

    await screen.findByRole("table", { name: "Nodes" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");

    await waitFor(() => expect(new URLSearchParams(window.location.search).get("env")).toBe("prod"));
    expect(new URLSearchParams(window.location.search).get("view")).toBe("list");
    expect(await screen.findByRole("table", { name: "Nodes" })).toBeInTheDocument();
  });

  it("treats any other view value as Graph", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=table");

    expect(await screen.findByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Graph" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the same loading, empty and error states as the graph view", async () => {
    stubLandscape(() => new Promise<Reply>(() => {}));
    const loading = renderAt("/landscape?env=dev&view=list");
    expect(await screen.findByText("Loading the landscape…")).toHaveAttribute("role", "status");
    loading.unmount();

    stubLandscape(() => ({ body: { environment: "dev", nodes: [], edges: [] } }));
    const empty = renderAt("/landscape?env=dev&view=list");
    expect(await screen.findByText("Nothing modelled in dev yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    empty.unmount();

    let fail = true;
    stubLandscape(() =>
      fail ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: devGraph },
    );
    renderAt("/landscape?env=dev&view=list");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the landscape");
    fail = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Nodes" })).toBeInTheDocument();
  });
});
