import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { adminMe, ordersEditorMe, shopEditorMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { devGraph, landscapeTypes, layeredGraph, teams } from "../test/landscape";
import { ordersApi } from "../test/nodes";
import { toPng } from "./export/png";

// ELK runs in a web worker, which jsdom lacks: the canvas keeps the grid from toLandscapeFlow.
vi.mock("../graph/layout", () => ({ layoutGraph: vi.fn(async (nodes: unknown[]) => nodes) }));
// jsdom can't draw an image on a canvas: the PNG export's rasteriser is replaced per test.
vi.mock("./export/png", async (importOriginal) => ({ ...(await importOriginal()), toPng: vi.fn() }));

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

/** Stubs /me (editorMe by default), /environments, /types, /teams, and /graph with graph(url). */
function stubLandscape(graph: (url: URL) => Reply | Promise<Reply>, me: unknown = editorMe) {
  return stubApi({
    "/api/v1/me": { body: me },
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

describe("landscape Add node", () => {
  const empty = () => ({ body: { environment: "dev", nodes: [], edges: [] } });

  it.each([
    ["an editor", editorMe],
    ["an admin", adminMe],
  ])("shows %s Add node and the empty state's Add a node, both to /nodes/new?env=", async (_who, me) => {
    stubLandscape(empty, me);
    renderAt("/landscape?env=dev");

    expect(await screen.findByText("Nothing modelled in dev yet")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Add node" })).toHaveAttribute("href", "/nodes/new?env=dev");
    expect(screen.getByRole("link", { name: "Add a node" })).toHaveAttribute("href", "/nodes/new?env=dev");
    expect(screen.queryByRole("link", { name: "Import YAML" })).not.toBeInTheDocument();
  });

  it("shows Add node with the graph too, for the selected environment", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=uat&view=list");

    expect(await screen.findByRole("table", { name: "Nodes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add node" })).toHaveAttribute("href", "/nodes/new?env=uat");
  });

  it("shows a viewer neither link", async () => {
    stubLandscape(empty, viewerMe);
    renderAt("/landscape?env=dev");

    expect(await screen.findByText("Nothing modelled in dev yet")).toBeInTheDocument();
    expect(await screen.findByText("Viewer")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add node" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a node" })).not.toBeInTheDocument();
  });

  it("shows neither link when /me fails", async () => {
    stubApi({
      "/api/v1/me": { status: 500, body: { title: "Internal Server Error", status: 500 } },
      "/api/v1/environments": { body: environments },
      "/api/v1/graph": empty,
    });
    renderAt("/landscape?env=dev");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add node" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a node" })).not.toBeInTheDocument();
  });
});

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

const searchBox = () => screen.getByRole("combobox", { name: "Search nodes" });
const results = () => screen.getByRole("listbox", { name: "Search results" });
const optionNames = () =>
  within(results())
    .getAllByRole("option")
    .map((o) => o.textContent);
const query = () => new URLSearchParams(window.location.search);

