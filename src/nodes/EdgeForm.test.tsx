import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { Edge } from "../api/nodes";
import { ordersEditorMe } from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { teams } from "../test/landscape";
import { edgeTypes, emptyPage, incomingPage, ordersApi, outgoingPage1, outgoingPage2, prodGraph, searchNode } from "../test/nodes";

const secretMessage = "This looks like a secret; secrets must not be stored in Architecture E2E";
const staleMessage = "Someone else changed this edge since you opened it.";

const eksProd = searchNode("eks-prod", "EKS prod", "infrastructure", "k8s-cluster");
const ordersDb = searchNode("orders-db", "Orders DB", "infrastructure", "database");
const paymentsApi = searchNode("payments-api", "Payments API", "application", "service");
const prodVpc = searchNode("prod-vpc", "Prod VPC", "network", "vpc");

type Sent = { method: string; path: string; ifMatch: string | null; body: unknown };

/** Outgoing edges in two pages, incoming in one. */
function pagedEdges(url: URL): Reply {
  if (url.searchParams.get("from") === "orders-api") {
    return { body: url.searchParams.get("cursor") === "cursor-2" ? outgoingPage2 : outgoingPage1 };
  }
  return { body: incomingPage };
}

/** GET /nodes: every search node of the requested kind, plus Prod VPC whatever the kind. */
function searchByKind(url: URL): Reply {
  const kind = url.searchParams.get("kind");
  return { body: { items: [...[eksProd, ordersDb, paymentsApi].filter((n) => n.kind === kind), prodVpc], next_cursor: null } };
}

/**
 * Stubs the node page of orders-api in prod as ordersEditorMe with the edge types, the prod graph
 * and the given edge write answers; each write lands in sent.
 */
function stubEdges({
  types = (): Reply => ({ body: edgeTypes }),
  edges = pagedEdges,
  search = searchByKind,
  write = (): Reply => ({ status: 201, body: outgoingPage2.items[0] }),
}: {
  types?: () => Reply | Promise<Reply>;
  edges?: (url: URL) => Reply;
  search?: (url: URL) => Reply | Promise<Reply>;
  write?: (sent: Sent) => Reply;
} = {}) {
  const sent: Sent[] = [];
  const record = async (url: URL, request: Request) => {
    const text = await request.text();
    const s = {
      method: request.method,
      path: url.pathname,
      ifMatch: request.headers.get("If-Match"),
      body: text === "" ? undefined : JSON.parse(text),
    };
    sent.push(s);
    return write(s);
  };
  const fetchMock = stubApi({
    "/api/v1/me": { body: ordersEditorMe },
    "/api/v1/teams": { body: teams },
    "/api/v1/nodes/prod/orders-api": { body: ordersApi },
    "/api/v1/edges": (url, request) => (request.method === "POST" ? record(url, request) : edges(url)),
    "/api/v1/edges/uid-stores": record,
    "/api/v1/edges/uid-runs-on": record,
    "/api/v1/nodes": search,
    "/api/v1/history": { body: emptyPage },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": () => types(),
    "/api/v1/graph": { body: prodGraph },
  });
  return { fetchMock, sent };
}

