import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminMe } from "../test/changes";
import { fakeAuthClient, type Reply, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const idMessage = "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit";

type Write = { method: string; path: string; body: unknown };

/**
 * Stubs /me as an admin, GET /environments with list, and every environment write with write (204
 * by default). Returns the mock and the writes received, in order.
 */
function stubEnvironments(
  list: () => Reply = () => ({ body: environments }),
  write: (w: Write) => Reply = () => ({ status: 204, body: null }),
) {
  const writes: Write[] = [];
  const onEnvironments = async (url: URL, request: Request): Promise<Reply> => {
    if (request.method === "GET") return list();
    const text = await request.text();
    const w = { method: request.method, path: url.pathname, body: text ? JSON.parse(text) : undefined };
    writes.push(w);
    return write(w);
  };
  const fetchMock = stubApi({
    "/api/v1/me": { body: adminMe },
    "/api/v1/environments": onEnvironments,
    "/api/v1/environments/dev": onEnvironments,
    "/api/v1/environments/uat": onEnvironments,
    "/api/v1/environments/prod": onEnvironments,
    "/api/v1/environments/dev/swap": onEnvironments,
    "/api/v1/environments/uat/swap": onEnvironments,
    "/api/v1/environments/prod/swap": onEnvironments,
  });
  return { fetchMock, writes };
}

const environmentGets = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([input]) => {
    const request = input instanceof Request ? input : new Request(String(input));
    return request.method === "GET" && new URL(request.url).pathname === "/api/v1/environments";
  }).length;

// The fixtures' names equal their ids, so the first matching cell is the id's.
const row = (id: string) => screen.getAllByRole("cell", { name: id })[0]!.closest("tr")!;

/** The environments fixture in the order of ids, with sorts 1, 2, 3. */
const ordered = (...ids: string[]) => ({ body: { items: ids.map((id, i) => ({ id, name: id, sort: i + 1 })) } });

/** The ids of the table's rows, in order. */
const rowIds = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell")[0]!.textContent);

/**
 * Stubs the list as order and every swap as a 200 that makes the list next (or as reply when given).
 */
function stubSwaps(order: string[], next: string[], reply?: () => Reply | Promise<Reply>) {
  let current = order;
  return stubEnvironments(
    () => ordered(...current),
    () => {
      if (reply) return reply() as Reply;
      current = next;
      return ordered(...next);
    },
  );
}

const conflict = { status: 409, body: { type: "/problems/conflict", title: "Conflict", status: 409 } };

async function fillAdd(user: ReturnType<typeof userEvent.setup>, id: string, name: string) {
  await user.type(await screen.findByRole("textbox", { name: "Id" }), id);
  await user.type(screen.getByRole("textbox", { name: "Name" }), name);
  await user.click(screen.getByRole("button", { name: "Create environment" }));
}

