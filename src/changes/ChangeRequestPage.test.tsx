import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { ChangeRequestDetail } from "../api/changes";
import { App } from "../App";
import { retiredClass } from "../impact/criticality";
import {
  adminMe,
  approvedCR,
  cabMe,
  closedCR,
  draftCR,
  failedCR,
  implementedCR,
  ordersApiNode,
  ordersEditorMe,
  requesterMe,
  serviceMe,
  submittedCR,
  unrelatedEditorMe,
  viewerMe,
} from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { driftMessage } from "./ChangeRequestPage";
import { formatTime } from "./format";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

const notFound: Reply = {
  status: 404,
  body: { type: "/problems/not-found", title: "Not Found", status: 404, detail: "change request not found" },
};

/** Stubs /me, CR 7 (cr, or a function of the request) and its target node; transitions answer with transition. */
function stubCR(
  cr: ChangeRequestDetail | (() => Reply | Promise<Reply>),
  { me = ordersEditorMe, transition, node = { body: ordersApiNode } }: { me?: unknown; transition?: () => Reply; node?: Reply } = {},
) {
  return stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/environments": { body: environments },
    "/api/v1/change-requests/7": typeof cr === "function" ? cr : { body: cr, headers: { ETag: `"${cr.version}"` } },
    "/api/v1/nodes/prod/orders-api": node,
    ...(transition ? { "/api/v1/change-requests/7/transitions": transition } : {}),
  });
}

describe("change request page", () => {
  it("shows a submitted CR's snapshot grouped by team, upstream first", async () => {
    stubCR(submittedCR);
    renderAt("/changes/7");

    expect(await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" })).toBeInTheDocument();
    const upstream = screen.getByRole("region", { name: "Upstream (impacted)" });
    const downstream = screen.getByRole("region", { name: "Downstream (dependencies)" });
    expect(upstream.compareDocumentPosition(downstream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      within(upstream)
        .getAllByRole("heading", { level: 5 })
        .map((h) => h.textContent),
    ).toEqual(["billing (1)", "shop (1)"]);
    expect(
      within(downstream)
        .getAllByRole("heading", { level: 5 })
        .map((h) => h.textContent),
    ).toEqual(["orders (1)", "platform (1)"]);

    const webShop = within(within(upstream).getByRole("region", { name: "shop (1)" })).getByRole("listitem");
    expect(webShop).toHaveTextContent("Web shop");
    expect(webShop).toHaveTextContent("web-shop");
    expect(webShop).toHaveTextContent("Distance 1");
    expect(webShop).toHaveTextContent("Criticality: High");
    expect(within(webShop).getByText("Retired")).toBeInTheDocument();
    expect(webShop).toHaveClass(retiredClass);
    expect(within(upstream).getByRole("region", { name: "billing (1)" })).toHaveTextContent("Distance 2");

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText("The impact is taken when the change request is submitted.")).not.toBeInTheDocument();
  });

  it("summarises the upstream criticality and the highest one", async () => {
    stubCR(submittedCR);
    renderAt("/changes/7");

    const summary = await screen.findByRole("region", { name: "Upstream nodes by criticality" });
    const counts = Object.fromEntries(
      within(summary)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(counts).toEqual({ Critical: "1", High: "1", Medium: "0", Low: "0", "Not set": "0" });
    expect(within(summary).getByText("Highest criticality impacted")).toHaveTextContent(
      "Highest criticality impacted Criticality: Critical",
    );
  });

  it("links each target to its impact view", async () => {
    stubCR(submittedCR);
    renderAt("/changes/7");
    const link = await screen.findByRole("link", { name: "Orders API (orders-api)" });
    expect(link).toHaveAttribute("href", "/impact/prod/orders-api");
  });

  it("marks a deleted target", async () => {
    stubCR(draftCR, { node: { status: 404, body: { type: "/problems/not-found", status: 404 } } });
    renderAt("/changes/7");
    const targets = await screen.findByRole("region", { name: "Targets" });
    expect(await within(targets).findByText("(deleted)")).toBeInTheDocument();
    expect(within(targets).getByRole("link", { name: "orders-api" })).toHaveAttribute("href", "/impact/prod/orders-api");
  });

  it("warns in a status region when the model changed since the snapshot", async () => {
    stubCR({ ...submittedCR, snapshot: { ...submittedCR.snapshot!, model_changed_since: true } });
    renderAt("/changes/7");
    await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" });
    expect(screen.getByRole("status")).toHaveTextContent(driftMessage);
    expect(driftMessage).toBe(
      "The model has changed since this CR was submitted. Withdraw and resubmit to refresh the impact.",
    );
  });

  it("explains that a draft has no impact yet", async () => {
    stubCR(draftCR);
    renderAt("/changes/7");
    expect(await screen.findByText("The impact is taken when the change request is submitted.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Upstream (impacted)" })).not.toBeInTheDocument();
  });

  it("shows loading, then not found", async () => {
    // The reply exists before the request is sent, so answer works whenever the request goes out.
    let answer: (reply: Reply) => void = () => {};
    const reply = new Promise<Reply>((resolve) => (answer = resolve));
    stubCR(() => reply);
    renderAt("/changes/7");
    expect(await screen.findByText("Loading change request…")).toHaveAttribute("role", "status");
    answer(notFound);
    expect(await screen.findByText("Change request not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to change requests" })).toHaveAttribute("href", "/changes");
  });

  it("offers Try again on an error", async () => {
    let fail = true;
    stubCR(() =>
      fail
        ? { status: 500, body: { type: "about:blank", title: "Internal Server Error", status: 500 } }
        : { body: draftCR, headers: { ETag: '"1"' } },
    );
    renderAt("/changes/7");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load change requests");
    fail = false;
    await userEvent.setup().click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" })).toBeInTheDocument();
  });
});

