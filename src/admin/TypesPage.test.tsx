import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminTypes } from "../test/admin";
import { adminMe } from "../test/changes";
import { fakeAuthClient, type Reply, stubApi, testConfig, testUser } from "../test/fakeAuth";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const lockMessage = "Built-in types can't lose or rename attributes";
const lifecycle = { type: "string", enum: ["planned", "active", "deprecated", "retired"] };
const criticality = { type: "string", enum: ["critical", "high", "medium", "low"] };

type Write = { method: string; path: string; body: unknown };

const writePaths = [
  "/api/v1/admin/types/node-types",
  "/api/v1/admin/types/edge-types",
  ...["service", "database", "cache", "vpc", "message-broker"].map((id) => `/api/v1/admin/types/node-types/${id}`),
  ...["calls", "mirrors_to", "replicates_to"].map((id) => `/api/v1/admin/types/edge-types/${id}`),
];

/**
 * Stubs /me as an admin, GET /types with list, and every type write with write (a 204 for DELETE,
 * otherwise a 200 echoing the body). Returns the mock and the writes received, in order.
 */
function stubTypes(list: () => Reply = () => ({ body: adminTypes }), write?: (w: Write) => Reply) {
  const writes: Write[] = [];
  const onWrite = async (url: URL, request: Request): Promise<Reply> => {
    const text = await request.text();
    const w = { method: request.method, path: url.pathname, body: text ? JSON.parse(text) : undefined };
    writes.push(w);
    if (write) return write(w);
    return w.method === "DELETE" ? { status: 204, body: null } : { status: 200, body: w.body };
  };
  const fetchMock = stubApi({
    "/api/v1/me": { body: adminMe },
    "/api/v1/types": () => list(),
    ...Object.fromEntries(writePaths.map((p) => [p, onWrite])),
  });
  return { fetchMock, writes };
}

const typeGets = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([input]) => {
    const request = input instanceof Request ? input : new Request(String(input));
    return request.method === "GET" && new URL(request.url).pathname === "/api/v1/types";
  }).length;

const problem = (status: number, body: Record<string, unknown>): Reply => ({
  status,
  body: { title: "Error", status, ...body },
});

const row = (name: string) => screen.getByRole("cell", { name }).closest("tr")!;
const attribute = (form: HTMLElement, n: number) => within(form).getByRole("group", { name: `Attribute ${n}` });
const pair = (form: HTMLElement, n: number) => within(form).getByRole("group", { name: `Pair ${n}` });

async function openForm(user: UserEvent, button: string, form: string) {
  await user.click(await screen.findByRole("button", { name: button }));
  return screen.getByRole("form", { name: form });
}

/** Adds an attribute row with the name (and type); returns the row's group. */
async function addAttribute(user: UserEvent, form: HTMLElement, name: string, type?: string) {
  await user.click(within(form).getByRole("button", { name: "Add attribute" }));
  const group = within(form).getAllByRole("group", { name: /^Attribute \d+$/ }).at(-1)!;
  await user.type(within(group).getByRole("textbox", { name: "Field name" }), name);
  if (type) await user.selectOptions(within(group).getByRole("combobox", { name: "Data type" }), type);
  return group;
}