function renderEdges() {
  window.history.replaceState(null, "", "/nodes/prod/orders-api?tab=edges");
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const urlsOf = (fetchMock: ReturnType<typeof stubApi>, path: string) =>
  requestedUrls(fetchMock).filter((u) => u.pathname === path);

async function openAdd(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Add edge" }));
  return screen.findByRole("form", { name: "Add edge" });
}

/** Opens Add edge, chooses type and picks the option named option after typing q. */
async function chooseTarget(user: ReturnType<typeof userEvent.setup>, type: string, q: string, option: RegExp) {
  const form = await openAdd(user);
  await user.selectOptions(within(form).getByLabelText(/Edge type/), type);
  await user.type(within(form).getByRole("combobox", { name: /Target node/ }), q);
  await user.click(await within(form).findByRole("option", { name: option }));
  return form;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Add edge", () => {
  it("offers only the edge types that start from the node's kind, by name", async () => {
    const user = userEvent.setup();
    stubEdges();
    renderEdges();

    const form = await openAdd(user);
    const select = await within(form).findByLabelText(/Edge type/);
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Choose an edge type",
      "Calls",
      "Runs on",
      "Stores data in",
    ]);
    expect(within(select).queryByRole("option", { name: "Routes via" })).not.toBeInTheDocument();
  });

  it("shows Loading edge types…, then Couldn't load the edge types with Try again", async () => {
    const user = userEvent.setup();
    let reply: (r: Reply) => void = () => {};
    let fail = true;
    stubEdges({
      types: () =>
        fail ? new Promise<Reply>((resolve) => (reply = resolve)) : { body: edgeTypes },
    });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Add edge" }));
    const region = screen.getByRole("region", { name: "Add edge" });
    expect(within(region).getByRole("status")).toHaveTextContent("Loading edge types…");

    reply({ status: 500, body: { title: "Error", status: 500 } });
    const alert = await within(region).findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the edge types");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("form", { name: "Add edge" })).toBeInTheDocument();
  });

  it("says No edge types start from a application node, without Save", async () => {
    const user = userEvent.setup();
    stubEdges({ types: () => ({ body: { ...edgeTypes, edge_types: [edgeTypes.edge_types[3]] } }) });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Add edge" }));
    const region = await screen.findByRole("region", { name: "Add edge" });
    expect(await within(region).findByText("No edge types start from a application node")).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("disables Target node until an edge type is chosen", async () => {
    const user = userEvent.setup();
    stubEdges();
    renderEdges();

    const form = await openAdd(user);
    const target = within(form).getByRole("combobox", { name: /Target node/ });
    expect(target).toBeDisabled();
    expect(target).toHaveAccessibleDescription("Choose an edge type first");
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "runs_on");
    expect(target).toBeEnabled();
  });

  it("searches only prod nodes of the type's target kinds and offers name, id and type", async () => {
    const user = userEvent.setup();
    const { fetchMock } = stubEdges();
    renderEdges();

    const form = await openAdd(user);
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "runs_on");
    const target = within(form).getByRole("combobox", { name: /Target node/ });
    await user.type(target, "prod");

    const listbox = await within(form).findByRole("listbox", { name: "Target nodes" });
    const options = await within(listbox).findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["EKS prodeks-prod · k8s-cluster", "Orders DBorders-db · database"]);
    expect(within(listbox).queryByRole("option", { name: /Prod VPC/ })).not.toBeInTheDocument();
    const searches = urlsOf(fetchMock, "/api/v1/nodes");
    expect(searches.length).toBeGreaterThan(0);
    for (const u of searches) {
      expect(u.searchParams.get("environment")).toBe("prod");
      expect(u.searchParams.get("kind")).toBe("infrastructure");
      expect(u.searchParams.get("limit")).toBe("20");
    }
    expect(searches.at(-1)?.searchParams.get("q")).toBe("prod");

    await user.keyboard("{ArrowDown}{Enter}");
    expect(target).toHaveValue("EKS prod (eks-prod)");
    expect(target).toHaveAttribute("aria-expanded", "false");
  });

  it("shows Searching…, Couldn't search nodes and No matching nodes", async () => {
    const user = userEvent.setup();
    let answer: (url: URL) => Reply | Promise<Reply> = () => new Promise<Reply>(() => {});
    stubEdges({ search: (url) => answer(url) });
    renderEdges();

    const form = await openAdd(user);
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "runs_on");
    const target = within(form).getByRole("combobox", { name: /Target node/ });
    await user.type(target, "a");
    expect(await within(form).findByText("Searching…")).toHaveAttribute("role", "status");

    answer = () => ({ status: 500, body: { title: "Error", status: 500 } });
    await user.type(target, "b");
    expect(await within(form).findByText("Couldn't search nodes")).toBeInTheDocument();

    answer = () => ({ body: emptyPage });
    await user.type(target, "c");
    expect(await within(form).findByText("No matching nodes")).toBeInTheDocument();
  });

  it("clears the target when the new edge type doesn't allow its kind", async () => {
    const user = userEvent.setup();
    stubEdges();
    renderEdges();

    const form = await chooseTarget(user, "runs_on", "eks", /EKS prod/);
    const target = within(form).getByRole("combobox", { name: /Target node/ });
    expect(target).toHaveValue("EKS prod (eks-prod)");
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "stores_data_in");
    expect(target).toHaveValue("EKS prod (eks-prod)");
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "calls");
    expect(target).toHaveValue("");
  });

  it("renders the calls attributes protocol, port and path", async () => {
    const user = userEvent.setup();
    stubEdges();
    renderEdges();

    const form = await openAdd(user);
    await user.selectOptions(within(form).getByLabelText(/Edge type/), "calls");
    expect(within(form).getByLabelText("protocol").tagName).toBe("SELECT");
    expect(within(form).getByLabelText("port")).toHaveAttribute("type", "number");
    expect(within(form).getByLabelText("path")).toHaveAttribute("type", "text");
  });

  it("asks for a type and a target on Save and sends nothing", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdges();
    renderEdges();

    const form = await openAdd(user);
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(within(form).getByLabelText(/Edge type/)).toHaveAccessibleDescription("Choose an edge type");
    expect(within(form).getByLabelText(/Edge type/)).toHaveFocus();
    expect(within(form).getByText("Choose a target node")).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("creates the edge, closes the form and refetches the edges and the graph", async () => {
    const user = userEvent.setup();
    const { fetchMock, sent } = stubEdges();
    renderEdges();

    const form = await chooseTarget(user, "calls", "pay", /Payments API/);
    await user.selectOptions(within(form).getByLabelText("protocol"), "https");
    await user.type(within(form).getByLabelText("port"), "443");
    const edgesBefore = urlsOf(fetchMock, "/api/v1/edges").length;
    const graphBefore = urlsOf(fetchMock, "/api/v1/graph").length;
    await user.click(within(form).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("form", { name: "Add edge" })).not.toBeInTheDocument());
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/api/v1/edges",
        ifMatch: null,
        body: { environment: "prod", type: "calls", from: "orders-api", to: "payments-api", attributes: { protocol: "https", port: 443 } },
      },
    ]);
    await waitFor(() => expect(urlsOf(fetchMock, "/api/v1/edges").length).toBeGreaterThan(edgesBefore));
    await waitFor(() => expect(urlsOf(fetchMock, "/api/v1/graph").length).toBeGreaterThan(graphBefore));
    expect(screen.getByRole("button", { name: "Add edge" })).toHaveFocus();
  });

  it("closes on Cancel without a request and refocuses Add edge", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdges();
    renderEdges();

    const form = await openAdd(user);
    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Add edge" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add edge" })).toHaveFocus();
    expect(sent).toEqual([]);
  });

  it("shows a 422 next to port and in the summary, and a location without a field as text", async () => {
    const user = userEvent.setup();
    stubEdges({
      write: () => ({
        status: 422,
        body: {
          type: "/problems/validation",
          status: 422,
          errors: [
            { location: "body.attributes.port", message: "must be at most 65535", value: 70000 },
            { location: "body.from", message: "no such node" },
          ],
        },
      }),
    });
    renderEdges();

    const form = await chooseTarget(user, "calls", "pay", /Payments API/);
    await user.type(within(form).getByLabelText("port"), "70000");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    const summary = await within(form).findByRole("alert");
    expect(summary).toHaveTextContent("Fix these fields");
    expect(within(summary).getByRole("button", { name: "port: must be at most 65535" })).toBeInTheDocument();
    expect(summary).toHaveTextContent("from: no such node");
    const port = within(form).getByLabelText("port");
    expect(port).toHaveAttribute("aria-invalid", "true");
    expect(port).toHaveAccessibleDescription("must be at most 65535");
  });

  it("shows a secret at path with the fixed copy, never the value", async () => {
    const user = userEvent.setup();
    stubEdges({
      write: () => ({
        status: 422,
        body: {
          type: "/problems/secret-detected",
          status: 422,
          errors: [{ location: "body.attributes.path", message: "secret in path" }],
        },
      }),
    });
    renderEdges();

    const form = await chooseTarget(user, "calls", "pay", /Payments API/);
    await user.type(within(form).getByLabelText("path"), "/x?token=hunter2");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    const summary = await within(form).findByRole("alert");
    expect(summary).toHaveTextContent(`path: ${secretMessage}`);
    expect(summary).not.toHaveTextContent("hunter2");
    expect(summary).not.toHaveTextContent("secret in path");
    expect(within(form).getByLabelText("path")).toHaveAccessibleDescription(secretMessage);
  });

  it("shows a 409 as This edge already exists at Target node", async () => {
    const user = userEvent.setup();
    stubEdges({ write: () => ({ status: 409, body: { type: "/problems/conflict", status: 409, detail: "duplicate" } }) });
    renderEdges();

    const form = await chooseTarget(user, "runs_on", "eks", /EKS prod/);
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent("Target node: This edge already exists");
    expect(within(form).getByRole("combobox", { name: /Target node/ })).toHaveAccessibleDescription(
      "This edge already exists",
    );
  });

  it.each([
    [403, "You may only change the orders team's edges", "You may only change the orders team's edges"],
    [403, undefined, "You can't change this node's edges"],
    [500, "db down", "Couldn't add the edge"],
  ])("shows a %s with detail %s as %s", async (status, detail, message) => {
    const user = userEvent.setup();
    stubEdges({ write: () => ({ status, body: { title: "Error", status, detail } }) });
    renderEdges();

    const form = await chooseTarget(user, "runs_on", "eks", /EKS prod/);
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/db down/)).not.toBeInTheDocument();
  });
});