describe("landscape search", () => {
  it("lists the nodes whose name or id contains the query, case-insensitively", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });

    await userEvent.type(searchBox(), "orders");
    expect(searchBox()).toHaveAttribute("aria-expanded", "true");
    expect(optionNames()).toEqual(["Orders APIorders-api", "Orders DBorders-db"]);

    await userEvent.clear(searchBox());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(searchBox()).toHaveAttribute("aria-expanded", "false");
    await userEvent.type(searchBox(), "WEB-SHOP");
    expect(optionNames()).toEqual(["Web shopweb-shop"]);

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(searchBox()).toHaveValue("WEB-SHOP");
    // Escape with the list closed keeps the text too.
    await userEvent.keyboard("{Escape}");
    expect(searchBox()).toHaveValue("WEB-SHOP");
    expect(query().get("q")).toBe("WEB-SHOP");
  });

  it("focuses the search box on / from the page, but not from a field", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });

    expect(document.body).toHaveFocus();
    await userEvent.keyboard("/");
    expect(searchBox()).toHaveFocus();
    expect(searchBox()).toHaveValue("");

    const select = screen.getByRole("combobox", { name: "Environment" });
    select.focus();
    await userEvent.keyboard("/");
    expect(select).toHaveFocus();

    searchBox().focus();
    await userEvent.keyboard("/");
    expect(searchBox()).toHaveFocus();
    expect(searchBox()).toHaveValue("/");

    // Not with a modifier held.
    act(() => (document.activeElement as HTMLElement).blur());
    await userEvent.keyboard("{Control>}/{/Control}");
    expect(searchBox()).not.toHaveFocus();
  });

  it.each([
    ["a click", () => userEvent.click(screen.getByRole("option", { name: /^Orders DB/ }))],
    ["ArrowDown and Enter", () => userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}")],
  ])("rings and centres the chosen node on the canvas, without opening its details, by %s", async (_, choose) => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    const ordersDb = await canvasNode("Orders DB");
    expect(ordersDb).not.toHaveClass("ring-2");
    const viewport = document.querySelector<HTMLElement>(".react-flow__viewport")!;
    const before = viewport.style.transform;

    await userEvent.type(searchBox(), "orders");
    await choose();

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(searchBox()).toHaveValue("orders");
    const chosen = await canvasNode("Orders DB");
    expect(chosen).toHaveClass("ring-2", "ring-slate-900", "ring-offset-2");
    expect(chosen.getAttribute("aria-label")).toMatch(/, search result$/);
    expect((await canvasNode("Orders API")).getAttribute("aria-label")).not.toMatch(/search result/);
    await waitFor(() => expect(viewport.style.transform).not.toBe(before));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("centres the same node again when it is chosen twice", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await canvasNode("Web shop");
    const viewport = document.querySelector<HTMLElement>(".react-flow__viewport")!;

    await userEvent.type(searchBox(), "web");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(screen.getByLabelText(/^Web shop, .*, search result$/)).toHaveClass("ring-2"));
    await act(async () => {});
    const centred = viewport.style.transform;

    // Zoom away, then choose the same result.
    fireEvent.click(document.querySelector(".react-flow__controls-zoomout")!);
    await waitFor(() => expect(viewport.style.transform).not.toBe(centred));
    const away = viewport.style.transform;
    await userEvent.keyboard("{ArrowDown}{Enter}");
    // Centred again, at the zoom it was left at.
    await waitFor(() => expect(viewport.style.transform).not.toBe(away));
    const scale = (transform: string) => transform.slice(transform.indexOf("scale("));
    expect(scale(viewport.style.transform)).toBe(scale(away));
  });

  it("marks and scrolls to the chosen node's row in the list", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");
    const nodes = await screen.findByRole("table", { name: "Nodes" });

    await userEvent.type(searchBox(), "eks");
    await userEvent.click(screen.getByRole("option", { name: /^EKS dev/ }));

    const row = within(nodes).getByRole("button", { name: "EKS dev" }).closest("tr")!;
    expect(row).toHaveAttribute("aria-current", "true");
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView.mock.contexts[0]).toBe(row);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(within(nodes).getAllByRole("row").filter((r) => r.hasAttribute("aria-current"))).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("shows a query that matches nothing as text, and at most 10 results", async () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      id: `match-${i}`,
      kind: "application" as const,
      type: "service",
      name: `Node ${i}`,
      owner: "shop",
      tags: [],
    }));
    stubLandscape(() => ({ body: { ...devGraph, nodes: [...devGraph.nodes, ...many] } }));
    renderAt("/landscape?env=dev&view=list");
    await screen.findByRole("table", { name: "Nodes" });

    await userEvent.type(searchBox(), "  <b>zzz</b>");
    const empty = screen.getByText("No nodes match <b>zzz</b>");
    expect(empty).toHaveAttribute("role", "status");
    expect(empty.querySelector("b")).toBeNull();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await userEvent.clear(searchBox());
    await userEvent.type(searchBox(), "match");
    expect(within(results()).getAllByRole("option")).toHaveLength(10);
  });

  it("keeps q in the URL as typed without a history entry per keystroke, and after a reload", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const first = renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });
    const entries = window.history.length;

    await userEvent.type(searchBox(), "api");
    expect(query().get("q")).toBe("api");
    expect(window.history.length).toBe(entries);
    await userEvent.clear(searchBox());
    expect(query().has("q")).toBe(false);
    first.unmount();

    renderAt("/landscape?env=dev&kind=application&q=api");
    await screen.findByRole("region", { name: "Landscape graph" });
    expect(searchBox()).toHaveValue("api");
    expect(within(screen.getByRole("group", { name: "Kind" })).getByRole("checkbox", { name: "application" })).toBeChecked();
    await canvasNode("Web shop");
    expect(screen.queryByLabelText(/^EKS dev, /)).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");
    await waitFor(() => expect(query().get("env")).toBe("prod"));
    expect(query().getAll("kind")).toEqual(["application"]);
    expect(query().get("q")).toBe("api");
  });
});

