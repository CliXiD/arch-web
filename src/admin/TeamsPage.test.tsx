import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { adminTeams } from "../test/admin";
import { adminMe } from "../test/changes";
import { fakeAuthClient, type Reply, stubApi, testConfig, testUser } from "../test/fakeAuth";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const idMessage = "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit";

type Write = { method: string; path: string; body: unknown };

/**
 * Stubs /me as an admin, GET /teams with list, and every team write with write (204 by default).
 * Returns the mock and the writes received, in order.
 */
function stubTeams(list: () => Reply = () => ({ body: adminTeams }), write: (w: Write) => Reply = () => ({ status: 204, body: null })) {
  const writes: Write[] = [];
  const onTeams = async (url: URL, request: Request): Promise<Reply> => {
    if (request.method === "GET") return list();
    const text = await request.text();
    const w = { method: request.method, path: url.pathname, body: text ? JSON.parse(text) : undefined };
    writes.push(w);
    return write(w);
  };
  const fetchMock = stubApi({
    "/api/v1/me": { body: adminMe },
    "/api/v1/teams": onTeams,
    "/api/v1/teams/core": onTeams,
    "/api/v1/teams/platform": onTeams,
  });
  return { fetchMock, writes };
}

const teamGets = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([input]) => {
    const request = input instanceof Request ? input : new Request(String(input));
    return request.method === "GET" && new URL(request.url).pathname === "/api/v1/teams";
  }).length;

const row = (id: string) => screen.getByRole("cell", { name: id }).closest("tr")!;

