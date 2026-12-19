import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { ChangeRequestDetail } from "../api/changes";
import { App } from "../App";
import { retiredClass } from "../impact/criticality";
import {
  adminMe,
  draftCR,
  ordersApiNode,
  ordersEditorMe,
  requesterMe,
  submittedCR,
  unrelatedEditorMe,
  viewerMe,
} from "../test/changes";
import { fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";
import { environments } from "../test/impact";
import { driftMessage } from "./ChangeRequestPage";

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
    let answer: (reply: Reply) => void = () => {};
    stubCR(() => new Promise<Reply>((resolve) => (answer = resolve)));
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
