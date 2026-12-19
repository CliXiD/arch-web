import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { draftCR, ordersApiNode, ordersEditorMe, viewerMe } from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const created = { ...draftCR, id: 12, display_id: "CR-12", title: "Upgrade orders-api" };

/** Stubs the new-CR page's reads; create answers the POST. Returns the mock. */
function stubNew(create: (body: unknown) => Reply, me: unknown = ordersEditorMe) {
  return stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/environments": { body: environments },
    "/api/v1/nodes": { body: { items: [ordersApiNode], next_cursor: null } },
    "/api/v1/nodes/prod/orders-api": { body: ordersApiNode },
    "/api/v1/change-requests": async (_url, request) => create(await request.json()),
    "/api/v1/change-requests/12": { body: created, headers: { ETag: '"1"' } },
  });
}

/** Fills every field but the targets and environment. */
function fillTexts() {
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Upgrade orders-api" } });
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Roll out 2.4" } });
  fireEvent.change(screen.getByLabelText("Planned start"), { target: { value: "2027-01-10T08:00" } });
  fireEvent.change(screen.getByLabelText("Planned end"), { target: { value: "2027-01-10T09:00" } });
  fireEvent.change(screen.getByLabelText("Implementation plan"), { target: { value: "helm upgrade" } });
  fireEvent.change(screen.getByLabelText("Rollback plan"), { target: { value: "helm rollback" } });
}

describe("new change request form", () => {
  it("enables the target picker once an environment is chosen and searches that environment", async () => {
    const user = userEvent.setup();
    const fetchMock = stubNew(() => ({ status: 201, body: created }));
    renderAt("/changes/new");

    const targets = await screen.findByLabelText("Targets");
    expect(targets).toBeDisabled();
    await screen.findByRole("option", { name: "prod" });
    await user.selectOptions(screen.getByLabelText("Environment"), "prod");
    expect(targets).toBeEnabled();

    await user.type(targets, "orders");
    expect(await screen.findByRole("button", { name: "Add Orders API (orders-api)" })).toBeInTheDocument();
    const search = requestedUrls(fetchMock).find((u) => u.pathname === "/api/v1/nodes");
    expect(search?.searchParams.get("environment")).toBe("prod");
    expect(search?.searchParams.get("limit")).toBe("20");

    await user.click(screen.getByRole("button", { name: "Add Orders API (orders-api)" }));
    expect(within(screen.getByRole("list", { name: "Selected targets" })).getByText("Orders API (orders-api)")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Environment"), "dev");
    expect(screen.queryByRole("list", { name: "Selected targets" })).not.toBeInTheDocument();
  });

  it("saves the chosen environment and target and opens the new change request", async () => {
    const user = userEvent.setup();
    let sent: Record<string, unknown> | undefined;
    stubNew((body) => {
      sent = body as Record<string, unknown>;
      return { status: 201, body: created, headers: { ETag: '"1"' } };
    });
    renderAt("/changes/new");

    await screen.findByRole("option", { name: "prod" });
    await user.selectOptions(screen.getByLabelText("Environment"), "prod");
    await user.type(screen.getByLabelText("Targets"), "orders");
    await user.click(await screen.findByRole("button", { name: "Add Orders API (orders-api)" }));
    fillTexts();
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByRole("heading", { name: "CR-12: Upgrade orders-api" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/changes/12");
    expect(sent).toMatchObject({
      title: "Upgrade orders-api",
      environment: "prod",
      targets: ["orders-api"],
      implementation_plan: "helm upgrade",
      rollback_plan: "helm rollback",
      external_ref: null,
    });
    expect(new Date(String(sent?.planned_start)).toISOString()).toBe(new Date("2027-01-10T08:00").toISOString());
    expect(String(sent?.planned_end)).toMatch(/Z$/);
  });

  it("shows a 422 message by its field and announces the summary", async () => {
    const user = userEvent.setup();
    stubNew(() => ({
      status: 422,
      body: {
        type: "/problems/validation",
        title: "Unprocessable Entity",
        status: 422,
        detail: "validation failed",
        errors: [
          { location: "body.planned_end", message: "must be after planned_start" },
          { location: "body.rollback_plan", message: "looks like a secret" },
        ],
      },
    }));
    renderAt("/changes/new");

    await screen.findByRole("option", { name: "prod" });
    await user.selectOptions(screen.getByLabelText("Environment"), "prod");
    fillTexts();
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Fix the highlighted fields");
    const end = screen.getByLabelText("Planned end");
    expect(end).toHaveAttribute("aria-invalid", "true");
    expect(end).toHaveAccessibleDescription("must be after planned_start");
    expect(screen.getByLabelText("Rollback plan")).toHaveAccessibleDescription("looks like a secret");
    expect(screen.getByLabelText("Title")).not.toHaveAttribute("aria-invalid");
    expect(window.location.pathname).toBe("/changes/new");
  });

  it("tells a viewer that creating needs the editor role", async () => {
    stubNew(() => ({ status: 201, body: created }), viewerMe);
    renderAt("/changes/new");
    expect(await screen.findByText("You need the editor role to create a change request")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText("Title")).not.toBeInTheDocument());
  });
});