describe("landscape filters", () => {
  const nodeNames = (table: HTMLElement) =>
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[0]!.textContent);

  it("shows only the nodes of a kind, and no edge with a hidden end, in the list and on the canvas", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const list = renderAt("/landscape?env=dev&view=list&kind=infrastructure");

    expect(nodeNames(await screen.findByRole("table", { name: "Nodes" }))).toEqual(["EKS dev", "Orders DB"]);
    expect(within(screen.getByRole("table", { name: "Edges" })).getAllByRole("row")).toHaveLength(1);
    const kind = screen.getByRole("group", { name: "Kind" });
    expect(within(kind).getByRole("checkbox", { name: "infrastructure" })).toBeChecked();
    expect(within(kind).getByRole("checkbox", { name: "application" })).not.toBeChecked();
    list.unmount();

    renderAt("/landscape?env=dev&kind=infrastructure");
    await canvasNode("EKS dev");
    const graph = screen.getByRole("region", { name: "Landscape graph" });
    expect(graph.querySelectorAll(".react-flow__node")).toHaveLength(2);
    expect(within(graph).getByLabelText(/^Orders DB, /)).toBeInTheDocument();
    expect(graph.querySelectorAll(".react-flow__edge-path")).toHaveLength(0);
  });

  it("ANDs across filters and ORs within one", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const and = renderAt("/landscape?env=dev&view=list&kind=application&owner=orders");
    expect(nodeNames(await screen.findByRole("table", { name: "Nodes" }))).toEqual(["Orders API"]);
    and.unmount();

    const or = renderAt("/landscape?env=dev&view=list&owner=shop&owner=platform");
    expect(nodeNames(await screen.findByRole("table", { name: "Nodes" }))).toEqual(["Web shop", "EKS dev"]);
    or.unmount();

    renderAt("/landscape?env=dev&view=list&tag=pci");
    expect(nodeNames(await screen.findByRole("table", { name: "Nodes" }))).toEqual(["Orders DB"]);
  });

  it("lists each filter's values by label, and None for a filter without any", async () => {
    stubLandscape(() => ({ body: { ...devGraph, nodes: devGraph.nodes.map((n) => ({ ...n, tags: [] })) } }));
    renderAt("/landscape?env=dev&view=list");
    await screen.findByRole("table", { name: "Nodes" });

    const labelsOf = (name: string) =>
      within(screen.getByRole("group", { name }))
        .getAllByRole("checkbox")
        .map((c) => c.closest("label")!.textContent);
    expect(labelsOf("Kind")).toEqual(["application", "infrastructure"]);
    await waitFor(() => expect(labelsOf("Type")).toEqual(["database", "Kubernetes cluster", "Service"]));
    expect(labelsOf("Owner team")).toEqual(["orders", "Platform team", "Shop team"]);
    const tag = screen.getByRole("group", { name: "Tag" });
    expect(within(tag).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(tag).toHaveTextContent("None");
  });

  it("adds and removes a value in the URL, and Clear filters removes every filter but keeps env, view and q", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list&q=api");
    await screen.findByRole("table", { name: "Nodes" });
    const clear = screen.getByRole("button", { name: "Clear filters" });
    expect(clear).toBeDisabled();

    const owner = screen.getByRole("group", { name: "Owner team" });
    await userEvent.click(within(owner).getByRole("checkbox", { name: "orders" }));
    expect(query().getAll("owner")).toEqual(["orders"]);
    expect(within(owner).getByRole("checkbox", { name: "orders" })).toBeChecked();
    await userEvent.click(within(owner).getByRole("checkbox", { name: "orders" }));
    expect(query().has("owner")).toBe(false);
    expect(clear).toBeDisabled();

    await userEvent.click(within(owner).getByRole("checkbox", { name: "orders" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Kind" })).getByRole("checkbox", { name: "application" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Tag" })).getByRole("checkbox", { name: "pci" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Type" })).getByRole("checkbox", { name: "database" }));
    expect(clear).toBeEnabled();
    await userEvent.click(clear);

    expect(window.location.search).toBe("?env=dev&view=list&q=api");
    expect(clear).toBeDisabled();
  });

  it("says no nodes match, and Clear filters shows them all again", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&kind=nothing");

    expect(await screen.findByText("No nodes match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Landscape graph" })).not.toBeInTheDocument();
    expect(searchBox()).toBeInTheDocument();
    const clear = screen.getByRole("button", { name: "Clear filters" });
    expect(clear).toBeEnabled();

    await userEvent.click(clear);
    await canvasNode("Web shop");
    expect(screen.getByRole("region", { name: "Landscape graph" }).querySelectorAll(".react-flow__node")).toHaveLength(4);
    expect(screen.queryByText("No nodes match these filters")).not.toBeInTheDocument();
  });

  it("closes the details when a filter hides their node", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Orders API"));
    await screen.findByRole("dialog", { name: "Orders API" });
    await userEvent.click(
      within(screen.getByRole("group", { name: "Kind" })).getByRole("checkbox", { name: "infrastructure" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("drops the search highlight when a filter hides its node", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");
    await screen.findByRole("table", { name: "Nodes" });

    await userEvent.type(searchBox(), "web");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByRole("button", { name: "Web shop" }).closest("tr")).toHaveAttribute("aria-current", "true");
    await userEvent.click(within(screen.getByRole("group", { name: "Owner team" })).getByRole("checkbox", { name: "orders" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Owner team" })).getByRole("checkbox", { name: "orders" }));

    expect(screen.getByRole("button", { name: "Web shop" }).closest("tr")).not.toHaveAttribute("aria-current");
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });
});

describe("landscape layers", () => {
  const layerGroup = () => screen.getByRole("group", { name: "Layer" });
  const layerButton = (name: string) => within(layerGroup()).getByRole("button", { name });
  const nodeNames = (table: HTMLElement) =>
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[0]!.textContent);
  const canvasNames = () =>
    [...screen.getByRole("region", { name: "Landscape graph" }).querySelectorAll(".react-flow__node")].map(
      (n) => n.getAttribute("aria-label")?.split(",")[0],
    );

  it("shows All, Business, Application, Infrastructure and Network, with All pressed by default", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await canvasNode("Web shop");

    const buttons = within(layerGroup()).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["All", "Business", "Application", "Infrastructure", "Network"]);
    expect(layerButton("All")).toHaveAttribute("aria-pressed", "true");
    for (const b of buttons.slice(1)) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(query().has("layer")).toBe(false);
  });

  it("shows only the Application layer's nodes and the edges between them, on the canvas and in the list", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const graph = renderAt("/landscape?env=dev");
    await canvasNode("Web shop");

    await userEvent.click(layerButton("Application"));
    await waitFor(() => expect(canvasNames()).toEqual(["Web shop", "Orders API"]));
    const region = screen.getByRole("region", { name: "Landscape graph" });
    await waitFor(() => expect(region.querySelectorAll(".react-flow__edge")).toHaveLength(1));
    expect(within(region).getByLabelText("Web shop calls Orders API")).toBeInTheDocument();
    expect(within(region).queryByLabelText(/runs_on|stores_data_in/)).not.toBeInTheDocument();
    graph.unmount();

    renderAt("/landscape?env=dev&view=list&layer=application");
    expect(nodeNames(await screen.findByRole("table", { name: "Nodes" }))).toEqual(["Web shop", "Orders API"]);
    const edgeRows = within(screen.getByRole("table", { name: "Edges" })).getAllByRole("row").slice(1);
    expect(edgeRows.map((r) => within(r).getAllByRole("cell")[0]!.textContent)).toEqual(["calls"]);
  });

  it("shows team nodes under Business, network nodes under Network, and external nodes only under All", async () => {
    stubLandscape(() => ({ body: layeredGraph }));
    renderAt("/landscape?env=dev&view=list");
    const nodes = () => nodeNames(screen.getByRole("table", { name: "Nodes" }));
    await screen.findByRole("table", { name: "Nodes" });
    expect(nodes()).toContain("Payment provider");

    await userEvent.click(layerButton("Business"));
    expect(nodes()).toEqual(["Shop"]);
    await userEvent.click(layerButton("Network"));
    expect(nodes()).toEqual(["Dev VPC"]);
    await userEvent.click(layerButton("Infrastructure"));
    expect(nodes()).toEqual(["EKS dev"]);
    await userEvent.click(layerButton("Application"));
    expect(nodes()).toEqual(["Web shop"]);
    await userEvent.click(layerButton("All"));
    expect(nodes()).toEqual(["Web shop", "EKS dev", "Shop", "Dev VPC", "Payment provider"]);
  });

  it("announces and badges each node's links to nodes the layer hides, counting both directions", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const application = renderAt("/landscape?env=dev&layer=application");
    const region = await screen.findByRole("region", { name: "Landscape graph" });

    const ordersApi = await within(region).findByLabelText(
      "Orders API, application Service, owner orders, 2 hidden links",
    );
    const badge = within(ordersApi).getByText("+2");
    expect(badge).toHaveAttribute("aria-hidden", "true");
    expect(badge).toHaveAttribute("title", "2 hidden links");
    const webShop = await within(region).findByLabelText("Web shop, application Service, owner Shop team");
    expect(within(webShop).queryByText(/^\+/)).not.toBeInTheDocument();
    application.unmount();

    renderAt("/landscape?env=dev&layer=infrastructure");
    const infra = await screen.findByRole("region", { name: "Landscape graph" });
    const eksDev = "EKS dev, infrastructure Kubernetes cluster, owner Platform team, 1 hidden link";
    expect(await within(infra).findByLabelText(eksDev)).toHaveTextContent("+1");
    const ordersDb = "Orders DB, infrastructure database, owner orders, 1 hidden link";
    expect(await within(infra).findByLabelText(ordersDb)).toHaveTextContent("+1");
  });

  it("shows the badge when only icons show", async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({
      id: `n${i}`,
      kind: "application" as const,
      type: "service",
      name: `Node ${i}`,
      owner: "shop",
      tags: [],
    }));
    stubLandscape(() => ({ body: { ...devGraph, nodes: [...devGraph.nodes, ...many] } }));
    renderAt("/landscape?env=dev&layer=application");

    const region = await screen.findByRole("region", { name: "Landscape graph" });
    const ordersApi = await within(region).findByLabelText(/^Orders API, .*, 2 hidden links$/);
    await waitFor(() => expect(ordersApi).not.toHaveTextContent("Orders API"));
    expect(within(ordersApi).getByText("+2")).toHaveAttribute("title", "2 hidden links");
  });

  it("adds a Hidden links column to the Nodes table under a layer, and none under All", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list&layer=application");
    const nodes = await screen.findByRole("table", { name: "Nodes" });

    expect(within(nodes).getByRole("columnheader", { name: "Hidden links" })).toBeInTheDocument();
    const counts = within(nodes)
      .getAllByRole("row")
      .slice(1)
      .map((r) => {
        const cells = within(r).getAllByRole("cell");
        return [cells[0]!.textContent, cells.at(-1)!.textContent];
      });
    expect(counts).toEqual([
      ["Web shop", "0"],
      ["Orders API", "2"],
    ]);

    await userEvent.click(layerButton("All"));
    const all = screen.getByRole("table", { name: "Nodes" });
    expect(within(all).queryByRole("columnheader", { name: "Hidden links" })).not.toBeInTheDocument();
    expect(
      within(all)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Name", "Id", "Kind", "Type", "Owner", "Tags"]);
  });

  it("sets layer= as a new history entry, All removes it, and a reload keeps it", async () => {
    stubLandscape(() => ({ body: devGraph }));
    const first = renderAt("/landscape?env=dev");
    await canvasNode("Web shop");
    const entries = window.history.length;

    await userEvent.click(layerButton("Network"));
    expect(window.location.search).toBe("?env=dev&layer=network");
    expect(window.history.length).toBe(entries + 1);
    expect(layerButton("Network")).toHaveAttribute("aria-pressed", "true");
    expect(layerButton("All")).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(layerButton("All"));
    expect(window.location.search).toBe("?env=dev");
    expect(window.history.length).toBe(entries + 2);
    first.unmount();

    const reload = renderAt("/landscape?env=dev&layer=application");
    await canvasNode("Orders API");
    expect(layerButton("Application")).toHaveAttribute("aria-pressed", "true");
    expect(canvasNames()).toEqual(["Web shop", "Orders API"]);
    reload.unmount();

    renderAt("/landscape?env=dev&layer=bogus");
    await canvasNode("EKS dev");
    expect(layerButton("All")).toHaveAttribute("aria-pressed", "true");
    expect(canvasNames()).toHaveLength(4);
  });

  it("applies the filters first, keeps the layer on Clear filters, and the rest on a layer change", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&layer=application&owner=orders");
    const region = await screen.findByRole("region", { name: "Landscape graph" });

    // EKS dev is hidden by the owner filter, so only Orders DB counts.
    expect(
      await within(region).findByLabelText("Orders API, application Service, owner orders, 1 hidden link"),
    ).toHaveTextContent("+1");
    await waitFor(() => expect(canvasNames()).toEqual(["Orders API"]));

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(query().get("layer")).toBe("application");
    expect(query().has("owner")).toBe(false);
    await waitFor(() => expect(canvasNames()).toEqual(["Web shop", "Orders API"]));

    const owner = screen.getByRole("group", { name: "Owner team" });
    await userEvent.click(within(owner).getByRole("checkbox", { name: "orders" }));
    await userEvent.click(within(screen.getByRole("group", { name: "View" })).getByRole("button", { name: "List" }));
    await userEvent.type(searchBox(), "api");
    await userEvent.click(layerButton("Infrastructure"));
    expect(window.location.search).toBe("?env=dev&layer=infrastructure&owner=orders&view=list&q=api");
    expect(nodeNames(screen.getByRole("table", { name: "Nodes" }))).toEqual(["Orders DB"]);

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");
    await waitFor(() => expect(query().get("env")).toBe("prod"));
    expect(query().get("layer")).toBe("infrastructure");
  });

  it("searches only the nodes the layer shows", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&layer=application");
    await canvasNode("Orders API");

    await userEvent.type(searchBox(), "orders");
    expect(optionNames()).toEqual(["Orders APIorders-api"]);
  });

  it("closes the details when the layer hides their node", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Orders API"));
    await screen.findByRole("dialog", { name: "Orders API" });
    await userEvent.click(layerButton("Application"));
    expect(screen.getByRole("dialog", { name: "Orders API" })).toBeInTheDocument();
    await userEvent.click(layerButton("Infrastructure"));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("drops the search highlight when the layer hides its node", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");
    await screen.findByRole("table", { name: "Nodes" });

    await userEvent.type(searchBox(), "web");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByRole("button", { name: "Web shop" }).closest("tr")).toHaveAttribute("aria-current", "true");
    await userEvent.click(layerButton("Infrastructure"));
    await userEvent.click(layerButton("All"));

    expect(screen.getByRole("button", { name: "Web shop" }).closest("tr")).not.toHaveAttribute("aria-current");
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("says no nodes match, and Show all layers removes the layer and shows them again", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&kind=application&layer=network");

    expect(await screen.findByText("No nodes match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Landscape graph" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all layers" }));

    expect(window.location.search).toBe("?env=dev&kind=application");
    await canvasNode("Web shop");
    expect(canvasNames()).toEqual(["Web shop", "Orders API"]);
    expect(screen.queryByRole("button", { name: "Show all layers" })).not.toBeInTheDocument();
  });

  it("offers no Show all layers when only the filters leave no nodes", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&kind=nothing");

    expect(await screen.findByText("No nodes match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show all layers" })).not.toBeInTheDocument();
  });
});