describe("change request actions", () => {
  const draftActions = ["Edit", "Submit", "Cancel change request"];
  const submittedActions = ["Withdraw", "Cancel change request"];
  const allActions = ["Edit", "Submit", "Withdraw", "Cancel change request"];

  async function visibleActions(cr: ChangeRequestDetail, me: unknown) {
    stubCR(cr, { me });
    const view = renderAt("/changes/7");
    await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" });
    // The target's owner decides for editors: wait until it is known.
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    const names = allActions.filter((name) => screen.queryByRole("button", { name }));
    view.unmount();
    return names;
  }

  it.each([
    ["the requester", requesterMe, true],
    ["an editor of a target's team", ordersEditorMe, true],
    ["an admin", adminMe, true],
    ["a viewer", viewerMe, false],
    ["an editor of an unrelated team", unrelatedEditorMe, false],
  ])("for %s", async (_who, me, allowed) => {
    expect(await visibleActions(draftCR, me)).toEqual(allowed ? draftActions : []);
    expect(await visibleActions(submittedCR, me)).toEqual(allowed ? submittedActions : []);
  });

  it("asks in the page before cancelling", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(draftCR, { transition: () => ({ body: { ...draftCR, status: "cancelled", version: 2 } }) });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Cancel change request" }));
    expect(screen.getByText("Cancel this change request? This can't be undone.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByText("Cancel this change request? This can't be undone.")).not.toBeInTheDocument();
    expect(requestedUrls(fetchMock).some((u) => u.pathname.endsWith("/transitions"))).toBe(false);

    await user.click(screen.getByRole("button", { name: "Cancel change request" }));
    await user.click(screen.getByRole("button", { name: "Cancel change request" }));
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    const sent = fetchMock.mock.calls.map(([r]) => r as Request).find((r) => r.url.endsWith("/transitions"));
    expect(sent?.headers.get("If-Match")).toBe('"1"');
  });

  it("offers Reload after a 412 and reads the change request again", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(draftCR, {
      transition: () => ({
        status: 412,
        body: { type: "/problems/stale", title: "Precondition Failed", status: 412, detail: "If-Match is not the current version" },
      }),
    });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Submit" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Someone else changed this change request.");
    const reads = () => requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/change-requests/7").length;
    const before = reads();
    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    await expect.poll(reads).toBe(before + 1);
    expect(screen.queryByText("Someone else changed this change request.")).not.toBeInTheDocument();
  });

  it("explains a 409", async () => {
    const user = userEvent.setup();
    stubCR(draftCR, {
      transition: () => ({
        status: 409,
        body: { type: "/problems/invalid-transition", title: "Conflict", status: 409, detail: "not allowed" },
      }),
    });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This action isn't possible in the change request's current status");
    expect(within(alert).getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("edits a draft in place and shows newer values after a 412 and Reload", async () => {
    const user = userEvent.setup();
    let current: ChangeRequestDetail = draftCR;
    stubApi({
      "/api/v1/me": { body: ordersEditorMe },
      "/api/v1/environments": { body: environments },
      "/api/v1/nodes/prod/orders-api": { body: ordersApiNode },
      "/api/v1/change-requests/7": (_url, request) => {
        if (request.method === "PATCH") {
          return {
            status: 412,
            body: { type: "/problems/stale", title: "Precondition Failed", status: 412, detail: "If-Match is not the current version" },
          };
        }
        return { body: current, headers: { ETag: `"${current.version}"` } };
      },
    });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Upgrade orders-api");
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Mine");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Someone else changed this change request.")).toBeInTheDocument();
    current = { ...draftCR, title: "Theirs", version: 2 };
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(await screen.findByDisplayValue("Theirs")).toBe(screen.getByLabelText("Title"));
  });
});

