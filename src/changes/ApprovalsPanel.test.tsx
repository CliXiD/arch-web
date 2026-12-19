import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { ChangeRequestDetail, RequiredApproval } from "../api/changes";
import { App } from "../App";
import {
  cabMe,
  closedCR,
  condition,
  failedCR,
  implementedCR,
  ordersApiNode,
  pendingApproval,
  requesterMe,
  serviceMe,
  shopEditorMe,
  submittedCR,
  viewerMe,
} from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { closedMessage, onlyCabMessage } from "./ApprovalsPanel";
import { formatTime } from "./format";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

/** team's decision (the CAB's when team is undefined), by `<team>-editor` or `cab`. */
const decided = (
  team: string | undefined,
  status: RequiredApproval["status"],
  changes: Partial<RequiredApproval> = {},
): RequiredApproval => ({
  ...pendingApproval(team),
  status,
  decided_by: `${team ?? "cab"}-sub`,
  decided_by_name: team === undefined ? "cab" : `${team}-editor`,
  decided_at: "2026-12-03T10:00:00Z",
  ...changes,
});

const ordersConditions = [
  { id: "team-orders-1", text: "Deploy after 18:00" },
  { id: "team-orders-2", text: "Notify the orders on-call" },
];

/** CR 7, submitted: the CAB pending, orders approved with two conditions, shop rejected. */
const reviewedCR: ChangeRequestDetail = {
  ...submittedCR,
  required_approvals: [
    pendingApproval(),
    decided("orders", "approve_with_conditions", { conditions: ordersConditions }),
    decided("shop", "reject", { reason: "Peak season" }),
  ],
  conditions: ordersConditions.map((c) => condition(c.id, c.text, "orders")),
};

/** reviewedCR approved by the CAB with one condition, while shop is still pending. */
const approvedCR: ChangeRequestDetail = {
  ...reviewedCR,
  status: "approved",
  version: 3,
  required_approvals: [
    decided(undefined, "approve_with_conditions", {
      conditions: [{ id: "cab-1", text: "Run the smoke tests" }],
      reason: "Urgent fix",
    }),
    decided("orders", "approve_with_conditions", { conditions: ordersConditions }),
    pendingApproval("shop"),
  ],
  conditions: [
    condition("cab-1", "Run the smoke tests"),
    ...reviewedCR.conditions,
  ],
};

/** Stubs /me, CR 7 and its target; decisions answer with decide. */
function stubCR(cr: ChangeRequestDetail, me: unknown, decide?: (request: Request) => Reply | Promise<Reply>) {
  return stubApi({
    "/api/v1/me": { body: me },
    "/api/v1/change-requests/7": { body: cr, headers: { ETag: `"${cr.version}"` } },
    "/api/v1/nodes/prod/orders-api": { body: ordersApiNode },
    ...(decide ? { "/api/v1/change-requests/7/decisions": (_: URL, request: Request) => decide(request) } : {}),
  });
}

const decisionButtons = ["Approve", "Approve with conditions", "Reject"];
const buttonsIn = (row: HTMLElement) =>
  within(row)
    .queryAllByRole("button")
    .map((b) => b.textContent);
const decisionsSent = (fetchMock: ReturnType<typeof stubApi>) =>
  requestedUrls(fetchMock).filter((u) => u.pathname.endsWith("/decisions")).length;