describe("teams page", () => {
  it("lists each team's id, name and node count, and explains the Keycloak groups", async () => {
    stubTeams();
    renderAt("/admin/teams");

    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Id", "Name", "Node count", "Actions"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell").slice(0, 3).map((c) => c.textContent))).toEqual([
      ["core", "Core banking", "0"],
      ["platform", "Platform", "12"],
    ]);
    expect(
      screen.getByText((_, el) =>
        el?.tagName === "P" &&
        el.textContent ===
          "Team ids must match the Keycloak group names; a user's teams claim only grants rights on teams that exist here.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("teams", { selector: "code" })).toBeInTheDocument();
  });

  it("shows Loading teams… while loading", async () => {
    stubTeams(() => new Promise<Reply>(() => {}) as unknown as Reply);
    renderAt("/admin/teams");

    expect(await screen.findByText("Loading teams…")).toHaveAttribute("role", "status");
  });

  it("shows No teams yet for an empty list, with the create form", async () => {
    stubTeams(() => ({ body: { items: [] } }));
    renderAt("/admin/teams");

    expect(await screen.findByText("No teams yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add a team" })).toBeInTheDocument();
  });

  it("shows Couldn't load teams on an error, whose Try again refetches", async () => {
    let calls = 0;
    stubTeams(() => (calls++ === 0 ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: adminTeams }));
    renderAt("/admin/teams");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load teams");
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  describe("create", () => {
    it("checks the id as typed and sends nothing for an invalid one", async () => {
      const user = userEvent.setup();
      const { writes } = stubTeams();
      renderAt("/admin/teams");

      const id = await screen.findByRole("textbox", { name: "Id" });
      await user.type(id, "Bad_Id");
      expect(id).toHaveAttribute("aria-invalid", "true");
      expect(id).toHaveAccessibleDescription(idMessage);
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Bad");
      await user.click(screen.getByRole("button", { name: "Create team" }));
      expect(writes).toEqual([]);
    });

    it("asks for an id and a name before sending", async () => {
      const user = userEvent.setup();
      const { writes } = stubTeams();
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Create team" }));
      expect(screen.getByRole("textbox", { name: "Id" })).toHaveAccessibleDescription(idMessage);
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Enter a name");
      expect(writes).toEqual([]);
    });

    it("sends POST /teams with the id and name, then clears the form and refreshes the list", async () => {
      const user = userEvent.setup();
      const { fetchMock, writes } = stubTeams(undefined, () => ({
        status: 201,
        body: { id: "data", name: "Data", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
      }));
      renderAt("/admin/teams");

      await user.type(await screen.findByRole("textbox", { name: "Id" }), "data");
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Data");
      const before = teamGets(fetchMock);
      await user.click(screen.getByRole("button", { name: "Create team" }));

      await waitFor(() => expect(writes).toEqual([{ method: "POST", path: "/api/v1/teams", body: { id: "data", name: "Data" } }]));
      await waitFor(() => expect(screen.getByRole("textbox", { name: "Id" })).toHaveValue(""));
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
      await waitFor(() => expect(teamGets(fetchMock)).toBeGreaterThan(before));
    });

    it("shows A team with id <id> already exists on a 409", async () => {
      const user = userEvent.setup();
      stubTeams(undefined, () => ({ status: 409, body: { type: "/problems/conflict", title: "Conflict", status: 409 } }));
      renderAt("/admin/teams");

      const id = await screen.findByRole("textbox", { name: "Id" });
      await user.type(id, "core");
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Core");
      await user.click(screen.getByRole("button", { name: "Create team" }));

      await waitFor(() => expect(id).toHaveAccessibleDescription("A team with id core already exists"));
    });

    it("shows a 422's messages under their fields, and Couldn't create the team otherwise", async () => {
      const user = userEvent.setup();
      let status = 422;
      stubTeams(undefined, () =>
        status === 422
          ? {
              status,
              body: { type: "/problems/validation", status, errors: [{ location: "body.name", message: "expected length <= 200", value: "x" }] },
            }
          : { status, body: { title: "Internal Server Error", status } },
      );
      renderAt("/admin/teams");

      await user.type(await screen.findByRole("textbox", { name: "Id" }), "data");
      await user.type(screen.getByRole("textbox", { name: "Name" }), "Data");
      await user.click(screen.getByRole("button", { name: "Create team" }));
      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("expected length <= 200"),
      );

      status = 500;
      await user.click(screen.getByRole("button", { name: "Create team" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create the team");
    });
  });

  describe("rename", () => {
    it("edits only the name: Save sends PATCH with the name, Cancel sends nothing", async () => {
      const user = userEvent.setup();
      const { writes } = stubTeams(undefined, (w) => ({
        body: { id: "core", name: (w.body as { name: string }).name, created_at: "2026-01-01T00:00:00Z", node_count: 0 },
      }));
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Rename Core banking" }));
      const input = screen.getByRole("textbox", { name: "Name of core" });
      expect(input).toHaveValue("Core banking");
      expect(within(row("core")).getAllByRole("textbox")).toEqual([input]);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("textbox", { name: "Name of core" })).not.toBeInTheDocument();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Rename Core banking" }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("textbox", { name: "Name of core" })).not.toBeInTheDocument();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Rename Core banking" }));
      await user.clear(screen.getByRole("textbox", { name: "Name of core" }));
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.getByRole("textbox", { name: "Name of core" })).toHaveAccessibleDescription("Enter a name");
      expect(writes).toEqual([]);

      await user.type(screen.getByRole("textbox", { name: "Name of core" }), "Core team");
      await user.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("textbox", { name: "Name of core" })).not.toBeInTheDocument());
      expect(writes).toEqual([{ method: "PATCH", path: "/api/v1/teams/core", body: { name: "Core team" } }]);
    });

    it("closes the editor without sending for an unchanged name", async () => {
      const user = userEvent.setup();
      const { writes } = stubTeams();
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Rename Core banking" }));
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.queryByRole("textbox", { name: "Name of core" })).not.toBeInTheDocument();
      expect(writes).toEqual([]);
    });

    it("shows Team <id> no longer exists on a 404", async () => {
      const user = userEvent.setup();
      stubTeams(undefined, () => ({ status: 404, body: { type: "/problems/not-found", status: 404 } }));
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Rename Core banking" }));
      await user.type(screen.getByRole("textbox", { name: "Name of core" }), "!");
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Team core no longer exists");
    });
  });

  describe("delete", () => {
    it("disables Delete for a team that owns nodes, saying so", async () => {
      stubTeams();
      renderAt("/admin/teams");

      const button = await screen.findByRole("button", { name: "Delete Platform" });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("The team still owns nodes");
      expect(screen.getByRole("button", { name: "Delete Core banking" })).toBeEnabled();
    });

    it("asks first: Keep it sends nothing, Delete team sends DELETE", async () => {
      const user = userEvent.setup();
      const { writes } = stubTeams();
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Delete Core banking" }));
      const dialog = screen.getByRole("alertdialog", { name: "Delete team Core banking?" });
      await user.click(within(dialog).getByRole("button", { name: "Keep it" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(writes).toEqual([]);

      await user.click(screen.getByRole("button", { name: "Delete Core banking" }));
      await user.click(screen.getByRole("button", { name: "Delete team" }));
      await waitFor(() => expect(writes).toEqual([{ method: "DELETE", path: "/api/v1/teams/core", body: undefined }]));
    });

    it("shows <name> still owns <count> nodes on a 409 in-use", async () => {
      const user = userEvent.setup();
      stubTeams(undefined, () => ({ status: 409, body: { type: "/problems/in-use", title: "Conflict", status: 409, count: 3 } }));
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Delete Core banking" }));
      await user.click(screen.getByRole("button", { name: "Delete team" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Core banking still owns 3 nodes");
    });

    it("shows Couldn't delete the team on another error", async () => {
      const user = userEvent.setup();
      stubTeams(undefined, () => ({ status: 500, body: { title: "Internal Server Error", status: 500 } }));
      renderAt("/admin/teams");

      await user.click(await screen.findByRole("button", { name: "Delete Core banking" }));
      await user.click(screen.getByRole("button", { name: "Delete team" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't delete the team");
    });
  });
});
