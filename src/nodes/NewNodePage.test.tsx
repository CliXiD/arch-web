import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminMe, shopEditorMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { teams } from "../test/landscape";
import { createdNode, emptyPage, formTypes } from "../test/nodes";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const idMessage = "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit";
const secretMessage = "This looks like a secret; secrets must not be stored in Architecture E2E";

/**
 * Stubs the form's reads, the node page's reads for the created node, and the landscape; create
 * answers POST /nodes with its body. Returns the mock.
 */
function stubForm(create: (body: Record<string, unknown>) => Reply = () => ({ status: 201, body: createdNode }), me: unknown = shopEditorMe) {
  return stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/environments": { body: environments },
    "/api/v1/types": { body: formTypes },
    "/api/v1/teams": { body: teams },
    "/api/v1/nodes": async (_url, request) => create(await request.json()),
    "/api/v1/nodes/dev/orders-api": { body: createdNode },
    "/api/v1/edges": { body: emptyPage },
    "/api/v1/history": { body: emptyPage },
    "/api/v1/graph": { body: { environment: "dev", nodes: [], edges: [] } },
  });
}

function posts(fetchMock: ReturnType<typeof stubApi>) {
  return fetchMock.mock.calls.filter(([input]) => {
    const request = input instanceof Request ? input : new Request(String(input));
    return request.method === "POST";
  });
}

const field = (role: string, name: string) => screen.getByRole(role, { name });

/** Fills the fixed fields for orders-api in dev, owned by shop, of type Service with runtime go. */
async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(field("combobox", "Type"), "service");
  await user.type(field("textbox", "Id"), "orders-api");
  await user.type(field("textbox", "Name"), "Orders API");
  await user.selectOptions(field("combobox", "Owner"), "shop");
  await user.type(field("textbox", "runtime"), "go");
}