describe("types page", () => {
  it("lists the node types by kind and the edge types, sorted by name, with badge and attribute count", async () => {
    stubTypes();
    renderAt("/admin/types");

    expect(await screen.findByRole("heading", { name: "Types" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Node types" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("table").map((t) => t.getAttribute("aria-labelledby") && document.getElementById(t.getAttribute("aria-labelledby")!)?.textContent),
    ).toEqual(["Application", "Infrastructure", "Network", "Edge types"]);

    const infra = screen.getByRole("table", { name: "Infrastructure" });
    expect(
      within(infra)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Name", "Id", "Built-in", "Attributes", "Actions"]);
    const cells = (table: HTMLElement) =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => within(r).getAllByRole("cell").slice(0, 4).map((c) => c.textContent));
    expect(cells(infra)).toEqual([
      ["Cache", "cache", "", "0"],
      ["Database", "database", "Built-in", "2"],
    ]);
    expect(cells(screen.getByRole("table", { name: "Application" }))).toEqual([["Service", "service", "Built-in", "2"]]);
    expect(cells(screen.getByRole("table", { name: "Edge types" }))).toEqual([
      ["Calls", "calls", "Built-in", "3"],
      ["Mirrors to", "mirrors_to", "", "0"],
    ]);
    expect(screen.queryByRole("heading", { name: "External" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Team" })).not.toBeInTheDocument();
  });

  it("shows Loading types… while loading", async () => {
    stubTypes(() => new Promise<Reply>(() => {}) as unknown as Reply);
    renderAt("/admin/types");

    expect(await screen.findByText("Loading types…")).toHaveAttribute("role", "status");
  });

  it("shows No types yet when both lists are empty, with the Add buttons", async () => {
    stubTypes(() => ({ body: { node_types: [], edge_types: [] } }));
    renderAt("/admin/types");

    expect(await screen.findByText("No types yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a node type" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add an edge type" })).toBeInTheDocument();
  });

  it("shows Couldn't load types on an error, whose Try again refetches", async () => {
    let calls = 0;
    stubTypes(() => (calls++ === 0 ? problem(500, {}) : { body: adminTypes }));
    renderAt("/admin/types");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load types");
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table", { name: "Edge types" })).toBeInTheDocument();
  });

  describe("create", () => {
    it("sends the message broker node type with every data type, then closes and refreshes", async () => {
      const user = userEvent.setup();
      const { fetchMock, writes } = stubTypes(undefined, (w) => ({ status: 201, body: { ...(w.body as object), builtin: false } }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "message-broker");
      await user.selectOptions(within(form).getByRole("combobox", { name: "Kind" }), "Infrastructure");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Message broker");
      const protocol = await addAttribute(user, form, "protocol");
      await user.type(within(protocol).getByRole("textbox", { name: "Enum values" }), "amqp{Enter}kafka{Enter}");
      await user.click(within(protocol).getByRole("checkbox", { name: "Required" }));
      const port = await addAttribute(user, form, "port", "Number");
      await user.type(within(port).getByRole("textbox", { name: "Minimum" }), "1");
      await user.type(within(port).getByRole("textbox", { name: "Maximum" }), "65535");
      await addAttribute(user, form, "managed", "Boolean");
      await addAttribute(user, form, "hosts", "List of strings");
      const before = typeGets(fetchMock);
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.method).toBe("POST");
      expect(writes[0]?.path).toBe("/api/v1/admin/types/node-types");
      expect(JSON.stringify(writes[0]?.body)).toBe(
        '{"id":"message-broker","kind":"infrastructure","name":"Message broker","attributes_schema":{"type":"object","properties":{"protocol":{"type":"string","enum":["amqp","kafka"]},"port":{"type":"number","minimum":1,"maximum":65535},"managed":{"type":"boolean"},"hosts":{"type":"array","items":{"type":"string"}}},"required":["protocol"]}}',
      );
      await waitFor(() => expect(screen.queryByRole("form", { name: "Add a node type" })).not.toBeInTheDocument());
      await waitFor(() => expect(typeGets(fetchMock)).toBeGreaterThan(before));
    });

    it("adds the lifecycle and criticality presets in their fixed shape, optional only", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes(undefined, (w) => ({ status: 201, body: w.body }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "batch");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Batch");
      await user.click(within(form).getByRole("button", { name: "Add lifecycle" }));
      await user.click(within(form).getByRole("button", { name: "Add criticality" }));
      expect(within(form).getByRole("button", { name: "Add lifecycle" })).toBeDisabled();
      expect(within(form).getByRole("button", { name: "Add criticality" })).toBeDisabled();
      const first = attribute(form, 1);
      expect(within(first).getByRole("checkbox", { name: "Required" })).toBeDisabled();
      expect(within(first).getByText("Values: Planned, Active, Deprecated, Retired")).toBeInTheDocument();
      expect(within(first).queryByRole("textbox", { name: "Field name" })).not.toBeInTheDocument();
      expect(within(attribute(form, 2)).getByRole("checkbox", { name: "Required" })).toBeDisabled();
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]?.body).toEqual({
        id: "batch",
        kind: "application",
        name: "Batch",
        attributes_schema: { type: "object", properties: { lifecycle, criticality } },
      });
    });

    it("sends an edge type with its allowed pair and an empty schema", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes(undefined, (w) => ({ status: 201, body: w.body }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add an edge type", "Add an edge type");
      const first = pair(form, 1);
      expect(within(first).getByRole("combobox", { name: "From kind" })).toHaveDisplayValue("Application");
      expect(within(first).getByRole("combobox", { name: "To kind" })).toHaveDisplayValue("Application");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "replicates_to");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Replicates to");
      await user.selectOptions(within(first).getByRole("combobox", { name: "From kind" }), "Infrastructure");
      await user.selectOptions(within(first).getByRole("combobox", { name: "To kind" }), "Infrastructure");
      await user.click(within(form).getByRole("button", { name: "Create edge type" }));

      await waitFor(() => expect(writes).toHaveLength(1));
      expect(writes[0]).toEqual({
        method: "POST",
        path: "/api/v1/admin/types/edge-types",
        body: {
          id: "replicates_to",
          name: "Replicates to",
          attributes_schema: { type: "object", properties: {} },
          allowed: [{ from: "infrastructure", to: "infrastructure" }],
        },
      });
    });

    it("checks the edge type id as typed and sends nothing for an invalid one", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Add an edge type", "Add an edge type");
      const id = within(form).getByRole("textbox", { name: "Id" });
      await user.type(id, "Replicates-To");
      expect(id).toHaveAttribute("aria-invalid", "true");
      expect(id).toHaveAccessibleDescription("Use 2–63 lowercase letters, digits or underscores, starting with a letter");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Replicates to");
      await user.click(within(form).getByRole("button", { name: "Create edge type" }));
      expect(writes).toEqual([]);
    });

    it("checks the node type id, the name and the pairs before sending", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      let form = await openForm(user, "Add a node type", "Add a node type");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));
      expect(within(form).getByRole("textbox", { name: "Id" })).toHaveAccessibleDescription(
        "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit",
      );
      expect(within(form).getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Enter a name");

      form = await openForm(user, "Add an edge type", "Add an edge type");
      await user.click(within(form).getByRole("button", { name: "Add pair" }));
      expect(within(form).getByRole("group", { name: "Allowed pairs" })).toHaveAccessibleDescription("Each pair must be different");
      for (const b of within(form).getAllByRole("button", { name: "Remove pair" })) await user.click(b);
      expect(within(form).getByRole("group", { name: "Allowed pairs" })).toHaveAccessibleDescription("Add at least one pair");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "links");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Links");
      await user.click(within(form).getByRole("button", { name: "Create edge type" }));
      expect(writes).toEqual([]);
    });

    it("checks the attributes before sending", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "batch");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Batch");
      await user.click(within(form).getByRole("button", { name: "Add attribute" }));
      const dupA = await addAttribute(user, form, "size", "Number");
      const dupB = await addAttribute(user, form, "size");
      const reserved = await addAttribute(user, form, "lifecycle");
      const range = await addAttribute(user, form, "port", "Number");
      await user.type(within(range).getByRole("textbox", { name: "Minimum" }), "10");
      await user.type(within(range).getByRole("textbox", { name: "Maximum" }), "1");
      await user.type(within(dupA).getByRole("textbox", { name: "Enum values" }), "x{Enter}");
      await user.type(within(dupA).getByRole("textbox", { name: "Maximum" }), "y");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      expect(within(attribute(form, 1)).getByRole("textbox", { name: "Field name" })).toHaveAccessibleDescription("Enter a field name");
      expect(within(dupA).getByRole("textbox", { name: "Field name" })).toHaveAccessibleDescription("Each field name must be unique");
      expect(within(dupB).getByRole("textbox", { name: "Field name" })).toHaveAccessibleDescription("Each field name must be unique");
      expect(within(reserved).getByRole("textbox", { name: "Field name" })).toHaveAccessibleDescription(
        "Use the lifecycle preset for this field",
      );
      expect(within(dupA).getByRole("textbox", { name: "Enum values" })).toHaveAccessibleDescription("Enter a number");
      expect(within(dupA).getByRole("textbox", { name: "Maximum" })).toHaveAccessibleDescription("Enter a number");
      expect(within(range).getByRole("textbox", { name: "Minimum" })).toHaveAccessibleDescription("Minimum must not be above maximum");
      expect(writes).toEqual([]);
    });

    it("shows A node type with id <id> already exists under Id on a 409 without count", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/conflict" }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      const id = within(form).getByRole("textbox", { name: "Id" });
      await user.type(id, "cache");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Cache");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      await waitFor(() => expect(id).toHaveAccessibleDescription("A node type with id cache already exists"));
      await user.type(id, "2");
      expect(id).not.toHaveAccessibleDescription();
    });

    it("shows An edge type with id <id> already exists under Id", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/conflict" }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add an edge type", "Add an edge type");
      const id = within(form).getByRole("textbox", { name: "Id" });
      await user.type(id, "calls");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Calls");
      await user.click(within(form).getByRole("button", { name: "Create edge type" }));

      await waitFor(() => expect(id).toHaveAccessibleDescription("An edge type with id calls already exists"));
    });

    it("shows a 422's messages under Name and under the row named in the location", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () =>
        problem(422, {
          type: "/problems/secret-detected",
          errors: [
            { location: "body.attributes_schema.properties.api_key", message: "looks like a secret" },
            { location: "body.name", message: "expected length >= 1" },
          ],
        }),
      );
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "vault");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Vault");
      const apiKey = await addAttribute(user, form, "api_key");
      const other = await addAttribute(user, form, "url");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      await waitFor(() => expect(within(form).getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("expected length >= 1"));
      expect(within(apiKey).getByRole("textbox", { name: "Field name" })).toHaveAccessibleDescription("looks like a secret");
      expect(within(other).getByRole("textbox", { name: "Field name" })).not.toHaveAccessibleDescription();
      expect(within(form).queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows schema-level, kind and unknown 422 locations where they belong", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () =>
        problem(422, {
          errors: [
            { location: "body.attributes_schema.required", message: "names an undeclared property" },
            { location: "body.kind", message: "unexpected kind" },
            { location: "body.extra", message: "unexpected property" },
          ],
        }),
      );
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "vault");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Vault");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      const section = within(form).getByRole("region", { name: "Attributes" });
      expect(await within(section).findByRole("alert")).toHaveTextContent("names an undeclared property");
      expect(within(form).getByRole("combobox", { name: "Kind" })).toHaveAccessibleDescription("unexpected kind");
      expect(within(form).getAllByRole("alert")[0]).toHaveTextContent("unexpected property");
    });

    it("shows allowed-pair 422s under Allowed pairs", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(422, { errors: [{ location: "body.allowed[0].from", message: "bad kind" }] }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add an edge type", "Add an edge type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "links");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Links");
      await user.click(within(form).getByRole("button", { name: "Create edge type" }));

      await waitFor(() => expect(within(form).getByRole("group", { name: "Allowed pairs" })).toHaveAccessibleDescription("bad kind"));
    });

    it("shows Couldn't create the type on another failure, and Cancel closes the form", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes(undefined, () => problem(500, {}));
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "vault");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Vault");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Couldn't create the type");
      await user.click(within(form).getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("form")).not.toBeInTheDocument();
      expect(writes).toHaveLength(1);
    });
  });

  describe("edit", () => {
    it("sends only allowed when a pair is added to a custom edge type, then refreshes", async () => {
      const user = userEvent.setup();
      const { fetchMock, writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Mirrors to", "Edit Mirrors to");
      expect(within(form).queryByRole("textbox", { name: "Id" })).not.toBeInTheDocument();
      expect(within(form).getByText("mirrors_to")).toBeInTheDocument();
      expect(within(form).getByRole("textbox", { name: "Name" })).toHaveValue("Mirrors to");
      await user.click(within(form).getByRole("button", { name: "Add pair" }));
      await user.selectOptions(within(pair(form, 2)).getByRole("combobox", { name: "To kind" }), "Network");
      const before = typeGets(fetchMock);
      await user.click(within(form).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(writes).toEqual([
          {
            method: "PATCH",
            path: "/api/v1/admin/types/edge-types/mirrors_to",
            body: {
              allowed: [
                { from: "infrastructure", to: "infrastructure" },
                { from: "application", to: "network" },
              ],
            },
          },
        ]),
      );
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
      await waitFor(() => expect(typeGets(fetchMock)).toBeGreaterThan(before));
    });

    it("shows Add at least one pair when the last pair is removed, and sends nothing", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Mirrors to", "Edit Mirrors to");
      await user.click(within(form).getByRole("button", { name: "Remove pair" }));
      expect(within(form).getByRole("group", { name: "Allowed pairs" })).toHaveAccessibleDescription("Add at least one pair");
      await user.click(within(form).getByRole("button", { name: "Save" }));
      expect(writes).toEqual([]);
    });

    it.each([
      ["Edit Calls", "Calls"],
      ["Edit Service", "Service"],
      ["Edit Database", "Database"],
    ])("sends nothing when %s is saved without changes", async (button, name) => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, button, `Edit ${name}`);
      await user.click(within(form).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
      expect(writes).toEqual([]);
    });

    it("sends only the name and the schema that changed", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Database", "Edit Database");
      expect(within(form).getByText("Infrastructure")).toBeInTheDocument();
      const name = within(form).getByRole("textbox", { name: "Name" });
      await user.clear(name);
      await user.type(name, "Relational database");
      await user.click(within(attribute(form, 2)).getByRole("checkbox", { name: "Required" }));
      await user.click(within(form).getByRole("button", { name: "Save" }));

      await waitFor(() =>
        expect(writes).toEqual([
          {
            method: "PATCH",
            path: "/api/v1/admin/types/node-types/database",
            body: {
              name: "Relational database",
              attributes_schema: { type: "object", properties: { lifecycle, engine: { type: "string" } } },
            },
          },
        ]),
      );
    });

    it("moves focus to the form's heading and back to Edit on Cancel", async () => {
      const user = userEvent.setup();
      stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Cache", "Edit Cache");
      expect(within(form).getByRole("heading", { name: "Edit Cache" })).toHaveFocus();
      await user.click(within(form).getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("button", { name: "Edit Cache" })).toHaveFocus();
    });

    it("returns focus to Add a node type after a create", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, (w) => ({ status: 201, body: w.body }));
      renderAt("/admin/types");

      const form = await openForm(user, "Add a node type", "Add a node type");
      expect(within(form).getByRole("heading", { name: "Add a node type" })).toHaveFocus();
      await user.type(within(form).getByRole("textbox", { name: "Id" }), "batch");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "Batch");
      await user.click(within(form).getByRole("button", { name: "Create node type" }));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Add a node type" })).toHaveFocus();
    });

    it("locks a built-in type's existing attributes but not new ones", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Calls", "Edit Calls");
      for (const n of [1, 2, 3]) {
        const group = attribute(form, n);
        const name = within(group).getByRole("textbox", { name: "Field name" });
        expect(name).toBeDisabled();
        expect(name).toHaveAccessibleDescription(lockMessage);
        const remove = within(group).getAllByRole("button").find((b) => b.textContent?.startsWith("Remove "))!;
        expect(remove).toBeDisabled();
        expect(remove).toHaveAccessibleDescription(lockMessage);
      }
      // The other settings stay editable.
      expect(within(attribute(form, 2)).getByRole("textbox", { name: "Maximum" })).toBeEnabled();

      const added = await addAttribute(user, form, "timeout", "Number");
      expect(within(added).getByRole("textbox", { name: "Field name" })).toBeEnabled();
      await user.click(within(added).getByRole("button", { name: "Remove timeout" }));
      expect(within(form).queryByRole("group", { name: "Attribute 4" })).not.toBeInTheDocument();
      await user.click(within(form).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
      expect(writes).toEqual([]);
    });

    it("shows how many nodes would fail a schema change on a 409 with count", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/conflict", count: 3 }));
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Cache", "Edit Cache");
      const added = await addAttribute(user, form, "size");
      await user.click(within(added).getByRole("checkbox", { name: "Required" }));
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "3 existing nodes would fail this schema. Make the new field optional or fix those nodes first.",
      );
      await user.click(within(added).getByRole("checkbox", { name: "Required" }));
      expect(within(form).queryByRole("alert")).not.toBeInTheDocument();
    });

    it("uses the singular and edges for an edge type with count 1", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/conflict", count: 1 }));
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Mirrors to", "Edit Mirrors to");
      await user.selectOptions(within(pair(form, 1)).getByRole("combobox", { name: "To kind" }), "Network");
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent(
        "1 existing edge would fail this schema. Make the new field optional or fix those edges first.",
      );
    });

    it("shows Built-in types can't lose attributes on a 409 without count", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/conflict", detail: "built-in types can't lose attributes" }));
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Service", "Edit Service");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "s");
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Built-in types can't lose attributes");
    });

    it("shows Type <id> no longer exists on a 404, closes the form and refreshes", async () => {
      const user = userEvent.setup();
      const { fetchMock } = stubTypes(undefined, () => problem(404, {}));
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Cache", "Edit Cache");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "s");
      const before = typeGets(fetchMock);
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Type cache no longer exists")).toHaveAttribute("role", "alert");
      expect(screen.queryByRole("form")).not.toBeInTheDocument();
      await waitFor(() => expect(typeGets(fetchMock)).toBeGreaterThan(before));
    });

    it("shows Couldn't save the type on another failure", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(500, {}));
      renderAt("/admin/types");

      const form = await openForm(user, "Edit Cache", "Edit Cache");
      await user.type(within(form).getByRole("textbox", { name: "Name" }), "s");
      await user.click(within(form).getByRole("button", { name: "Save" }));

      expect(await within(form).findByRole("alert")).toHaveTextContent("Couldn't save the type");
    });
  });

  describe("delete", () => {
    it("disables Delete on a built-in type with the reason", async () => {
      stubTypes();
      renderAt("/admin/types");

      const button = await screen.findByRole("button", { name: "Delete Calls" });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("Built-in types can't be deleted");
      expect(screen.getByRole("button", { name: "Delete Cache" })).toBeEnabled();
    });

    it("asks first; Keep it and Escape send nothing", async () => {
      const user = userEvent.setup();
      const { writes } = stubTypes();
      renderAt("/admin/types");

      await user.click(await screen.findByRole("button", { name: "Delete Cache" }));
      const dialog = screen.getByRole("alertdialog", { name: "Delete type Cache?" });
      await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Delete Cache" })).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Delete Cache" }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(writes).toEqual([]);
    });

    it("sends DELETE and refreshes the list", async () => {
      const user = userEvent.setup();
      const { fetchMock, writes } = stubTypes();
      renderAt("/admin/types");

      await user.click(await screen.findByRole("button", { name: "Delete Mirrors to" }));
      const before = typeGets(fetchMock);
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete type" }));

      await waitFor(() =>
        expect(writes).toEqual([{ method: "DELETE", path: "/api/v1/admin/types/edge-types/mirrors_to", body: undefined }]),
      );
      await waitFor(() => expect(typeGets(fetchMock)).toBeGreaterThan(before));
    });

    it.each([
      [problem(409, { type: "/problems/in-use", count: 4 }), "4 nodes still use this type"],
      [problem(409, { type: "/problems/in-use", count: 1 }), "1 node still uses this type"],
      [problem(409, { type: "/problems/conflict", detail: "built-in types can't be deleted" }), "Built-in types can't be deleted"],
      [problem(404, {}), "Type cache no longer exists"],
      [problem(500, {}), "Couldn't delete the type"],
    ])("shows the notice for %j", async (reply, message) => {
      const user = userEvent.setup();
      stubTypes(undefined, () => reply);
      renderAt("/admin/types");

      await user.click(await screen.findByRole("button", { name: "Delete Cache" }));
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete type" }));

      expect(await screen.findByText(message, { selector: "p[role=alert]" })).toBeInTheDocument();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("says edges for an edge type in use", async () => {
      const user = userEvent.setup();
      stubTypes(undefined, () => problem(409, { type: "/problems/in-use", count: 2 }));
      renderAt("/admin/types");

      await user.click(await screen.findByRole("button", { name: "Delete Mirrors to" }));
      await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete type" }));

      expect(await screen.findByText("2 edges still use this type")).toBeInTheDocument();
      expect(row("mirrors_to")).toBeInTheDocument();
    });
  });
});