/** The outgoing stores_data_in edge, with an attribute its type doesn't declare. */
const storesEdge: Edge = {
  ...(outgoingPage1.items[0] as Edge),
  attributes: { protocol: "postgres", port: 5432, legacy: "keep-me" },
  version: 3,
};

/** Outgoing: storesEdge (at version) and runs_on; incoming as usual. */
function editableEdges(version: () => number, port = () => 5432) {
  return (url: URL): Reply =>
    url.searchParams.get("from") === "orders-api"
      ? {
          body: {
            items: [{ ...storesEdge, version: version(), attributes: { ...storesEdge.attributes, port: port() } }, outgoingPage2.items[0]],
            next_cursor: null,
          },
        }
      : { body: incomingPage };
}

describe("Edit edge", () => {
  it("shows type and target read-only and patches the attributes with If-Match, keeping undeclared ones", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdges({
      edges: editableEdges(() => 3),
      write: () => ({ body: storesEdge }),
    });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Edit Stores data in edge to Orders DB" }));
    const form = await screen.findByRole("form", { name: "Edit Stores data in edge to Orders DB" });
    expect(within(form).getByLabelText("Edge type")).toHaveAttribute("readonly");
    expect(within(form).getByLabelText("Edge type")).toHaveValue("Stores data in");
    expect(within(form).getByLabelText("Target node")).toHaveAttribute("readonly");
    expect(within(form).getByLabelText("Target node")).toHaveValue("Orders DB (orders-db)");
    expect(within(form).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(form).getByLabelText("protocol")).toHaveValue("postgres");
    const port = within(form).getByLabelText("port");
    expect(port).toHaveValue(5432);

    await user.clear(port);
    await user.type(port, "5433");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(sent).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/edges/uid-stores",
        ifMatch: '"3"',
        body: { attributes: { legacy: "keep-me", protocol: "postgres", port: 5433 } },
      },
    ]);
  });

  it("opens one edge form at a time", async () => {
    const user = userEvent.setup();
    stubEdges();
    renderEdges();

    await openAdd(user);
    await user.click(screen.getByRole("button", { name: "Edit Runs on edge to EKS prod" }));
    expect(await screen.findByRole("form", { name: "Edit Runs on edge to EKS prod" })).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Add edge" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("form")).toHaveLength(1);
  });

  it("on a 412 shows the stale alert, whose Reload reopens the form with the newer edge", async () => {
    const user = userEvent.setup();
    let version = 3;
    const { fetchMock, sent } = stubEdges({
      edges: editableEdges(
        () => version,
        () => (version === 3 ? 5432 : 6000),
      ),
      write: () => {
        version = 4;
        return { status: 412, body: { type: "/problems/stale", status: 412, detail: "stale" } };
      },
    });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Edit Stores data in edge to Orders DB" }));
    const form = await screen.findByRole("form", { name: "Edit Stores data in edge to Orders DB" });
    await user.clear(within(form).getByLabelText("port"));
    await user.type(within(form).getByLabelText("port"), "1");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(staleMessage);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    const before = urlsOf(fetchMock, "/api/v1/edges").length;

    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    const reopened = await screen.findByRole("form", { name: "Edit Stores data in edge to Orders DB" });
    expect(within(reopened).getByLabelText("port")).toHaveValue(6000);
    expect(within(reopened).getByLabelText("protocol")).toHaveValue("postgres");
    expect(screen.queryByText(staleMessage)).not.toBeInTheDocument();
    expect(urlsOf(fetchMock, "/api/v1/edges").length).toBeGreaterThan(before);

    await user.click(within(reopened).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.ifMatch).toBe('"4"');
  });

  it.each([
    [403, "You may only change the orders team's edges", "You may only change the orders team's edges"],
    [500, undefined, "Couldn't save the edge"],
  ])("shows a %s with detail %s as %s", async (status, detail, message) => {
    const user = userEvent.setup();
    stubEdges({ write: () => ({ status, body: { title: "Error", status, detail } }) });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Edit Runs on edge to EKS prod" }));
    const form = await screen.findByRole("form", { name: "Edit Runs on edge to EKS prod" });
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(message);
  });
});