describe("add node page", () => {
  it("tells a viewer they need the editor role, without a form", async () => {
    stubForm(undefined, viewerMe);
    renderAt("/nodes/new?env=dev");

    expect(await screen.findByRole("alert")).toHaveTextContent("You need the editor role to add a node");
    expect(screen.queryByRole("heading", { name: "Add node" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("shows Loading the form… and then Couldn't load the form, whose Try again refetches", async () => {
    // The first reply exists before the request is sent, so answer works whenever the request goes out.
    let answer: (reply: Reply) => void = () => {};
    const firstReply = new Promise<Reply>((resolve) => (answer = resolve));
    let calls = 0;
    stubApi({
      "/api/v1/me": { body: shopEditorMe },
      "/api/v1/environments": { body: environments },
      "/api/v1/types": () => (calls++ === 0 ? firstReply : { body: formTypes }),
      "/api/v1/teams": { body: teams },
    });
    renderAt("/nodes/new");

    expect(await screen.findByText("Loading the form…")).toHaveAttribute("role", "status");
    answer({ status: 500, body: { title: "Internal Server Error", status: 500 } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the form");
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("combobox", { name: "Type" })).toBeInTheDocument();
  });

  it("preselects the environment from ?env= and groups the types by kind, sorted by name", async () => {
    stubForm();
    renderAt("/nodes/new?env=dev");

    expect(await screen.findByRole("heading", { name: "Add node" })).toBeInTheDocument();
    expect(screen.getByText("Fields marked * are required")).toBeInTheDocument();
    const env = field("combobox", "Environment");
    expect(env).toHaveValue("dev");
    expect(within(env).getAllByRole("option").map((o) => o.textContent)).toEqual(["dev", "uat", "prod"]);

    const type = field("combobox", "Type");
    expect(within(type).getAllByRole("group").map((g) => g.getAttribute("label"))).toEqual([
      "Application",
      "Infrastructure",
      "Network",
    ]);
    const application = within(type).getByRole("group", { name: "Application" });
    expect(within(application).getAllByRole("option").map((o) => o.textContent)).toEqual(["Batch job", "Service"]);
    expect(within(type).getAllByRole("option")[0]).toHaveTextContent("Choose a type");

    for (const name of ["Environment", "Type", "Owner"]) expect(field("combobox", name)).toHaveAttribute("aria-required", "true");
    for (const name of ["Id", "Name"]) expect(field("textbox", name)).toHaveAttribute("aria-required", "true");
  });

  it("starts with Choose an environment for an unknown or missing env", async () => {
    stubForm();
    renderAt("/nodes/new?env=nope");

    const env = await screen.findByRole("combobox", { name: "Environment" });
    expect(env).toHaveValue("");
    expect(within(env).getAllByRole("option")[0]).toHaveTextContent("Choose an environment");
  });

  it("lists only an editor's teams by name as owners", async () => {
    stubForm(undefined, shopEditorMe);
    renderAt("/nodes/new?env=dev");

    const owner = await screen.findByRole("combobox", { name: "Owner" });
    await waitFor(() =>
      expect(within(owner).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a team", "Shop team"]),
    );
  });

  it("lists every team as owners for an admin", async () => {
    stubForm(undefined, adminMe);
    renderAt("/nodes/new?env=dev");

    const owner = await screen.findByRole("combobox", { name: "Owner" });
    await waitFor(() =>
      expect(within(owner).getAllByRole("option").map((o) => o.textContent)).toEqual([
        "Choose a team",
        "Shop team",
        "Platform team",
      ]),
    );
  });

  it("disables the owner and Save for an editor in no team, with a hint", async () => {
    stubForm(undefined, { ...editorMe, teams: [] });
    renderAt("/nodes/new?env=dev");

    const owner = await screen.findByRole("combobox", { name: "Owner" });
    expect(owner).toBeDisabled();
    expect(owner).toHaveAccessibleDescription("You aren't in any team; ask an admin to add you to one");
    expect(field("button", "Save")).toBeDisabled();
  });

  it("checks the id as it is typed, and Save with an invalid id sends nothing and focuses it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubForm();
    renderAt("/nodes/new?env=dev");

    const id = await screen.findByRole("textbox", { name: "Id" });
    expect(id).not.toHaveAttribute("aria-invalid");
    await user.type(id, "A");
    expect(id).toHaveAttribute("aria-invalid", "true");
    expect(id).toHaveAccessibleDescription(idMessage);
    await user.clear(id);
    await user.type(id, "orders-api");
    expect(id).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(idMessage)).not.toBeInTheDocument();

    await user.clear(id);
    await user.click(field("button", "Save"));
    expect(id).toHaveAccessibleDescription(idMessage);
    expect(id).toHaveFocus();
    await user.type(id, "x");
    await user.click(field("button", "Save"));
    expect(id).toHaveFocus();
    expect(requestedUrls(fetchMock).some((u) => u.pathname === "/api/v1/nodes")).toBe(false);
  });

  it("renders a field per supported attribute, sorted, with labelled enums and bounds", async () => {
    const user = userEvent.setup();
    stubForm();
    renderAt("/nodes/new?env=dev");

    await user.selectOptions(await screen.findByRole("combobox", { name: "Type" }), "service");

    expect(field("textbox", "runtime")).toHaveAttribute("aria-required", "true");
    expect(screen.getByText("runtime").parentElement).toHaveTextContent("runtime *");
    expect(field("textbox", "db_password")).not.toHaveAttribute("aria-required");
    const options = (name: string) => within(field("combobox", name)).getAllByRole("option").map((o) => o.textContent);
    expect(options("protocol")).toEqual(["Not set", "http", "https", "grpc"]);
    expect(options("lifecycle")).toEqual(["Not set", "Planned", "Active", "Deprecated", "Retired"]);
    expect(options("criticality")).toEqual(["Not set", "Critical", "High", "Medium", "Low"]);
    const port = field("spinbutton", "port");
    expect(port).toHaveAttribute("min", "1");
    expect(port).toHaveAttribute("max", "65535");
    expect(field("checkbox", "public")).not.toBeChecked();
    expect(field("textbox", "urls")).toBeInTheDocument();
    expect(screen.queryByText("settings")).not.toBeInTheDocument();

    // Sorted by property name, after the tags.
    const form = field("button", "Save").closest("form") as HTMLFormElement;
    const labels = Array.from(form.querySelectorAll("label")).map((l) => l.textContent?.replace(" *", ""));
    expect(labels.slice(labels.indexOf("Tags"))).toEqual([
      "Tags",
      "criticality",
      "db_password",
      "lifecycle",
      "port",
      "protocol",
      "public",
      "runtime",
      "urls",
    ]);
  });

  it("adds chips with Enter without submitting, removes them, and adds leftover text on save", async () => {
    const user = userEvent.setup();
    let sent: Record<string, unknown> | undefined;
    const fetchMock = stubForm((body) => {
      sent = body;
      return { status: 201, body: createdNode };
    });
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    const urls = field("textbox", "urls");
    await user.type(urls, "  https://a.example  {Enter}");
    await user.type(urls, "https://a.example{Enter}");
    await user.type(urls, "https://b.example{Enter}");
    expect(posts(fetchMock)).toHaveLength(0);
    const chips = screen.getByRole("list", { name: "urls values" });
    expect(within(chips).getAllByRole("listitem").map((li) => li.firstChild?.textContent)).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
    await user.click(within(chips).getByRole("button", { name: "Remove https://a.example" }));
    expect(within(chips).getAllByRole("listitem")).toHaveLength(1);

    await user.type(field("textbox", "Tags"), "payments{Enter}tier-1");
    await user.click(field("button", "Save"));

    await waitFor(() => expect(sent).toBeDefined());
    expect(sent?.tags).toEqual(["payments", "tier-1"]);
    expect((sent?.attributes as Record<string, unknown>).urls).toEqual(["https://b.example"]);
  });

  it("keeps a shared attribute's value across a type change and sends only the selected type's set ones", async () => {
    const user = userEvent.setup();
    let sent: Record<string, unknown> | undefined;
    // The save never answers, so the form stays.
    stubForm((body) => {
      sent = body;
      return new Promise<never>(() => {}) as never;
    });
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);
    await user.type(field("spinbutton", "port"), "8080");
    await user.selectOptions(field("combobox", "lifecycle"), "active");

    await user.selectOptions(field("combobox", "Type"), "database");
    expect(field("spinbutton", "port")).toHaveValue(8080);
    expect(screen.queryByRole("textbox", { name: "runtime" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "lifecycle" })).not.toBeInTheDocument();
    expect(field("combobox", "engine")).toHaveValue("");

    await user.click(field("button", "Save"));
    await waitFor(() => expect(sent).toBeDefined());
    expect(sent?.type).toBe("database");
    expect(sent?.attributes).toEqual({ port: 8080 });

    // Back to Service: runtime and lifecycle come back with their values.
    await user.selectOptions(field("combobox", "Type"), "service");
    expect(field("textbox", "runtime")).toHaveValue("go");
    expect(field("combobox", "lifecycle")).toHaveValue("active");
  });

  it("posts the NodeCreate body and opens the new node's page", async () => {
    const user = userEvent.setup();
    let sent: Record<string, unknown> | undefined;
    stubForm((body) => {
      sent = body;
      return { status: 201, body: createdNode };
    });
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);
    await user.selectOptions(field("combobox", "criticality"), "high");
    await user.click(field("checkbox", "public"));

    await user.click(field("button", "Save"));

    expect(await screen.findByRole("heading", { name: "Orders API" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/nodes/dev/orders-api");
    expect(sent).toEqual({
      environment: "dev",
      type: "service",
      id: "orders-api",
      name: "Orders API",
      owner: "shop",
      attributes: { runtime: "go", criticality: "high", public: true },
    });
  });

  it("shows a 422's errors at their fields and in a summary whose entries focus them", async () => {
    const user = userEvent.setup();
    stubForm(() => ({
      status: 422,
      body: {
        type: "/problems/validation",
        title: "Unprocessable Entity",
        status: 422,
        errors: [
          { location: "body.name", message: "must not be empty" },
          { location: "body.attributes.port", message: "must be at most 65535" },
          { location: "body.attributes.unknown", message: "is not declared" },
        ],
      },
    }));
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    await user.click(field("button", "Save"));

    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("Fix these fields");
    const name = field("textbox", "Name");
    const port = field("spinbutton", "port");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("must not be empty");
    expect(port).toHaveAttribute("aria-invalid", "true");
    expect(port).toHaveAccessibleDescription("must be at most 65535");

    await user.click(within(summary).getByRole("button", { name: "port: must be at most 65535" }));
    expect(port).toHaveFocus();
    await user.click(within(summary).getByRole("button", { name: "Name: must not be empty" }));
    expect(name).toHaveFocus();
    expect(within(summary).getByText("attributes.unknown: is not declared")).toBeInTheDocument();
    expect(within(summary).getAllByRole("button")).toHaveLength(2);
    expect(screen.getAllByText(/is not declared/)).toHaveLength(1);
  });

  it("shows fixed copy for a detected secret and never its value", async () => {
    const user = userEvent.setup();
    stubForm(() => ({
      status: 422,
      body: {
        type: "/problems/secret-detected",
        title: "Unprocessable Entity",
        status: 422,
        errors: [{ location: "body.attributes.db_password", message: "looks like a secret", value: "hunter2" }],
      },
    }));
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);
    await user.type(field("textbox", "db_password"), "x");

    await user.click(field("button", "Save"));

    const summary = await screen.findByRole("alert");
    const password = field("textbox", "db_password");
    expect(password).toHaveAttribute("aria-invalid", "true");
    expect(password).toHaveAccessibleDescription(secretMessage);
    expect(within(summary).getByRole("button", { name: `db_password: ${secretMessage}` })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("hunter2");
  });

  it("shows a 409 conflict at the id and in the summary", async () => {
    const user = userEvent.setup();
    stubForm(() => ({ status: 409, body: { type: "/problems/conflict", title: "Conflict", status: 409, detail: "exists" } }));
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    await user.click(field("button", "Save"));

    const message = "A node with id orders-api already exists in dev";
    const summary = await screen.findByRole("alert");
    expect(within(summary).getByRole("button", { name: `Id: ${message}` })).toBeInTheDocument();
    expect(field("textbox", "Id")).toHaveAttribute("aria-invalid", "true");
    expect(field("textbox", "Id")).toHaveAccessibleDescription(message);
  });

  it("shows a 403's detail, or fixed copy without one", async () => {
    const user = userEvent.setup();
    let detail: string | undefined = "node is owned by team orders";
    stubForm(() => ({ status: 403, body: { type: "/problems/forbidden", title: "Forbidden", status: 403, detail } }));
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    await user.click(field("button", "Save"));
    expect(await screen.findByRole("alert")).toHaveTextContent("node is owned by team orders");

    detail = undefined;
    await user.click(field("button", "Save"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("You can't add a node for this team"));
  });

  it("shows only Couldn't add the node on any other failure", async () => {
    const user = userEvent.setup();
    stubForm(() => ({ status: 500, body: { title: "Internal Server Error", status: 500, detail: "database exploded" } }));
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    await user.click(field("button", "Save"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add the node");
    expect(document.body).not.toHaveTextContent("database exploded");
  });

  it("disables Save while the request is pending", async () => {
    const user = userEvent.setup();
    stubForm(() => new Promise<never>(() => {}) as never);
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await fillRequired(user);

    await user.click(field("button", "Save"));
    await waitFor(() => expect(field("button", "Save")).toBeDisabled());
  });

  it("leaves without sending on Cancel, to the selected environment's landscape when opened directly", async () => {
    const user = userEvent.setup();
    const fetchMock = stubForm();
    renderAt("/nodes/new?env=dev");
    await screen.findByRole("combobox", { name: "Type" });
    await user.type(field("textbox", "Name"), "Orders API");

    await user.click(field("button", "Cancel"));

    expect(await screen.findByRole("heading", { name: "Landscape" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
    expect(window.location.search).toBe("?env=dev");
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("goes back on Cancel when opened from the landscape", async () => {
    const user = userEvent.setup();
    const fetchMock = stubForm();
    renderAt("/landscape?env=uat");

    await user.click(await screen.findByRole("link", { name: "Add a node" }));
    expect(await screen.findByRole("combobox", { name: "Environment" })).toHaveValue("uat");
    await user.click(field("button", "Cancel"));

    expect(await screen.findByRole("heading", { name: "Landscape" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/landscape");
    expect(window.location.search).toBe("?env=uat");
    expect(posts(fetchMock)).toHaveLength(0);
  });
});
