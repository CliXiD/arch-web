import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import type { Node } from "../api/nodes";
import { adminMe, ordersEditorMe, viewerMe } from "../test/changes";
import { fakeAuthClient, type Reply, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { teams } from "../test/landscape";
import { emptyPage, formTypes, ordersApi } from "../test/nodes";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const secretMessage = "This looks like a secret; secrets must not be stored in Architecture E2E";
const yamlMessage = "This node is managed by YAML; your change will be overwritten by the next push.";
const staleMessage = "Someone else changed this node since you opened it.";

/** /teams with orders, so its name shows. */
const ordersTeams = {
  items: [...teams.items, { id: "orders", name: "Orders team", created_at: "2026-01-01T00:00:00Z" }],
};

/** orders-api with an object attribute the form skips and one its type has no field for. */
const node: Node = { ...ordersApi, attributes: { ...ordersApi.attributes, settings: { retries: 3 }, region: "eu" } };

const stale: Reply = {
  status: 412,
  body: { type: "/problems/stale", title: "Precondition Failed", status: 412, detail: "If-Match is not the current version" },
};

type Sent = { method: string; ifMatch: string | null; body: unknown };

/**
 * Stubs the form's reads and orders-api in prod: GET answers get(), PATCH answers patch(body) and
 * DELETE answers remove(). Every PATCH and DELETE lands in sent.
 */
function stubEdit({
  me = ordersEditorMe,
  get = () => ({ body: node }),
  patch = (body) => ({ body: { ...node, ...(body as object), version: node.version + 1 } }),
  remove = () => ({ status: 204, body: null }),
}: {
  me?: unknown;
  get?: () => Reply | Promise<Reply>;
  patch?: (body: unknown) => Reply;
  remove?: () => Reply;
} = {}) {
  const sent: Sent[] = [];
  const fetchMock = stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: formTypes },
    "/api/v1/teams": { body: ordersTeams },
    "/api/v1/nodes/prod/orders-api": async (_url, request) => {
      if (request.method === "GET") return get();
      const body = request.method === "PATCH" ? await request.json() : undefined;
      sent.push({ method: request.method, ifMatch: request.headers.get("If-Match"), body });
      return request.method === "PATCH" ? patch(body) : remove();
    },
    "/api/v1/edges": { body: emptyPage },
    "/api/v1/history": { body: emptyPage },
    "/api/v1/graph": { body: { environment: "prod", nodes: [], edges: [] } },
  });
  return { fetchMock, sent };
}

const field = (role: string, name: string) => screen.getByRole(role, { name });