describe("approvals panel", () => {
  it("shows every approver with its decision, the CAB first", async () => {
    stubCR(reviewedCR, viewerMe);
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    const rows = within(within(panel).getByRole("list", { name: "Approvers" })).getAllByRole("listitem", { name: /./ });
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual(["CAB", "orders", "shop"]);
    expect(rows[0]).toHaveTextContent("Pending");
    expect(rows[1]).toHaveTextContent("Approved with conditions");
    expect(rows[1]).toHaveTextContent("by orders-editor");
    expect(
      within(within(rows[1]!).getByRole("list", { name: "Conditions of orders" }))
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Deploy after 18:00", "Notify the orders on-call"]);
    expect(rows[2]).toHaveTextContent("Rejected");
    expect(rows[2]).toHaveTextContent("Peak season");
    expect(screen.queryByText(onlyCabMessage)).not.toBeInTheDocument();
    expect(within(panel).queryByRole("heading", { name: "Conditions" })).not.toBeInTheDocument();
  });

  it("says when only the CAB must approve", async () => {
    stubCR({ ...submittedCR, required_approvals: [pendingApproval()] }, viewerMe);
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    expect(within(panel).getByText(onlyCabMessage)).toBeInTheDocument();
  });

  it("shows no panel on a draft", async () => {
    stubCR({ ...submittedCR, status: "draft", snapshot: null, required_approvals: [] }, viewerMe);
    renderAt("/changes/7");
    await screen.findByRole("heading", { name: "CR-7: Upgrade orders-api" });
    expect(screen.queryByRole("region", { name: "Approvals" })).not.toBeInTheDocument();
  });

  it("names the teams the CAB overrode and lists every condition with who set it", async () => {
    stubCR(
      {
        ...approvedCR,
        required_approvals: [approvedCR.required_approvals[0]!, decided("orders", "reject", { reason: "No" }), pendingApproval("shop")],
      },
      viewerMe,
    );
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    expect(within(panel).getByText("Approved by the CAB while these teams were pending: shop")).toBeInTheDocument();
    expect(within(panel).getByText("Approved by the CAB while these teams objected: orders")).toBeInTheDocument();
    const conditions = within(panel).getByRole("region", { name: "Conditions" });
    expect(
      within(conditions)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Run the smoke tests set by cab (CAB)",
      "Deploy after 18:00 set by orders-editor (team orders)",
      "Notify the orders on-call set by orders-editor (team orders)",
    ]);
  });

  it("shows who acknowledged each condition once implemented", async () => {
    stubCR(implementedCR, viewerMe);
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    const items = within(within(panel).getByRole("region", { name: "Conditions" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item).toHaveTextContent(`acknowledged by Orders Editor, ${formatTime("2026-12-04T18:30:00Z")}`);
    }
    expect(items[0]).toHaveTextContent("Run the smoke tests set by cab (CAB)");
  });

  it.each([
    ["failed", failedCR],
    ["closed", closedCR],
  ])("keeps listing the conditions of a %s CR", async (_status, cr) => {
    stubCR(cr, viewerMe);
    renderAt("/changes/7");
    const panel = await screen.findByRole("region", { name: "Approvals" });
    expect(within(within(panel).getByRole("region", { name: "Conditions" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("does not claim an acknowledgement before the CR is implemented", async () => {
    stubCR(failedCR, viewerMe);
    renderAt("/changes/7");
    const panel = await screen.findByRole("region", { name: "Approvals" });
    expect(within(panel).queryByText(/acknowledged by/)).not.toBeInTheDocument();
  });

  it.each([
    ["a shop editor", shopEditorMe, ["shop"]],
    ["a cab member", cabMe, ["CAB"]],
    ["the requester, even with cab and shop", { ...requesterMe, roles: ["viewer", "editor", "cab"], teams: ["shop"] }, []],
    ["a viewer of shop", { ...viewerMe, teams: ["shop"] }, []],
    ["a service account", serviceMe, []],
  ])("gives decision buttons to %s only on the rows they may decide", async (_, me, allowed) => {
    stubCR(reviewedCR, me);
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    for (const name of ["CAB", "orders", "shop"]) {
      const row = within(panel).getByRole("listitem", { name });
      expect(buttonsIn(row)).toEqual(allowed.includes(name) ? decisionButtons : []);
    }
  });

  it.each([
    ["a shop editor", shopEditorMe],
    ["a cab member", cabMe],
  ])("gives %s no buttons on an approved CR", async (_, me) => {
    stubCR(approvedCR, me);
    renderAt("/changes/7");

    const panel = await screen.findByRole("region", { name: "Approvals" });
    expect(within(panel).queryAllByRole("button")).toEqual([]);
  });
});

describe("decision form", () => {
  it("records a decision and shows the answer", async () => {
    const user = userEvent.setup();
    let body: unknown;
    stubCR(reviewedCR, shopEditorMe, async (request) => {
      body = await request.json();
      return {
        status: 201,
        body: { ...reviewedCR, required_approvals: [pendingApproval(), reviewedCR.required_approvals[1]!, decided("shop", "approve")] },
        headers: { ETag: '"2"' },
      };
    });
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Approve with conditions" }));
    await user.type(within(row).getByLabelText("Conditions"), "  Deploy after 18:00 {Enter}{Enter}Freeze writes");
    await user.type(within(row).getByLabelText("Reason (optional)"), "Fine by us");
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    expect(await within(row).findByText("Approved")).toBeInTheDocument();
    expect(body).toEqual({
      as: "team",
      team: "shop",
      decision: "approve_with_conditions",
      conditions: ["Deploy after 18:00", "Freeze writes"],
      reason: "Fine by us",
    });
    expect(within(row).queryByRole("button", { name: "Record decision" })).not.toBeInTheDocument();
  });

  it("asks for a condition before sending", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(reviewedCR, shopEditorMe, () => ({ status: 201, body: reviewedCR }));
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Approve with conditions" }));
    await user.type(within(row).getByLabelText("Conditions"), "   ");
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    expect(within(row).getByRole("alert")).toHaveTextContent("Fix the highlighted fields");
    const field = within(row).getByLabelText("Conditions");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(expect.stringContaining("Add at least one condition"));
    expect(decisionsSent(fetchMock)).toBe(0);

    await user.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(buttonsIn(row)).toEqual(decisionButtons);
  });

  it("asks for a reason before sending a reject", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(reviewedCR, shopEditorMe, () => ({ status: 201, body: reviewedCR }));
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Reject" }));
    expect(within(row).queryByLabelText("Conditions")).not.toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    expect(within(row).getByRole("alert")).toHaveTextContent("Fix the highlighted fields");
    const field = within(row).getByLabelText("Reason");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Give a reason");
    expect(decisionsSent(fetchMock)).toBe(0);
  });

  it("asks the CAB for a reason while teams are pending or objected, naming them", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(
      { ...reviewedCR, required_approvals: [...reviewedCR.required_approvals, pendingApproval("web")] },
      cabMe,
      () => ({ status: 201, body: approvedCR }),
    );
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "CAB" });
    await user.click(within(row).getByRole("button", { name: "Approve" }));
    expect(within(row).getByText(/Pending teams: web\. Teams that objected: shop\./)).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Record decision" }));
    expect(within(row).getByLabelText("Reason")).toHaveAccessibleDescription("Give a reason");
    expect(decisionsSent(fetchMock)).toBe(0);
  });

  it("shows a secret found by the API under Reason", async () => {
    const user = userEvent.setup();
    stubCR(reviewedCR, shopEditorMe, () => ({
      status: 422,
      body: {
        type: "/problems/secret-detected",
        title: "Unprocessable Entity",
        status: 422,
        detail: "fields look like secrets",
        errors: [{ location: "body.reason", message: "looks like a secret" }],
      },
    }));
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Reject" }));
    await user.type(within(row).getByLabelText("Reason"), "key AKIAABCDEFGHIJKLMNOP");
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    const field = within(row).getByLabelText("Reason");
    expect(await within(row).findByText("looks like a secret")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("looks like a secret");
    expect(within(row).getByRole("alert")).toHaveTextContent("Fix the highlighted fields");
  });

  it("explains a 409 and reloads the change request", async () => {
    const user = userEvent.setup();
    const fetchMock = stubCR(reviewedCR, shopEditorMe, () => ({
      status: 409,
      body: { type: "/problems/decision-closed", title: "Conflict", status: 409, detail: "closed" },
    }));
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Approve" }));
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    const alert = await within(row).findByRole("alert");
    expect(alert).toHaveTextContent(closedMessage);
    const reads = () => requestedUrls(fetchMock).filter((u) => u.pathname === "/api/v1/change-requests/7").length;
    const before = reads();
    await user.click(within(alert).getByRole("button", { name: "Reload" }));
    await expect.poll(reads).toBe(before + 1);
  });

  it("explains a 403", async () => {
    const user = userEvent.setup();
    stubCR(reviewedCR, shopEditorMe, () => ({
      status: 403,
      body: { type: "/problems/forbidden", title: "Forbidden", status: 403, detail: "requires an editor of team shop" },
    }));
    renderAt("/changes/7");

    const row = await screen.findByRole("listitem", { name: "shop" });
    await user.click(within(row).getByRole("button", { name: "Approve" }));
    await user.click(within(row).getByRole("button", { name: "Record decision" }));

    expect(await within(row).findByRole("alert")).toHaveTextContent("You can't decide for this approver");
  });
});
