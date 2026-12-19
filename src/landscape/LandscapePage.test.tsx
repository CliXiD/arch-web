import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { devGraph, landscapeTypes, teams } from "../test/landscape";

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
