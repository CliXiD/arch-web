import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments, ordersApiImpact, types } from "../test/impact";
import { retiredClass } from "./criticality";

// ELK runs in a web worker, which jsdom lacks: the canvas keeps the positions from toFlow.
vi.mock("./layout", () => ({ layout: vi.fn(async ({ nodes }: { nodes: unknown[] }) => nodes) }));

beforeEach(() => {
  // React Flow measures its pane and nodes.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const notFound: Reply = {
  status: 404,
  body: { type: "/problems/not-found", title: "Not Found", status: 404, detail: "node not found" },
};

/** Stubs /me, /environments, /types and the impact of every path with impact(url). */
function stubImpact(impact: (url: URL) => Reply | Promise<Reply>) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: types },
    "/api/v1/impact/prod/orders-api": impact,
    "/api/v1/impact/dev/orders-api": impact,
    "/api/v1/impact/uat/orders-api": impact,
  });
}

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

function impactUrls(fetchMock: ReturnType<typeof stubApi>) {
  return requestedUrls(fetchMock).filter((u) => u.pathname.startsWith("/api/v1/impact/"));
}

describe("impact page", () => {
  it("shows the graph, then upstream and downstream grouped by team with distance and path", async () => {
    stubImpact(() => ({ body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");

    const graph = await screen.findByRole("region", { name: "Impact graph" });
    const upstream = screen.getByRole("region", { name: "Upstream (impacted)" });
    const downstream = screen.getByRole("region", { name: "Downstream (dependencies)" });
    expect(graph.compareDocumentPosition(upstream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(upstream.compareDocumentPosition(downstream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const shop = within(upstream).getByRole("region", { name: "shop (1)" });
    expect(within(shop).getByRole("listitem")).toHaveTextContent("Web shop");
    expect(within(shop).getByRole("listitem")).toHaveTextContent("web-shop");
    expect(within(shop).getByRole("listitem")).toHaveTextContent("Distance 1");
    expect(within(shop).getByText("Web shop → calls → Orders API")).toBeInTheDocument();

    expect(
      within(downstream)
        .getAllByRole("heading", { level: 4 })
        .map((h) => h.textContent),
    ).toEqual(["orders (1)", "platform (1)"]);
    expect(within(downstream).getByText("Orders API → stores_data_in → Orders DB")).toBeInTheDocument();
    expect(within(downstream).getByText("Orders API → runs_on → EKS prod")).toBeInTheDocument();

    expect(await within(graph).findByLabelText("Orders API, selected node, criticality Not set")).toBeInTheDocument();
    expect(within(graph).getByLabelText("Web shop, upstream, distance 1, criticality High, retired")).toBeInTheDocument();
    expect(within(graph).getByLabelText("Orders DB, downstream, distance 1, criticality Critical")).toBeInTheDocument();
  });

  it("shows each node's criticality, and retired nodes marked with Retired and a dashed border, in the lists and the canvas", async () => {
    stubImpact(() => ({ body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");

    const graph = await screen.findByRole("region", { name: "Impact graph" });
    const upstream = screen.getByRole("region", { name: "Upstream (impacted)" });
    const downstream = screen.getByRole("region", { name: "Downstream (dependencies)" });

    // Web shop is retired and high: still listed, and still counted in its team heading.
    const shop = within(upstream).getByRole("region", { name: "shop (1)" });
    const webShop = within(shop).getByRole("listitem");
    expect(webShop).toHaveTextContent("Criticality: High");
    expect(within(webShop).getByText("High")).toBeVisible();
    expect(within(webShop).getByText("Retired")).toBeInTheDocument();
    expect(webShop).toHaveClass(retiredClass);

    const platform = within(downstream).getByRole("region", { name: "platform (1)" });
    const eks = within(platform).getByRole("listitem");
    expect(eks).toHaveTextContent("Criticality: Not set");
    expect(within(eks).queryByText("Retired")).not.toBeInTheDocument();
    expect(eks).not.toHaveClass(retiredClass);
    expect(within(downstream).getByRole("region", { name: "orders (1)" })).toHaveTextContent("Criticality: Critical");

    const retired = await within(graph).findByLabelText(/, retired$/);
    expect(retired).toHaveAttribute("aria-label", "Web shop, upstream, distance 1, criticality High, retired");
    expect(retired).toHaveClass(retiredClass);
    expect(within(retired).getByText("Retired")).toBeInTheDocument();
    expect(within(retired).getByText("High")).toBeInTheDocument();
  });

  it("keeps the canvas light on an off-white surface when the system prefers dark", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-color-scheme: dark)",
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    expect(window.matchMedia("(prefers-color-scheme: dark)").matches).toBe(true);
    stubImpact(() => ({ body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");

    const graph = await screen.findByRole("region", { name: "Impact graph" });
    expect(graph).toHaveClass("bg-stone-50");
    expect(graph).not.toHaveClass("bg-white");
    const flow = graph.querySelector(".react-flow");
    expect(flow).toHaveClass("light");
    expect(flow).not.toHaveClass("dark");
  });

  it("re-runs the analysis in the environment chosen, and says when the node isn't there", async () => {
    const fetchMock = stubImpact((url) => (url.pathname.includes("/uat/") ? notFound : { body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");
    await screen.findByRole("region", { name: "Impact graph" });

    const select = screen.getByRole("combobox", { name: "Environment" });
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(3));
    await userEvent.selectOptions(select, "uat");

    expect(await screen.findByRole("alert")).toHaveTextContent("orders-api doesn't exist in uat");
    expect(impactUrls(fetchMock).at(-1)!.pathname).toBe("/api/v1/impact/uat/orders-api");
    expect(window.location.pathname).toBe("/impact/uat/orders-api");
    expect(screen.getByRole("combobox", { name: "Environment" })).toHaveValue("uat");
    expect(screen.queryByText("Node not found")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "dev");
    expect(await screen.findByRole("region", { name: "Impact graph" })).toBeInTheDocument();
    expect(impactUrls(fetchMock).at(-1)!.pathname).toBe("/api/v1/impact/dev/orders-api");
  });

  it("sends max_depth and one comma-joined edge_types, and leaves edge_types out with every type checked", async () => {
    const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");
    await screen.findByRole("region", { name: "Impact graph" });

    const first = impactUrls(fetchMock)[0]!;
    expect(first.searchParams.has("edge_types")).toBe(false);
    expect(first.searchParams.has("max_depth")).toBe(false);
    expect(first.searchParams.has("direction")).toBe(false);

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Maximum depth" }), "2");
    await waitFor(() => expect(impactUrls(fetchMock).at(-1)!.searchParams.get("max_depth")).toBe("2"));

    const edgeTypes = screen.getByRole("group", { name: "Edge types" });
    const boxes = within(edgeTypes).getAllByRole("checkbox");
    expect(boxes.map((b) => b.closest("label")!.textContent)).toEqual([
      "Calls",
      "Depends on",
      "Routes via",
      "Runs on",
      "Stores data in",
    ]);
    for (const box of boxes) expect(box).toBeChecked();

    await userEvent.click(within(edgeTypes).getByRole("checkbox", { name: "Depends on" }));
    await waitFor(() => expect(impactUrls(fetchMock).at(-1)!.searchParams.has("edge_types")).toBe(true));
    const last = impactUrls(fetchMock).at(-1)!;
    expect(last.searchParams.getAll("edge_types")).toEqual(["calls,routes_via,runs_on,stores_data_in"]);
    expect(last.search).toContain("edge_types=calls,routes_via,runs_on,stores_data_in");
    expect(last.searchParams.get("max_depth")).toBe("2");

    const calls = impactUrls(fetchMock).length;
    await userEvent.click(within(edgeTypes).getByRole("checkbox", { name: "Depends on" }));
    await waitFor(() => expect(impactUrls(fetchMock).length).toBeGreaterThan(calls));
    expect(impactUrls(fetchMock).at(-1)!.searchParams.has("edge_types")).toBe(false);
  });

  it("keeps the last checked edge type checked", async () => {
    stubImpact(() => ({ body: ordersApiImpact }));
    renderAt("/impact/prod/orders-api");
    const edgeTypes = await screen.findByRole("group", { name: "Edge types" });
    await waitFor(() => expect(within(edgeTypes).getAllByRole("checkbox")).toHaveLength(5));

    for (const name of ["Calls", "Depends on", "Routes via", "Runs on"]) {
      await userEvent.click(within(edgeTypes).getByRole("checkbox", { name }));
    }
    const last = within(edgeTypes).getByRole("checkbox", { name: "Stores data in" });
    expect(last).toBeChecked();
    expect(last).toBeDisabled();
    expect(within(edgeTypes).getByRole("checkbox", { name: "Calls" })).toBeEnabled();
  });

  it("says nothing depends on the node when upstream is empty, and shows only the downstream heading when it is", async () => {
    stubImpact(() => ({
      body: { ...ordersApiImpact, upstream: [], downstream: [], edges: [], by_team: {} },
    }));
    renderAt("/impact/prod/orders-api");

    const upstream = await screen.findByRole("region", { name: "Upstream (impacted)" });
    expect(upstream).toHaveTextContent("Nothing depends on Orders API in prod");
    const downstream = screen.getByRole("region", { name: "Downstream (dependencies)" });
    expect(downstream).toHaveTextContent(/^Downstream \(dependencies\)$/);
  });

  it("shows Loading impact… while the analysis loads", async () => {
    let respond: (r: Reply) => void = () => {};
    stubImpact(() => new Promise<Reply>((resolve) => (respond = resolve)));
    renderAt("/impact/prod/orders-api");

    const main = await screen.findByRole("main");
    expect(await within(main).findByRole("status")).toHaveTextContent("Loading impact…");

    respond({ body: ordersApiImpact });
    expect(await screen.findByRole("region", { name: "Impact graph" })).toBeInTheDocument();
    expect(within(main).queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows Couldn't load the impact analysis on a 500, and Try again refetches", async () => {
    let fail = true;
    const fetchMock = stubImpact(() =>
      fail ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: ordersApiImpact },
    );
    renderAt("/impact/prod/orders-api");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the impact analysis");
    expect(impactUrls(fetchMock)).toHaveLength(1);

    fail = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(impactUrls(fetchMock)).toHaveLength(2));
    expect(await screen.findByRole("region", { name: "Impact graph" })).toBeInTheDocument();
  });

  it("shows Node not found with a link home on a first-load 404", async () => {
    stubImpact(() => notFound);
    renderAt("/impact/prod/orders-api");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Node not found");
    expect(within(alert).getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("combobox", { name: "Environment" })).not.toBeInTheDocument();

    await userEvent.click(within(alert).getByRole("link", { name: "Back to home" }));
    expect(await screen.findByText("The landscape is coming soon.")).toBeInTheDocument();
  });
});