describe("edit node page", () => {
  it("shows the node's values, with environment, type and id read-only", async () => {
    stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    expect(await screen.findByRole("heading", { name: "Edit Orders API" })).toBeInTheDocument();
    for (const [name, value] of [
      ["Environment", "prod"],
      ["Type", "Service"],
      ["Id", "orders-api"],
    ] as const) {
      expect(field("textbox", name)).toHaveAttribute("readonly");
      expect(field("textbox", name)).toHaveValue(value);
    }
    expect(screen.queryByRole("combobox", { name: "Environment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Type" })).not.toBeInTheDocument();

    expect(field("textbox", "Name")).toHaveValue("Orders API");
    expect(field("textbox", "Description")).toHaveValue("Takes and tracks customer orders.");
    await waitFor(() => expect(field("combobox", "Owner")).toHaveValue("orders"));
    expect(within(field("list", "Tags values")).getAllByRole("listitem").map((li) => li.firstChild?.textContent)).toEqual([
      "payments",
      "tier-1",
    ]);
    expect(field("textbox", "runtime")).toHaveValue("go");
    expect(field("spinbutton", "port")).toHaveValue(443);
    expect(field("combobox", "lifecycle")).toHaveValue("retired");
    expect(field("combobox", "criticality")).toHaveValue("high");
    expect(field("combobox", "protocol")).toHaveValue("");
    expect(field("checkbox", "public")).not.toBeChecked();
  });

  it("shows the type's id when the type is unknown, and the YAML warning only for a YAML node", async () => {
    stubEdit({ get: () => ({ body: { ...node, type: "gateway", source: "ui" } }) });
    renderAt("/nodes/prod/orders-api/edit");

    expect(await screen.findByRole("textbox", { name: "Type" })).toHaveValue("gateway");
    expect(screen.queryByText(yamlMessage)).not.toBeInTheDocument();
  });

  it("warns that a YAML node's change will be overwritten", async () => {
    stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    expect(await screen.findByText(yamlMessage)).toBeInTheDocument();
  });

  it("lists every team as owners for an admin", async () => {
    stubEdit({ me: adminMe });
    renderAt("/nodes/prod/orders-api/edit");

    const owner = await screen.findByRole("combobox", { name: "Owner" });
    await waitFor(() =>
      expect(within(owner).getAllByRole("option").map((o) => o.textContent)).toEqual([
        "Choose a team",
        "Shop team",
        "Platform team",
        "Orders team",
      ]),
    );
    expect(owner).toHaveValue("orders");
  });

  it("saves with PATCH and If-Match, sending unrendered attributes back unchanged, then opens the node", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    const name = await screen.findByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Orders API v2");
    await user.click(field("button", "Save"));

    await waitFor(() => expect(window.location.pathname).toBe("/nodes/prod/orders-api"));
    expect(sent).toEqual([
      {
        method: "PATCH",
        ifMatch: '"4"',
        body: {
          name: "Orders API v2",
          description: "Takes and tracks customer orders.",
          owner: "orders",
          tags: ["payments", "tier-1"],
          attributes: {
            criticality: "high",
            lifecycle: "retired",
            port: 443,
            runtime: "go",
            public: false,
            settings: { retries: 3 },
            region: "eu",
          },
        },
      },
    ]);
  });

  it("clears the description and tags, and adds a typed tag on Save", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    await user.clear(await screen.findByRole("textbox", { name: "Description" }));
    await user.click(field("button", "Remove payments"));
    await user.click(field("button", "Remove tier-1"));
    await user.type(field("textbox", "Tags"), "core");
    await user.click(field("button", "Save"));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toMatchObject({ description: "", tags: ["core"] });
  });

  it("shows Someone else changed this node on a 412, and Reload resets the form to the newer node", async () => {
    const user = userEvent.setup();
    let version = 4;
    const { fetchMock, sent } = stubEdit({
      get: () => ({ body: version === 4 ? node : { ...node, name: "Orders service", version: 5 } }),
      patch: () => {
        if (version === 4) {
          version = 5;
          return stale;
        }
        return { body: { ...node, version: 6 } };
      },
    });
    renderAt("/nodes/prod/orders-api/edit");

    const name = await screen.findByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "My unsaved name");
    await user.click(field("button", "Save"));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(staleMessage);
    expect(screen.queryByText("Couldn't save the node")).not.toBeInTheDocument();
    const gets = () =>
      fetchMock.mock.calls.filter(([input]) => {
        const request = input as Request;
        return request.method === "GET" && new URL(request.url).pathname === "/api/v1/nodes/prod/orders-api";
      }).length;
    const before = gets();

    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(field("textbox", "Name")).toHaveValue("Orders service"));
    expect(gets()).toBe(before + 1);
    expect(screen.queryByText(staleMessage)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Edit Orders service" })).toBeInTheDocument();

    await user.click(field("button", "Save"));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]?.ifMatch).toBe('"4"');
    expect(sent[1]?.ifMatch).toBe('"5"');
    expect(sent[1]?.body).toMatchObject({ name: "Orders service" });
  });

  it("shows a 422's field message and the Fix these fields summary, and a secret with fixed copy", async () => {
    const user = userEvent.setup();
    let secret = false;
    stubEdit({
      patch: () => ({
        status: 422,
        body: {
          type: secret ? "/problems/secret-detected" : "about:blank",
          title: "Unprocessable Entity",
          status: 422,
          errors: [{ location: secret ? "body.attributes.runtime" : "body.name", message: "expected length <= 200", value: "x" }],
        },
      }),
    });
    renderAt("/nodes/prod/orders-api/edit");

    await user.click(await screen.findByRole("button", { name: "Save" }));
    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("Fix these fields");
    expect(within(summary).getByRole("button", { name: "Name: expected length <= 200" })).toBeInTheDocument();
    expect(field("textbox", "Name")).toHaveAccessibleDescription("expected length <= 200");

    secret = true;
    await user.click(field("button", "Save"));
    await waitFor(() => expect(field("textbox", "runtime")).toHaveAccessibleDescription(secretMessage));
  });

  it("shows a 403's detail, or You can't edit this node without one", async () => {
    const user = userEvent.setup();
    let detail: string | undefined = "You may not move a node to team shop";
    stubEdit({ patch: () => ({ status: 403, body: { title: "Forbidden", status: 403, detail } }) });
    renderAt("/nodes/prod/orders-api/edit");

    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You may not move a node to team shop");

    detail = undefined;
    await user.click(field("button", "Save"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("You can't edit this node"));
  });

  it("shows Couldn't save the node on a 500, without the problem's detail", async () => {
    const user = userEvent.setup();
    stubEdit({ patch: () => ({ status: 500, body: { title: "Internal Server Error", status: 500, detail: "db down" } }) });
    renderAt("/nodes/prod/orders-api/edit");

    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save the node");
    expect(screen.queryByText(/db down/)).not.toBeInTheDocument();
  });

  it("disables Save while saving", async () => {
    const user = userEvent.setup();
    stubEdit({ patch: () => new Promise<never>(() => {}) as never });
    renderAt("/nodes/prod/orders-api/edit");

    await user.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(field("button", "Save")).toBeDisabled());
  });

  it.each([
    ["a viewer", viewerMe],
    ["an editor of another team", { ...ordersEditorMe, teams: ["shop"] }],
  ])("tells %s they can't edit the node, without a form", async (_who, me) => {
    stubEdit({ me });
    renderAt("/nodes/prod/orders-api/edit");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You can't edit this node. Owned by Orders team");
    // Boxed like the page's other alerts.
    expect(alert).toHaveClass("rounded-md", "border-red-700", "bg-red-50");
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  });

  it("shows Node <env>/<id> not found for an unknown node", async () => {
    stubEdit({ get: () => ({ status: 404, body: { type: "/problems/not-found", title: "Not Found", status: 404 } }) });
    renderAt("/nodes/prod/orders-api/edit");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Node prod/orders-api not found");
    expect(within(alert).getByRole("link", { name: "Go to the landscape" })).toHaveAttribute("href", "/");
  });

  it("shows Loading the form… and then Couldn't load the form, whose Try again refetches the node", async () => {
    let answer: (reply: Reply) => void = () => {};
    let calls = 0;
    stubEdit({
      get: () => (calls++ === 0 ? new Promise<Reply>((resolve) => (answer = resolve)) : { body: node }),
    });
    renderAt("/nodes/prod/orders-api/edit");

    expect(await screen.findByText("Loading the form…")).toHaveAttribute("role", "status");
    answer({ status: 500, body: { title: "Internal Server Error", status: 500 } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the form");
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue("Orders API");
  });

  it("renders nothing of the page while /me fails", async () => {
    stubApi({
      "/api/v1/me": { status: 500, body: { title: "Internal Server Error", status: 500 } },
      "/api/v1/nodes/prod/orders-api": { body: node },
    });
    renderAt("/nodes/prod/orders-api/edit");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();
  });

  it("Cancel sends nothing and opens the node page when the edit page was opened directly", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(window.location.pathname).toBe("/nodes/prod/orders-api"));
    expect(sent).toEqual([]);
  });

  it("Cancel goes back when the edit page was opened from the node page", async () => {
    const user = userEvent.setup();
    stubEdit();
    renderAt("/nodes/prod/orders-api?tab=history");

    await user.click(await screen.findByRole("link", { name: "Edit" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(window.location.search).toBe("?tab=history"));
    expect(window.location.pathname).toBe("/nodes/prod/orders-api");
  });

  it("deletes the node from the edit page and opens the landscape with a deleted status", async () => {
    const user = userEvent.setup();
    const { sent } = stubEdit();
    renderAt("/nodes/prod/orders-api/edit");

    await screen.findByRole("heading", { name: "Edit Orders API" });
    await user.click(field("button", "Delete"));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Orders API? This also removes 0 edges." });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Orders API was deleted");
    expect(window.location.pathname + window.location.search).toBe("/?env=prod");
    expect(sent).toEqual([{ method: "DELETE", ifMatch: '"4"', body: undefined }]);
  });

  it("shows the stale alert when Delete answers 412, and Reload resets the form", async () => {
    const user = userEvent.setup();
    let version = 4;
    stubEdit({
      get: () => ({ body: version === 4 ? node : { ...node, name: "Orders service", version: 5 } }),
      remove: () => {
        version = 5;
        return stale;
      },
    });
    renderAt("/nodes/prod/orders-api/edit");

    const name = await screen.findByRole("textbox", { name: "Name" });
    await user.type(name, " draft");
    await user.click(field("button", "Delete"));
    const dialog = await screen.findByRole("alertdialog", { name: /This also removes 0 edges/ });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(staleMessage);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(field("textbox", "Name")).toHaveValue("Orders service"));
    expect(screen.queryByText(staleMessage)).not.toBeInTheDocument();
  });
});