describe("Delete edge", () => {
  it("confirms in the page, focusing Cancel; Escape closes without a request and refocuses Delete", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm");
    const { sent } = stubEdges();
    renderEdges();

    const opener = await screen.findByRole("button", { name: "Delete Runs on edge to EKS prod" });
    await user.click(opener);
    const dialog = await screen.findByRole("alertdialog", { name: "Delete the Runs on edge to EKS prod?" });
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();

    await user.click(opener);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(sent).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("deletes with If-Match, refetches the edges and focuses Add edge", async () => {
    const user = userEvent.setup();
    const { fetchMock, sent } = stubEdges({ write: () => ({ status: 204, body: null }) });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Delete Runs on edge to EKS prod" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete the Runs on edge to EKS prod?" });
    const before = urlsOf(fetchMock, "/api/v1/edges").length;
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(sent).toEqual([{ method: "DELETE", path: "/api/v1/edges/uid-runs-on", ifMatch: '"1"', body: undefined }]);
    expect(screen.getByRole("button", { name: "Add edge" })).toHaveFocus();
    await waitFor(() => expect(urlsOf(fetchMock, "/api/v1/edges").length).toBeGreaterThan(before));
  });

  it("names the type by its id until the types load", async () => {
    const user = userEvent.setup();
    stubEdges({ types: () => new Promise<Reply>(() => {}) });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Delete runs_on edge to EKS prod" }));
    expect(await screen.findByRole("alertdialog", { name: "Delete the runs_on edge to EKS prod?" })).toBeInTheDocument();
  });

  it("on a 412 closes the dialog and shows the stale alert, whose Reload refetches the edges", async () => {
    const user = userEvent.setup();
    const { fetchMock } = stubEdges({
      write: () => ({ status: 412, body: { type: "/problems/stale", status: 412, detail: "stale" } }),
    });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Delete Runs on edge to EKS prod" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(staleMessage);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    const before = urlsOf(fetchMock, "/api/v1/edges").length;
    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(screen.queryByText(staleMessage)).not.toBeInTheDocument());
    expect(urlsOf(fetchMock, "/api/v1/edges").length).toBeGreaterThan(before);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it.each([
    [403, "You may only change the orders team's edges", "You may only change the orders team's edges"],
    [403, undefined, "You can't delete this edge"],
    [500, "db down", "Couldn't delete the edge"],
  ])("shows a %s with detail %s as %s", async (status, detail, message) => {
    const user = userEvent.setup();
    stubEdges({ write: () => ({ status, body: { title: "Error", status, detail } }) });
    renderEdges();

    await user.click(await screen.findByRole("button", { name: "Delete Runs on edge to EKS prod" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/db down/)).not.toBeInTheDocument();
  });
});

describe("edge writes", () => {
  const keys = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.map((args) => (args[0] as { queryKey?: unknown[] } | undefined)?.queryKey);
  const expected = [
    ["edges", "prod"],
    ["graph", "prod"],
    ["nodes", "neighbourhood", "prod"],
    ["history", "prod"],
  ];

  it("invalidates the edges, graph, neighbourhood and history of the environment after create, update and delete", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    let status = 201;
    stubEdges({ write: () => (status === 204 ? { status, body: null } : { status, body: outgoingPage2.items[0] }) });
    renderEdges();

    const form = await chooseTarget(user, "runs_on", "eks", /EKS prod/);
    await user.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(keys(spy)).toEqual(expect.arrayContaining(expected)));

    spy.mockClear();
    status = 200;
    await user.click(screen.getByRole("button", { name: "Edit Runs on edge to EKS prod" }));
    await user.click(within(await screen.findByRole("form")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(keys(spy)).toEqual(expect.arrayContaining(expected)));

    spy.mockClear();
    status = 204;
    await user.click(screen.getByRole("button", { name: "Delete Runs on edge to EKS prod" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(keys(spy)).toEqual(expect.arrayContaining(expected)));
  });
});