const exportButton = () => screen.getByRole("button", { name: "Export" });

/** Stubs object URLs and anchor clicks: the Blobs created and the file names downloaded. */
function captureDownloads() {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:export");
  const revokeObjectURL = vi.fn();
  // jsdom has no object URLs.
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = revokeObjectURL;
    },
  );
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  return { blobs: () => createObjectURL.mock.calls.map(([blob]) => blob), names, revokeObjectURL };
}

async function exportAs(item: string) {
  await userEvent.click(exportButton());
  await userEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: item }));
}

describe("landscape export", () => {
  it("offers SVG, PNG, Mermaid and draw.io from an Export button after the Layer toggle", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });

    const button = exportButton();
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    const layer = screen.getByRole("group", { name: "Layer" });
    const environment = screen.getByRole("combobox", { name: "Environment" });
    expect(layer.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.compareDocumentPosition(environment) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["SVG", "PNG", "Mermaid", "draw.io"]);
    expect(within(menu).getByRole("menuitem", { name: "SVG" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("offers no Export while loading, for an empty environment, or when no nodes match", async () => {
    stubLandscape(() => new Promise<Reply>(() => {}));
    const loading = renderAt("/landscape?env=dev");
    await screen.findByText("Loading the landscape…");
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
    loading.unmount();

    stubLandscape(() => ({ body: { environment: "dev", nodes: [], edges: [] } }));
    const empty = renderAt("/landscape?env=dev");
    await screen.findByText("Nothing modelled in dev yet");
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
    empty.unmount();

    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&kind=nothing");
    await screen.findByText("No nodes match these filters");
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it.each(["kind=application", "layer=application"])("downloads SVG, Mermaid and draw.io of only the nodes %s keeps", async (params) => {
    const { blobs, names, revokeObjectURL } = captureDownloads();
    stubLandscape(() => ({ body: devGraph }));
    renderAt(`/landscape?env=dev&${params}`);
    await screen.findByRole("region", { name: "Landscape graph" });

    await exportAs("SVG");
    await waitFor(() => expect(names).toHaveLength(1));
    await exportAs("Mermaid");
    await waitFor(() => expect(names).toHaveLength(2));
    await exportAs("draw.io");
    await waitFor(() => expect(names).toHaveLength(3));

    expect(names.map((n) => n.replace(/\d{4}-\d{2}-\d{2}/, "<date>"))).toEqual([
      "architecture-dev-<date>.svg",
      "architecture-dev-<date>.mmd",
      "architecture-dev-<date>.drawio",
    ]);
    expect(blobs().map((b) => b.type)).toEqual([
      "image/svg+xml;charset=utf-8",
      "text/plain;charset=utf-8",
      "application/vnd.jgraph.mxfile",
    ]);
    for (const blob of blobs()) {
      const text = await blob.text();
      expect(text).toContain("Web shop");
      expect(text).toContain("Orders API");
      expect(text).not.toContain("EKS dev");
      expect(text).not.toContain("Orders DB");
    }
    expect(revokeObjectURL).toHaveBeenCalledTimes(3);
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("downloads the PNG, and says so when the browser can't draw it", async () => {
    const { blobs, names } = captureDownloads();
    const png = new Blob(["png"], { type: "image/png" });
    vi.mocked(toPng).mockRejectedValueOnce(new Error("no canvas")).mockResolvedValueOnce(png);
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev");
    await screen.findByRole("region", { name: "Landscape graph" });

    await exportAs("PNG");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't export the PNG");
    expect(names).toHaveLength(0);
    expect(vi.mocked(toPng).mock.calls[0]![0]).toMatch(/^<svg /);

    await exportAs("PNG");
    await waitFor(() => expect(names).toHaveLength(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(names[0]).toMatch(/^architecture-dev-\d{4}-\d{2}-\d{2}\.png$/);
    expect(blobs()).toEqual([png]);
  });

  it("works the same in the List view, marking the search result", async () => {
    const { blobs, names } = captureDownloads();
    Element.prototype.scrollIntoView = vi.fn();
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/landscape?env=dev&view=list");
    await screen.findByRole("table", { name: "Nodes" });

    await userEvent.type(searchBox(), "orders db");
    await userEvent.click(within(results()).getByRole("option"));
    await exportAs("Mermaid");
    await waitFor(() => expect(names).toHaveLength(1));

    expect(names[0]).toMatch(/^architecture-dev-\d{4}-\d{2}-\d{2}\.mmd$/);
    const text = await blobs()[0]!.text();
    expect(text).toMatch(/^flowchart LR\n/);
    expect(text).toContain('n3["Orders DB"]');
    expect(text).toContain("class n3 highlight");
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });
});

describe("landscape node details Edit", () => {
  it.each([
    ["an editor of the owner team", ordersEditorMe],
    ["an admin", adminMe],
  ])("shows %s Edit <name> to the node's edit page", async (_who, me) => {
    stubLandscape(() => ({ body: devGraph }), me);
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Orders API"));
    const dialog = await screen.findByRole("dialog", { name: "Orders API" });
    expect(await within(dialog).findByRole("link", { name: "Edit Orders API" })).toHaveAttribute(
      "href",
      "/nodes/dev/orders-api/edit",
    );
    expect(within(dialog).getAllByRole("link").map((l) => l.textContent)).toEqual(["Focus", "Impact", "Edit"]);
    expect(within(dialog).queryByText(/Owned by/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });

  it.each([
    ["a viewer", viewerMe],
    ["an editor of another team", shopEditorMe],
  ])("shows %s Owned by <team> and no Edit", async (_who, me) => {
    stubLandscape(() => ({ body: devGraph }), me);
    renderAt("/landscape?env=dev");

    expect(await screen.findByText(me.name)).toBeInTheDocument();
    fireEvent.click(await canvasNode("Orders API"));
    const dialog = await screen.findByRole("dialog", { name: "Orders API" });
    // /teams lacks orders, so its id shows.
    expect(within(dialog).getByText("Owned by orders")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: /^Edit/ })).not.toBeInTheDocument();
  });

  it("shows the owner team's name in Owned by once /teams knows it", async () => {
    stubLandscape(() => ({ body: devGraph }), viewerMe);
    renderAt("/landscape?env=dev");

    fireEvent.click(await canvasNode("Web shop"));
    const dialog = await screen.findByRole("dialog", { name: "Web shop" });
    expect(within(dialog).getByText("Owned by Shop team")).toBeInTheDocument();
  });
});

describe("landscape deleted status", () => {
  it("shows <name> was deleted from the router state only, and drops it on the next navigation", async () => {
    const user = userEvent.setup();
    stubLandscape(() => ({ body: devGraph }));
    // As navigate("/?env=dev", { state: { deleted } }) leaves it.
    window.history.replaceState({ usr: { deleted: ordersApi.name }, key: "deleted", idx: 0 }, "", "/?env=dev");
    render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);

    expect(await screen.findByText("Orders API was deleted")).toHaveAttribute("role", "status");
    expect(window.location.search).toBe("?env=dev");

    await screen.findByRole("region", { name: "Landscape graph" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "uat");
    expect(window.location.search).toBe("?env=uat");
    expect(screen.queryByText("Orders API was deleted")).not.toBeInTheDocument();
  });

  it("shows no deleted status without router state", async () => {
    stubLandscape(() => ({ body: devGraph }));
    renderAt("/?env=dev");

    expect(await screen.findByRole("region", { name: "Landscape graph" })).toBeInTheDocument();
    expect(screen.queryByText(/was deleted/)).not.toBeInTheDocument();
  });
});