describe("change request outcomes", () => {
  const outcomeActions = ["Mark as implemented", "Mark as failed", "Close"];
  const everyAction = ["Edit", "Submit", "Withdraw", "Cancel change request", ...outcomeActions];

  async function visibleActions(cr: ChangeRequestDetail, me: unknown) {
    stubCR(cr, { me });
    const view = renderAt("/changes/7");
    await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" });
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    const names = everyAction.filter((name) => screen.queryByRole("button", { name }));
    view.unmount();
    return names;
  }

  /** The bodies sent to /transitions, parsed. */
  async function sentBodies(fetchMock: ReturnType<typeof stubApi>) {
    const requests = fetchMock.mock.calls.map(([r]) => r as Request).filter((r) => r.url.endsWith("/transitions"));
    return Promise.all(requests.map((r) => r.clone().json()));
  }

  it.each([
    ["the requester", requesterMe],
    ["an editor of a target's team", ordersEditorMe],
    ["an admin", adminMe],
  ])("offers %s the outcomes of an approved CR next to Cancel", async (_who, me) => {
    expect(await visibleActions(approvedCR, me)).toEqual(["Cancel change request", "Mark as implemented", "Mark as failed"]);
  });

  it.each([
    ["a viewer", viewerMe],
    ["a cab viewer", cabMe],
    ["an editor of an unrelated team", unrelatedEditorMe],
  ])("hides the outcomes and Close of an approved CR from %s", async (_who, me) => {
    const shown = await visibleActions(approvedCR, me);
    expect(shown.filter((name) => outcomeActions.includes(name))).toEqual([]);
  });

  it.each([
    ["an implemented", implementedCR],
    ["a failed", failedCR],
  ])("offers Close of %s CR to a cab viewer and an editor of a target's team, not to a viewer", async (_what, cr) => {
    expect(await visibleActions(cr, cabMe)).toEqual(["Close"]);
    expect(await visibleActions(cr, ordersEditorMe)).toEqual(["Close"]);
    expect(await visibleActions(cr, viewerMe)).toEqual([]);
    expect(await visibleActions(cr, { ...serviceMe, roles: ["viewer", "cab"], teams: [] })).toEqual([]);
  });

  it.each([
    ["closed", closedCR],
    ["cancelled", { ...approvedCR, status: "cancelled" as const }],
  ])("shows no action on a %s CR, even to an admin", async (_what, cr) => {
    for (const me of [adminMe, ordersEditorMe, requesterMe, cabMe]) {
      expect(await visibleActions(cr, me)).toEqual([]);
    }
  });

  it("asks to confirm every condition before marking implemented", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(approvedCR, { transition: () => ({ body: implementedCR, headers: { ETag: '"4"' } }) });
    renderAt("/changes/7");
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    await user.click(await screen.findByRole("button", { name: "Mark as implemented" }));

    const form = screen.getByRole("form", { name: "Mark as implemented" });
    const boxes = within(form).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    for (const box of boxes) expect(box).not.toBeChecked();
    expect(within(form).getByLabelText("I confirm this condition was met: Run the smoke tests")).toBe(boxes[0]);
    expect(within(form).getByLabelText("I confirm this condition was met: Deploy after 18:00")).toBe(boxes[1]);

    await user.click(boxes[0]!);
    await user.click(within(form).getByRole("button", { name: "Mark as implemented" }));
    expect(await sentBodies(fetchMock)).toEqual([]);
    expect(within(form).getByRole("alert")).toHaveTextContent("Fix the highlighted fields");
    const group = within(form).getByRole("group", { name: "Conditions" });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAccessibleDescription("Confirm every condition");

    await user.click(boxes[1]!);
    await user.click(within(form).getByRole("button", { name: "Mark as implemented" }));
    expect(await screen.findByText("Implemented", { selector: "dd" })).toBeInTheDocument();
    expect(await sentBodies(fetchMock)).toEqual([{ to: "implemented", acknowledged_conditions: ["cab-1", "team-orders-1"] }]);
    const sent = fetchMock.mock.calls.map(([r]) => r as Request).find((r) => r.url.endsWith("/transitions"));
    expect(sent?.headers.get("If-Match")).toBe('"3"');
    expect(screen.queryByRole("form", { name: "Mark as implemented" })).not.toBeInTheDocument();
  });

  it("confirms plainly when the CR has no conditions, and goes back without sending", async () => {
    const user = userEvent.setup();
    const plain = { ...approvedCR, conditions: [] };
    const fetchMock = stubCR(plain, { transition: () => ({ body: { ...implementedCR, conditions: [] } }) });
    renderAt("/changes/7");
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    await user.click(await screen.findByRole("button", { name: "Mark as implemented" }));
    const form = screen.getByRole("form", { name: "Mark as implemented" });
    expect(within(form).getByText("Mark this change request as implemented?")).toBeInTheDocument();
    expect(within(form).queryByRole("checkbox")).not.toBeInTheDocument();

    await user.click(within(form).getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("form", { name: "Mark as implemented" })).not.toBeInTheDocument();
    expect(await sentBodies(fetchMock)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Mark as implemented" }));
    const again = screen.getByRole("form", { name: "Mark as implemented" });
    await user.click(within(again).getByRole("button", { name: "Mark as implemented" }));
    await expect.poll(() => sentBodies(fetchMock)).toEqual([{ to: "implemented", acknowledged_conditions: [] }]);
  });

  it("needs a note to mark failed", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(approvedCR, { transition: () => ({ body: failedCR, headers: { ETag: '"4"' } }) });
    renderAt("/changes/7");
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    await user.click(await screen.findByRole("button", { name: "Mark as failed" }));

    const form = screen.getByRole("form", { name: "Mark as failed" });
    const note = within(form).getByLabelText("What happened? Was it rolled back?");
    expect(note).toBeRequired();
    await user.type(note, "   ");
    await user.click(within(form).getByRole("button", { name: "Mark as failed" }));
    expect(await sentBodies(fetchMock)).toEqual([]);
    expect(within(form).getByRole("alert")).toHaveTextContent("Fix the highlighted fields");
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note).toHaveAccessibleDescription("Describe what happened");

    await user.clear(note);
    await user.type(note, "Rolled back at 18:40");
    await user.click(within(form).getByRole("button", { name: "Mark as failed" }));
    expect(await screen.findByText("Failed", { selector: "dd" })).toBeInTheDocument();
    expect(await sentBodies(fetchMock)).toEqual([{ to: "failed", note: "Rolled back at 18:40" }]);
  });

  it("shows a secret found by the API under the note", async () => {
    const user = userEvent.setup();
    stubCR(approvedCR, {
      transition: () => ({
        status: 422,
        body: {
          type: "/problems/secret-detected",
          title: "Unprocessable Entity",
          status: 422,
          detail: "fields look like secrets",
          errors: [{ location: "body.note", message: "looks like a secret" }],
        },
      }),
    });
    renderAt("/changes/7");
    await screen.findByRole("link", { name: "Orders API (orders-api)" });
    await user.click(await screen.findByRole("button", { name: "Mark as failed" }));
    const form = screen.getByRole("form", { name: "Mark as failed" });
    await user.type(within(form).getByLabelText("What happened? Was it rolled back?"), "see https://u:p@host");
    await user.click(within(form).getByRole("button", { name: "Mark as failed" }));

    expect(await within(form).findByText("looks like a secret")).toBeInTheDocument();
    const note = within(form).getByLabelText("What happened? Was it rolled back?");
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note).toHaveAccessibleDescription("looks like a secret");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("lets a cab viewer close an implemented CR after confirming", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(implementedCR, { me: cabMe, transition: () => ({ body: closedCR, headers: { ETag: '"5"' } }) });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Close" }));
    const confirm = screen.getByRole("group", { name: "Confirm close" });
    expect(confirm).toHaveTextContent("Close this change request? Nothing about it can change afterwards.");

    await user.click(within(confirm).getByRole("button", { name: "Keep it open" }));
    expect(screen.queryByRole("group", { name: "Confirm close" })).not.toBeInTheDocument();
    expect(await sentBodies(fetchMock)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Close change request" }));
    expect(await screen.findByText("Closed", { selector: "dd" })).toBeInTheDocument();
    expect(await sentBodies(fetchMock)).toEqual([{ to: "closed" }]);
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
  });

  it("explains a 409 on an outcome", async () => {
    const user = userEvent.setup();
    stubCR(implementedCR, {
      transition: () => ({
        status: 409,
        body: { type: "/problems/invalid-transition", title: "Conflict", status: 409, detail: "not allowed" },
      }),
    });
    renderAt("/changes/7");
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Close change request" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This action isn't possible in the change request's current status");
    expect(within(alert).getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });
});

describe("change request timeline", () => {
  it("lists every status change, oldest first, with who, when and the note", async () => {
    stubCR(failedCR, { me: viewerMe });
    renderAt("/changes/7");

    const region = await screen.findByRole("region", { name: "Timeline" });
    const items = within(within(region).getByRole("list", { name: "Timeline" })).getAllByRole("listitem");
    expect(items).toHaveLength(failedCR.timeline.length);
    failedCR.timeline.forEach((entry, i) => {
      expect(items[i]).toHaveTextContent(`by ${entry.by_name}, ${formatTime(entry.at)}`);
    });
    expect(items.map((li) => li.firstChild?.textContent)).toEqual(["Draft", "Submitted", "Approved", "Failed"]);
    expect(items[2]).toHaveTextContent("Urgent fix");
    expect(items[3]).toHaveTextContent("Rolled back at 18:40");
    expect(items[0]?.querySelector("p")).toBeNull();
  });

  it("shows the draft entry of a new CR", async () => {
    stubCR(draftCR, { me: viewerMe });
    renderAt("/changes/7");
    const list = await screen.findByRole("list", { name: "Timeline" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByRole("listitem")).toHaveTextContent("Draft by requester");
  });
});
