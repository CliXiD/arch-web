import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments, ordersApiImpact, ordersDbImpact, types } from "../test/impact";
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

/** Stubs /me, /environments, /types, the impact of orders-api with impact(url), and orders-db in prod. */
function stubImpact(impact: (url: URL) => Reply | Promise<Reply>) {
  return stubApi({
    "/api/v1/me": { body: editorMe },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: types },
    "/api/v1/impact/prod/orders-api": impact,
    "/api/v1/impact/dev/orders-api": impact,
    "/api/v1/impact/uat/orders-api": impact,
    "/api/v1/impact/prod/orders-db": { body: ordersDbImpact },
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
    // The reply exists before the request is sent, so respond works whenever the request goes out.
    let respond: (r: Reply) => void = () => {};
    const reply = new Promise<Reply>((resolve) => (respond = resolve));
    stubImpact(() => reply);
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
    expect(await screen.findByRole("heading", { name: "Landscape" })).toBeInTheDocument();
  });

  describe("CR reference, Export Markdown and Print", () => {
    const crBox = () => screen.getByRole("textbox", { name: "CR reference" });

    it("fills the CR reference from cr= on open, and typing keeps it in the URL without new history entries", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api?cr=CHG-1234%20%26%20more");
      await screen.findByRole("region", { name: "Impact graph" });
      expect(crBox()).toHaveValue("CHG-1234 & more");
      const entries = window.history.length;

      await userEvent.clear(crBox());
      expect(window.location.search).toBe("");
      await userEvent.type(crBox(), "CHG-9");
      expect(new URLSearchParams(window.location.search).get("cr")).toBe("CHG-9");
      expect(window.location.search).toContain("cr=");
      expect(window.location.pathname).toBe("/impact/prod/orders-api");
      expect(window.history.length).toBe(entries);
    });

    it("keeps cr when the environment changes and on a list link, and never sends it to the API", async () => {
      const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api?cr=CHG-1234");
      await screen.findByRole("region", { name: "Impact graph" });

      const select = screen.getByRole("combobox", { name: "Environment" });
      await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(3));
      await userEvent.selectOptions(select, "dev");
      await waitFor(() => expect(impactUrls(fetchMock).at(-1)!.pathname).toBe("/api/v1/impact/dev/orders-api"));
      expect(window.location.pathname).toBe("/impact/dev/orders-api");
      expect(new URLSearchParams(window.location.search).get("cr")).toBe("CHG-1234");
      expect(crBox()).toHaveValue("CHG-1234");

      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Environment" }), "prod");
      const downstream = await screen.findByRole("region", { name: "Downstream (dependencies)" });
      const ordersDb = within(downstream).getByRole("link", { name: "Orders DB" });
      expect(ordersDb).toHaveAttribute("href", "/impact/prod/orders-db?cr=CHG-1234");
      await userEvent.click(ordersDb);
      await waitFor(() => expect(window.location.pathname).toBe("/impact/prod/orders-db"));
      expect(new URLSearchParams(window.location.search).get("cr")).toBe("CHG-1234");
      expect(await screen.findByRole("textbox", { name: "CR reference" })).toHaveValue("CHG-1234");

      const urls = requestedUrls(fetchMock);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) expect(url.href).not.toContain("CHG");
      for (const [input] of fetchMock.mock.calls) {
        if (input instanceof Request) expect(JSON.stringify([...input.headers])).not.toContain("CHG");
      }
      expect(JSON.stringify({ ...localStorage })).not.toContain("CHG");
      expect(JSON.stringify({ ...sessionStorage })).not.toContain("CHG");
    });

    it("keeps cr on Show impact from the canvas", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api?cr=CHG-1234");
      const graph = await screen.findByRole("region", { name: "Impact graph" });
      const node = await within(graph).findByLabelText("Orders DB, downstream, distance 1, criticality Critical");
      fireEvent.contextMenu(node, { clientX: 120, clientY: 80 });
      await userEvent.click(await screen.findByRole("menuitem", { name: "Show impact of Orders DB" }));

      await waitFor(() => expect(window.location.pathname).toBe("/impact/prod/orders-db"));
      expect(new URLSearchParams(window.location.search).get("cr")).toBe("CHG-1234");
    });

    it("exports the analysis as a Markdown file with the CR reference and the analyst", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:report");
      const revokeObjectURL = vi.fn();
      // jsdom has no object URLs.
      vi.stubGlobal(
        "URL",
        class extends URL {
          static createObjectURL = createObjectURL;
          static revokeObjectURL = revokeObjectURL;
        },
      );
      const downloads: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
      renderAt("/impact/prod/orders-api?cr=CHG-1234");
      await screen.findByRole("region", { name: "Impact graph" });
      // The analyst comes from /me, which the header loads.
      await screen.findByRole("button", { name: /Editor Local/ });

      await userEvent.click(screen.getByRole("button", { name: "Export Markdown" }));
      click.mockRestore();

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0]![0];
      expect(blob.type).toBe("text/markdown;charset=utf-8");
      const text = await blob.text();
      // Report values are Markdown-escaped: CHG-1234 is written CHG\-1234 and reads CHG-1234.
      expect(text).toContain("CR reference: CHG\\-1234");
      expect(text).toContain("Analyst: Editor Local");
      expect(downloads).toHaveLength(1);
      expect(downloads[0]).toMatch(/^impact-prod-orders-api-\d{4}-\d{2}-\d{2}\.md$/);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
      expect(document.querySelector("a[download]")).toBeNull();
    });

    it("prints with the header, controls, buttons and graph hidden, and a print-only report header", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      const print = vi.fn();
      vi.stubGlobal("print", print);
      renderAt("/impact/prod/orders-api?cr=CHG-1234");
      const graph = await screen.findByRole("region", { name: "Impact graph" });

      await userEvent.click(screen.getByRole("button", { name: "Print" }));
      expect(print).toHaveBeenCalledTimes(1);

      expect(graph).toHaveClass("print:hidden");
      expect(screen.getByRole("banner")).toHaveClass("print:hidden");
      expect(crBox().closest(".print\\:hidden")).not.toBeNull();
      expect(screen.getByRole("combobox", { name: "Environment" }).closest(".print\\:hidden")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Export Markdown" }).closest(".print\\:hidden")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Print" }).closest(".print\\:hidden")).not.toBeNull();

      // The on-screen title is hidden in print: the print-only header is the one title there.
      expect(screen.getByRole("heading", { level: 2, name: "Impact analysis" }).parentElement).toHaveClass("print:hidden");
      const title = screen.getByRole("heading", { level: 2, name: "Impact analysis: Orders API (orders-api) in prod" });
      const header = title.closest(".print\\:block")!;
      expect(header).toHaveClass("hidden");
      expect(header).toHaveTextContent("CR referenceCHG-1234");
      expect(header).toHaveTextContent("Edge typesAll");
      expect(header).toHaveTextContent("Maximum depthUnlimited");
      expect(header).toHaveTextContent(/Date\d{4}-\d{2}-\d{2} \d{2}:\d{2} \(.+\)/);
      expect(screen.getByRole("region", { name: "Upstream (impacted)" }).parentElement!.parentElement).toHaveClass(
        "print:block",
      );
    });

    it("shows no Export Markdown or Print while loading or on an error", async () => {
      // The reply exists before the request is sent, so respond works whenever the request goes out.
      let respond: (r: Reply) => void = () => {};
      const reply = new Promise<Reply>((resolve) => (respond = resolve));
      stubImpact(() => reply);
      renderAt("/impact/prod/orders-api?cr=CHG-1234");
      expect(await screen.findByText("Loading impact…")).toBeInTheDocument();
      expect(crBox()).toHaveValue("CHG-1234");
      expect(screen.queryByRole("button", { name: "Export Markdown" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^Impact analysis: /)).not.toBeInTheDocument();

      respond({ status: 500, body: { title: "Internal Server Error", status: 500 } });
      expect(await screen.findByText("Couldn't load the impact analysis")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Export Markdown" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
      expect(screen.queryByText(/^Impact analysis: /)).not.toBeInTheDocument();
    });
  });

  describe("Show impact", () => {
    const ordersDbNode = "Orders DB, downstream, distance 1, criticality Critical";
    const ordersApiRoot = "Orders API, selected node, criticality Not set";

    async function openAt(label: string) {
      const graph = await screen.findByRole("region", { name: "Impact graph" });
      const node = await within(graph).findByLabelText(label);
      const allowed = fireEvent.contextMenu(node, { clientX: 120, clientY: 80 });
      return { graph, node, allowed, menu: await screen.findByRole("menu") };
    }

    it("opens a menu with Show impact of the right-clicked node instead of the browser's menu", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");

      const graph = await screen.findByRole("region", { name: "Impact graph" });
      const node = await within(graph).findByLabelText(ordersDbNode);
      const prevented: boolean[] = [];
      const onContextMenu = (e: Event) => prevented.push(e.defaultPrevented);
      window.addEventListener("contextmenu", onContextMenu);
      // A real pointer: user-event refuses an element with pointer-events: none, as a browser would.
      await userEvent.pointer({ keys: "[MouseRight]", target: node, coords: { clientX: 120, clientY: 80 } });
      window.removeEventListener("contextmenu", onContextMenu);
      expect(prevented).toEqual([true]);

      const menu = screen.getByRole("menu");
      expect(graph).toContainElement(menu);
      expect(menu).toHaveStyle({ left: "120px", top: "80px" });
      const item = within(menu).getByRole("menuitem", { name: "Show impact of Orders DB" });
      expect(item).toHaveTextContent("Show impact");
      expect(item).not.toHaveAttribute("aria-disabled");
      await waitFor(() => expect(item).toHaveFocus());
    });

    it("disables Show impact on the selected node", async () => {
      const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");

      const { menu } = await openAt(ordersApiRoot);
      const item = within(menu).getByRole("menuitem", { name: "Show impact of Orders API" });
      expect(item).toHaveAttribute("aria-disabled", "true");
      const calls = impactUrls(fetchMock).length;

      await userEvent.click(item);
      await userEvent.keyboard("{Enter}");
      expect(window.location.pathname).toBe("/impact/prod/orders-api");
      expect(impactUrls(fetchMock)).toHaveLength(calls);
    });

    it("closes on Escape with focus back on the node, and on a pointerdown outside", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");

      const { node } = await openAt(ordersDbNode);
      await waitFor(() => expect(screen.getByRole("menuitem", { name: "Show impact of Orders DB" })).toHaveFocus());
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(node).toHaveFocus();

      await openAt(ordersDbNode);
      fireEvent.pointerDown(screen.getByRole("region", { name: "Upstream (impacted)" }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-api");
    });

    it("opens the node's impact on Enter, and Back returns to the previous node", async () => {
      const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");

      const { menu } = await openAt(ordersDbNode);
      await waitFor(() => expect(within(menu).getByRole("menuitem")).toHaveFocus());
      await userEvent.keyboard("{Enter}");

      const graph = await screen.findByRole("region", { name: "Impact graph" });
      expect(await within(graph).findByLabelText("Orders DB, selected node, criticality Critical")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-db");
      expect(impactUrls(fetchMock).at(-1)!.pathname).toBe("/api/v1/impact/prod/orders-db");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();

      act(() => window.history.back());
      expect(
        await within(await screen.findByRole("region", { name: "Impact graph" })).findByLabelText(ordersApiRoot),
      ).toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-api");
    });

    it("opens the node's impact on a click, keeping the maximum depth", async () => {
      const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");
      await screen.findByRole("region", { name: "Impact graph" });
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Maximum depth" }), "2");
      await waitFor(() => expect(impactUrls(fetchMock).at(-1)!.searchParams.get("max_depth")).toBe("2"));

      const { menu } = await openAt(ordersDbNode);
      await userEvent.click(within(menu).getByRole("menuitem", { name: "Show impact of Orders DB" }));

      const graph = await screen.findByRole("region", { name: "Impact graph" });
      expect(await within(graph).findByLabelText("Orders DB, selected node, criticality Critical")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-db");
      const last = impactUrls(fetchMock).at(-1)!;
      expect(last.pathname).toBe("/api/v1/impact/prod/orders-db");
      expect(last.searchParams.get("max_depth")).toBe("2");
      expect(screen.getByRole("combobox", { name: "Maximum depth" })).toHaveValue("2");
    });

    it("opens no menu and stays on the page on a left-click", async () => {
      stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");
      const graph = await screen.findByRole("region", { name: "Impact graph" });

      // A click alone: d3-zoom's mousedown handler needs event.view, which jsdom's mouse events lack.
      fireEvent.click(await within(graph).findByLabelText(ordersDbNode));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-api");
    });

    it("links each upstream and downstream name to its impact", async () => {
      const fetchMock = stubImpact(() => ({ body: ordersApiImpact }));
      renderAt("/impact/prod/orders-api");

      const upstream = await screen.findByRole("region", { name: "Upstream (impacted)" });
      const downstream = screen.getByRole("region", { name: "Downstream (dependencies)" });
      expect(within(upstream).getByRole("link", { name: "Web shop" })).toHaveAttribute("href", "/impact/prod/web-shop");
      expect(within(downstream).getByRole("link", { name: "EKS prod" })).toHaveAttribute("href", "/impact/prod/eks-prod");
      const ordersDb = within(downstream).getByRole("link", { name: "Orders DB" });
      expect(ordersDb).toHaveAttribute("href", "/impact/prod/orders-db");

      await userEvent.click(ordersDb);
      const graph = await screen.findByRole("region", { name: "Impact graph" });
      expect(await within(graph).findByLabelText("Orders DB, selected node, criticality Critical")).toBeInTheDocument();
      expect(window.location.pathname).toBe("/impact/prod/orders-db");
      expect(impactUrls(fetchMock).at(-1)!.pathname).toBe("/api/v1/impact/prod/orders-db");
    });
  });
});