describe("environments page", () => {
  it("lists the environments in their order with Id, Name and Order, and names the landscape default", async () => {
    stubEnvironments();
    renderAt("/admin/environments");

    expect(await screen.findByRole("heading", { level: 2, name: "Environments" })).toBeInTheDocument();
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Id", "Name", "Order", "Actions"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell").slice(0, 3).map((c) => c.textContent))).toEqual([
      ["dev", "dev", "1"],
      ["uat", "uat", "2"],
      ["prod", "prod", "3"],
    ]);
    expect(screen.getByText("The first environment is the default on the landscape.")).toBeInTheDocument();
  });

  it("shows the 1-based position as Order, not the raw sort", async () => {
    stubEnvironments(() => ({
      body: {
        items: [
          { id: "dev", name: "dev", sort: 1 },
          { id: "prod", name: "prod", sort: 5 },
        ],
      },
    }));
    renderAt("/admin/environments");

    await screen.findByRole("table");
    expect(within(row("prod")).getAllByRole("cell")[2]).toHaveTextContent("2");
  });

  it("shows Loading environments… while loading", async () => {
    stubEnvironments(() => new Promise<Reply>(() => {}) as unknown as Reply);
    renderAt("/admin/environments");

    expect(await screen.findByText("Loading environments…")).toHaveAttribute("role", "status");
  });

  it("shows No environments yet for an empty list, with the add form", async () => {
    stubEnvironments(() => ({ body: { items: [] } }));
    renderAt("/admin/environments");

    expect(await screen.findByText("No environments yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add an environment" })).toBeInTheDocument();
  });

  it("shows Couldn't load environments on an error, whose Try again requests the list again", async () => {
    let calls = 0;
    const { fetchMock } = stubEnvironments(() =>
      calls++ === 0 ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: environments },
    );
    renderAt("/admin/environments");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load environments");
    const before = environmentGets(fetchMock);
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(environmentGets(fetchMock)).toBeGreaterThan(before);
  });

  describe("add", () => {
    it("checks the id as typed and sends nothing for an invalid one", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments();
      renderAt("/admin/environments");

      const id = await screen.findByRole("textbox", { name: "Id" });
      await user.type(id, "Bad Id");
      expect(id).toHaveAttribute("aria-invalid", "true");
      expect(id).toHaveAccessibleDescription(idMessage);
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Bad");
      await user.click(screen.getByRole("button", { name: "Create environment" }));
      expect(writes).toEqual([]);
    });

    it("asks for an id and a name before sending", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments();
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Create environment" }));
      expect(screen.getByRole("textbox", { name: "Id" })).toHaveAccessibleDescription(idMessage);
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Enter a name");
      expect(writes).toEqual([]);
    });

    it("sends POST /environments with the id, name and the next sort, then clears the form and refreshes the list", async () => {
      const user = userEvent.setup();
      const { fetchMock, writes } = stubEnvironments(undefined, () => ({
        status: 201,
        body: { id: "staging", name: "Staging", sort: 4 },
      }));
      renderAt("/admin/environments");

      await screen.findByRole("table");
      const before = environmentGets(fetchMock);
      await fillAdd(user, "staging", "Staging");

      await waitFor(() =>
        expect(writes).toEqual([
          { method: "POST", path: "/api/v1/environments", body: { id: "staging", name: "Staging", sort: 4 } },
        ]),
      );
      await waitFor(() => expect(screen.getByRole("textbox", { name: "Id" })).toHaveValue(""));
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
      await waitFor(() => expect(environmentGets(fetchMock)).toBeGreaterThan(before));
    });

    it("sends sort 1 when there are no environments", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments(
        () => ({ body: { items: [] } }),
        () => ({ status: 201, body: { id: "dev", name: "Development", sort: 1 } }),
      );
      renderAt("/admin/environments");

      await screen.findByText("No environments yet");
      await fillAdd(user, "dev", "Development");

      await waitFor(() =>
        expect(writes).toEqual([
          { method: "POST", path: "/api/v1/environments", body: { id: "dev", name: "Development", sort: 1 } },
        ]),
      );
    });

    it("shows An environment with id <id> already exists on a 409 for an id in the list", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => conflict);
      renderAt("/admin/environments");

      await fillAdd(user, "dev", "Development");

      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Id" })).toHaveAccessibleDescription(
          "An environment with id dev already exists",
        ),
      );
      expect(screen.queryByText("Couldn't add the environment")).not.toBeInTheDocument();
    });

    it("shows Couldn't add the environment on a 409 for an id not in the list", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => conflict);
      renderAt("/admin/environments");

      await fillAdd(user, "staging", "Staging");

      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add the environment");
      expect(screen.getByRole("textbox", { name: "Id" })).not.toHaveAttribute("aria-invalid");
    });

    it("shows a 422's messages under their fields, and Couldn't add the environment otherwise", async () => {
      const user = userEvent.setup();
      let status = 422;
      stubEnvironments(undefined, () =>
        status === 422
          ? {
              status,
              body: {
                type: "/problems/validation",
                status,
                errors: [{ location: "body.name", message: "expected length <= 200", value: "x" }],
              },
            }
          : { status, body: { title: "Internal Server Error", status } },
      );
      renderAt("/admin/environments");

      await fillAdd(user, "staging", "Staging");
      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("expected length <= 200"),
      );

      status = 500;
      await user.click(screen.getByRole("button", { name: "Create environment" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't add the environment");
    });
  });

  describe("rename", () => {
    it("edits only the name: Save sends PATCH with only the name, Cancel and Escape send nothing", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments(undefined, (w) => ({
        body: { id: "uat", name: (w.body as { name: string }).name, sort: 2 },
      }));
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Rename uat" }));
      const input = screen.getByRole("textbox", { name: "Name of uat" });
      expect(input).toHaveValue("uat");
      expect(within(row("uat")).getAllByRole("textbox")).toEqual([input]);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("textbox", { name: "Name of uat" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Rename uat" })).toHaveFocus();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Rename uat" }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("textbox", { name: "Name of uat" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Rename uat" })).toHaveFocus();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Rename uat" }));
      await user.clear(screen.getByRole("textbox", { name: "Name of uat" }));
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.getByRole("textbox", { name: "Name of uat" })).toHaveAccessibleDescription("Enter a name");
      expect(writes).toEqual([]);

      await user.type(screen.getByRole("textbox", { name: "Name of uat" }), "UAT");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("textbox", { name: "Name of uat" })).not.toBeInTheDocument());
      expect(writes).toEqual([{ method: "PATCH", path: "/api/v1/environments/uat", body: { name: "UAT" } }]);
    });

    it("closes the editor without sending for an unchanged name", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments();
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Rename uat" }));
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.queryByRole("textbox", { name: "Name of uat" })).not.toBeInTheDocument();
      expect(writes).toEqual([]);
    });

    it("shows Environment <id> no longer exists on a 404 and closes the editor", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => ({ status: 404, body: { type: "/problems/not-found", status: 404 } }));
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Rename uat" }));
      await user.type(screen.getByRole("textbox", { name: "Name of uat" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Environment uat no longer exists");
      expect(screen.queryByRole("textbox", { name: "Name of uat" })).not.toBeInTheDocument();
    });

    it("shows Couldn't rename the environment on another error", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => ({ status: 500, body: { title: "Internal Server Error", status: 500 } }));
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Rename uat" }));
      await user.type(screen.getByRole("textbox", { name: "Name of uat" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't rename the environment");
    });
  });

  describe("delete", () => {
    it("keeps Delete enabled for every environment", async () => {
      stubEnvironments();
      renderAt("/admin/environments");

      for (const name of ["dev", "uat", "prod"]) {
        expect(await screen.findByRole("button", { name: `Delete ${name}` })).toBeEnabled();
      }
    });

    it("asks first: Keep it and Escape send nothing, Delete environment sends DELETE", async () => {
      const user = userEvent.setup();
      const { writes } = stubEnvironments();
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Delete prod" }));
      const dialog = screen.getByRole("alertdialog", { name: "Delete environment prod?" });
      expect(within(dialog).getByRole("button", { name: "Keep it" })).toHaveFocus();
      await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Delete prod" })).toHaveFocus();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Delete prod" }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Delete prod" }));
      await user.click(screen.getByRole("button", { name: "Delete environment" }));
      await waitFor(() =>
        expect(writes).toEqual([{ method: "DELETE", path: "/api/v1/environments/prod", body: undefined }]),
      );
    });

    it.each([
      [12, "prod still holds 12 nodes; it can only be deleted when empty"],
      [1, "prod still holds 1 node; it can only be deleted when empty"],
    ])("shows the in-use copy on a 409 with count %i", async (count, message) => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => ({
        status: 409,
        body: { type: "/problems/in-use", title: "Conflict", status: 409, count },
      }));
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Delete prod" }));
      await user.click(screen.getByRole("button", { name: "Delete environment" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
    });

    it("shows Couldn't delete the environment on another error", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => ({ status: 500, body: { title: "Internal Server Error", status: 500 } }));
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Delete prod" }));
      await user.click(screen.getByRole("button", { name: "Delete environment" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't delete the environment");
    });
  });

  describe("reorder", () => {
    it("disables Move up on the first row and Move down on the last, describing why", async () => {
      stubEnvironments();
      renderAt("/admin/environments");

      const devUp = await screen.findByRole("button", { name: "Move dev up" });
      expect(devUp).toBeDisabled();
      expect(devUp).toHaveAccessibleDescription("Already first");
      const prodDown = screen.getByRole("button", { name: "Move prod down" });
      expect(prodDown).toBeDisabled();
      expect(prodDown).toHaveAccessibleDescription("Already last");
      for (const name of ["Move dev down", "Move uat up", "Move uat down", "Move prod up"]) {
        expect(screen.getByRole("button", { name })).toBeEnabled();
        expect(screen.getByRole("button", { name })).toHaveAccessibleDescription("");
      }
    });

    it("disables both moves of a single environment", async () => {
      stubEnvironments(() => ordered("dev"));
      renderAt("/admin/environments");

      expect(await screen.findByRole("button", { name: "Move dev up" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Move dev down" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Move dev down" })).toHaveAccessibleDescription("Already last");
    });

    it("sends POST /environments/{id}/swap with exactly the neighbour's id", async () => {
      const user = userEvent.setup();
      const { writes } = stubSwaps(["dev", "uat", "prod"], ["dev", "uat", "prod"]);
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Move uat up" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Move uat up" })).toBeEnabled());
      await user.click(screen.getByRole("button", { name: "Move uat down" }));
      await waitFor(() => expect(writes).toHaveLength(2));
      expect(writes).toEqual([
        { method: "POST", path: "/api/v1/environments/uat/swap", body: { with: "dev" } },
        { method: "POST", path: "/api/v1/environments/uat/swap", body: { with: "prod" } },
      ]);
    });

    it("requests the list again after a move and shows the new order, with nothing moved before", async () => {
      const user = userEvent.setup();
      let answer: (reply: Reply) => void = () => {};
      let current = ["dev", "uat", "prod"];
      const { fetchMock } = stubEnvironments(
        () => ordered(...current),
        () =>
          new Promise<Reply>((resolve) => {
            answer = resolve;
          }) as unknown as Reply,
      );
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Move uat up" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Move uat up" })).toBeDisabled());
      expect(rowIds()).toEqual(["dev", "uat", "prod"]);
      const before = environmentGets(fetchMock);
      current = ["uat", "dev", "prod"];
      answer(ordered("uat", "dev"));
      await waitFor(() => expect(rowIds()).toEqual(["uat", "dev", "prod"]));
      expect(environmentGets(fetchMock)).toBeGreaterThan(before);
    });

    it("disables the row's moves while its swap is pending", async () => {
      const user = userEvent.setup();
      stubEnvironments(undefined, () => new Promise<Reply>(() => {}) as unknown as Reply);
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: "Move uat up" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Move uat up" })).toBeDisabled());
      expect(screen.getByRole("button", { name: "Move uat down" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Move uat up" })).toHaveAccessibleDescription("");
      expect(screen.getByRole("button", { name: "Move prod up" })).toBeEnabled();
    });

    it.each([
      ["down", ["dev", "uat", "prod"], ["dev", "prod", "uat"], "Move uat up"],
      ["up", ["dev", "uat", "prod"], ["uat", "dev", "prod"], "Move uat down"],
      ["down", ["dev", "uat", "prod", "qa"], ["dev", "prod", "uat", "qa"], "Move uat down"],
      ["up", ["dev", "qa", "uat", "prod"], ["dev", "uat", "qa", "prod"], "Move uat up"],
    ])("after Move uat %s from %j to %j, focuses %s", async (direction, order, next, focused) => {
      const user = userEvent.setup();
      stubSwaps(order, next);
      renderAt("/admin/environments");

      await user.click(await screen.findByRole("button", { name: `Move uat ${direction}` }));
      await waitFor(() => expect(rowIds()).toEqual(next));
      await waitFor(() => expect(screen.getByRole("button", { name: focused })).toHaveFocus());
    });

    it.each([500, 404])(
      "shows Couldn't reorder environments. Try again. on a %i and keeps the order",
      async (status) => {
        const user = userEvent.setup();
        stubSwaps(["dev", "uat", "prod"], ["dev", "uat", "prod"], () => ({ status, body: { status } }));
        renderAt("/admin/environments");

        await user.click(await screen.findByRole("button", { name: "Move uat up" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reorder environments. Try again.");
        expect(rowIds()).toEqual(["dev", "uat", "prod"]);

        await user.click(screen.getByRole("button", { name: "Rename uat" }));
        expect(screen.queryByText("Couldn't reorder environments. Try again.")).not.toBeInTheDocument();
      },
    );
  });
});
