import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { formatTime } from "../changes/format";
import { auditPage1, auditPage2 } from "../test/admin";
import { adminMe, viewerMe } from "../test/changes";
import { editorMe, fakeAuthClient, type Reply, requestedUrls, stubApi, testConfig, testUser } from "../test/fakeAuth";

function renderAt(path: string) {
  window.history.replaceState(null, "", path);
  return render(<App config={testConfig} authClient={fakeAuthClient(testUser()).client} />);
}

/** Stubs /me with me and GET /history with history (auditPage1, then auditPage2 for cursor-2). */
function stubAudit(
  history: (url: URL) => Reply | Promise<Reply> = (url) => ({
    body: url.searchParams.get("cursor") === "cursor-2" ? auditPage2 : auditPage1,
  }),
  me: Reply = { body: adminMe },
) {
  return stubApi({ "/api/v1/me": me, "/api/v1/history": history });
}

/** The query of every GET /history request, in order. */
const historyQueries = (fetchMock: ReturnType<typeof stubApi>) =>
  requestedUrls(fetchMock)
    .filter((u) => u.pathname === "/api/v1/history")
    .map((u) => Object.fromEntries(u.searchParams));

const entries = () => within(screen.getByRole("list", { name: "Changes" })).getAllByRole("listitem");

/** The listed change whose text includes text. */
const entry = (text: string) => entries().find((li) => li.textContent?.includes(text))!;

describe("/admin/audit", () => {
  it("lists every change for an admin, newest first, with when, who, the entity and key, the action and the source", async () => {
    const fetchMock = stubAudit();
    renderAt("/admin/audit");

    expect(await screen.findByRole("heading", { name: "Audit" })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "Changes" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    const [update, create, remove] = items;
    const time = within(update!).getByText(formatTime("2026-12-19T10:04:05.123Z"));
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", "2026-12-19T10:04:05.123Z");
    expect(update).toHaveTextContent("editor");
    expect(update).toHaveTextContent("Updated");
    expect(update).toHaveTextContent("Node prod/payments-api");
    expect(within(update!).getByText("ui")).toBeInTheDocument();

    expect(create).toHaveTextContent("Created");
    expect(create).toHaveTextContent("Edge 0b0f8c4e-5a0f-4a37-9d35-9b2f1f6f0c11");
    expect(within(create!).getByText("api")).toBeInTheDocument();
    expect(remove).toHaveTextContent("Deleted");
    expect(remove).toHaveTextContent("Team core");
    expect(remove).toHaveTextContent("admin");

    expect(historyQueries(fetchMock)).toEqual([{ limit: "50" }]);
  });

  it("marks a service account's change with (service)", async () => {
    stubAudit();
    renderAt("/admin/audit");

    expect(await screen.findByText("arch-ci-platform (service)")).toBeInTheDocument();
    expect(screen.queryByText("editor (service)")).not.toBeInTheDocument();
  });

  it("expands and collapses an entry's field diff with Show changes / Hide changes", async () => {
    const user = userEvent.setup();
    stubAudit();
    renderAt("/admin/audit");

    await screen.findByRole("list", { name: "Changes" });
    const update = entry("prod/payments-api");
    const toggle = within(update).getByRole("button", { name: "Show changes" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(update).queryByRole("table")).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Hide changes");
    const rows = within(within(update).getByRole("table")).getAllByRole("row");
    expect(rows.map((r) => r.textContent)).toEqual(["FieldBeforeAfter", "namePaymentsPayments API"]);

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(update).queryByRole("table")).not.toBeInTheDocument();

    // A delete shows what was removed.
    const remove = entry("Team core");
    await user.click(within(remove).getByRole("button", { name: "Show changes" }));
    const removed = within(within(remove).getByRole("table")).getAllByRole("row");
    expect(removed.map((r) => r.textContent)).toEqual(["FieldBeforeAfter", "idcoreNone", "nameCore bankingNone"]);
  });

  it("renders values as text, never as HTML", async () => {
    const user = userEvent.setup();
    const html = "<img src=x onerror=alert(1)>";
    stubAudit(() => ({
      body: {
        items: [{ ...auditPage1.items[0], entity_key: html, after: { ...auditPage1.items[0]!.after, name: html } }],
        next_cursor: null,
      },
    }));
    renderAt("/admin/audit");

    await screen.findByRole("list", { name: "Changes" });
    await user.click(screen.getByRole("button", { name: "Show changes" }));
    expect(screen.getAllByText(html, { exact: false })).toHaveLength(2);
    expect(document.querySelector("img")).toBeNull();
  });

  it("loads the next page with its cursor, then hides Load more on the last page", async () => {
    const user = userEvent.setup();
    const fetchMock = stubAudit();
    renderAt("/admin/audit?source=ui");

    await screen.findByRole("list", { name: "Changes" });
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(entries()).toHaveLength(4));
    expect(entries()[3]).toHaveTextContent("Change request 7");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    expect(historyQueries(fetchMock)).toEqual([
      { source: "ui", limit: "50" },
      { source: "ui", limit: "50", cursor: "cursor-2" },
    ]);
  });

  it("disables Load more while the next page loads", async () => {
    const user = userEvent.setup();
    let answer: (reply: Reply) => void = () => {};
    stubAudit((url) =>
      url.searchParams.get("cursor") ? new Promise<Reply>((resolve) => (answer = resolve)) : { body: auditPage1 },
    );
    renderAt("/admin/audit");

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    expect(screen.getByRole("button", { name: "Load more" })).toBeDisabled();
    answer({ body: auditPage2 });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument());
  });

  it("says No changes match these filters on an empty page", async () => {
    stubAudit(() => ({ body: { items: [], next_cursor: null } }));
    renderAt("/admin/audit?actor=nobody");

    expect(await screen.findByText("No changes match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Changes" })).not.toBeInTheDocument();
  });

  it("shows Loading changes…, then Couldn't load the changes, whose Try again refetches", async () => {
    const user = userEvent.setup();
    let answer: (reply: Reply) => void = () => {};
    let calls = 0;
    stubAudit(() => (calls++ === 0 ? new Promise<Reply>((resolve) => (answer = resolve)) : { body: auditPage1 }));
    renderAt("/admin/audit");

    expect(await screen.findByText("Loading changes…")).toHaveAttribute("role", "status");
    answer({ status: 500, body: { title: "Internal Server Error", status: 500 } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the changes");
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("list", { name: "Changes" })).toBeInTheDocument();
  });

  it("offers Try again for a next page that failed, keeping the loaded entries", async () => {
    const user = userEvent.setup();
    let fail = true;
    const fetchMock = stubAudit((url) => {
      if (!url.searchParams.get("cursor")) return { body: auditPage1 };
      return fail ? { status: 500, body: { title: "Internal Server Error", status: 500 } } : { body: auditPage2 };
    });
    renderAt("/admin/audit");

    await user.click(await screen.findByRole("button", { name: "Load more" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the changes");
    expect(entries()).toHaveLength(3);
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(entries()).toHaveLength(4));
    expect(historyQueries(fetchMock).at(-1)).toEqual({ limit: "50", cursor: "cursor-2" });
  });

  it("fills the form from the URL and sends the filters, the dates as local midnights with To included", async () => {
    const fetchMock = stubAudit();
    renderAt("/admin/audit?entity=team&source=api&actor=editor&from=2026-12-01&to=2026-12-02");

    const form = await screen.findByRole("form", { name: "Filters" });
    expect(within(form).getByRole("textbox", { name: "Actor" })).toHaveValue("editor");
    expect(within(form).getByRole("combobox", { name: "Entity" })).toHaveValue("team");
    expect(within(form).getByRole("combobox", { name: "Source" })).toHaveValue("api");
    expect(within(form).getByLabelText("From")).toHaveValue("2026-12-01");
    expect(within(form).getByLabelText("To")).toHaveValue("2026-12-02");

    await screen.findByRole("list", { name: "Changes" });
    expect(historyQueries(fetchMock)).toEqual([
      {
        entity: "team",
        source: "api",
        actor: "editor",
        from: new Date(2026, 11, 1).toISOString(),
        to: new Date(2026, 11, 3).toISOString(),
        limit: "50",
      },
    ]);
  });

  it("ignores an unknown entity or source and malformed dates in the URL", async () => {
    const fetchMock = stubAudit();
    renderAt("/admin/audit?entity=planet&source=email&from=2026-13-01&to=yesterday&actor=admin");

    const form = await screen.findByRole("form", { name: "Filters" });
    expect(within(form).getByRole("combobox", { name: "Entity" })).toHaveValue("");
    expect(within(form).getByRole("combobox", { name: "Source" })).toHaveValue("");
    expect(within(form).getByLabelText("From")).toHaveValue("");
    expect(within(form).getByLabelText("To")).toHaveValue("");
    await screen.findByRole("list", { name: "Changes" });
    expect(historyQueries(fetchMock)).toEqual([{ actor: "admin", limit: "50" }]);
  });

  it("writes the set filters to the URL on Apply, drops the empty ones, and Back restores the previous view", async () => {
    const user = userEvent.setup();
    const fetchMock = stubAudit();
    renderAt("/admin/audit?source=ui");

    const form = await screen.findByRole("form", { name: "Filters" });
    await screen.findByRole("list", { name: "Changes" });
    await user.type(within(form).getByRole("textbox", { name: "Actor" }), " editor ");
    await user.selectOptions(within(form).getByRole("combobox", { name: "Entity" }), "Change request");
    await user.selectOptions(within(form).getByRole("combobox", { name: "Source" }), "Any");
    await user.type(within(form).getByLabelText("From"), "2026-12-01");
    await user.click(within(form).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(window.location.search).toBe("?actor=editor&entity=change_request&from=2026-12-01"));
    await waitFor(() =>
      expect(historyQueries(fetchMock).at(-1)).toEqual({
        actor: "editor",
        entity: "change_request",
        from: new Date(2026, 11, 1).toISOString(),
        limit: "50",
      }),
    );

    act(() => window.history.back());
    await waitFor(() => expect(window.location.search).toBe("?source=ui"));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Source" })).toHaveValue("ui"));
    expect(screen.getByRole("textbox", { name: "Actor" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Entity" })).toHaveValue("");
  });

  it("says From must be on or before To and sends no request when From is after To", async () => {
    const user = userEvent.setup();
    const fetchMock = stubAudit();
    renderAt("/admin/audit");

    const form = await screen.findByRole("form", { name: "Filters" });
    await screen.findByRole("list", { name: "Changes" });
    await user.type(within(form).getByLabelText("From"), "2026-12-03");
    await user.type(within(form).getByLabelText("To"), "2026-12-02");
    await user.click(within(form).getByRole("button", { name: "Apply" }));

    expect(within(form).getByRole("alert")).toHaveTextContent("From must be on or before To");
    expect(within(form).getByLabelText("From")).toHaveAttribute("aria-invalid", "true");
    expect(window.location.search).toBe("");
    expect(historyQueries(fetchMock)).toHaveLength(1);
  });

  it("says From must be on or before To, without a request, for such a URL", async () => {
    const fetchMock = stubAudit();
    renderAt("/admin/audit?from=2026-12-03&to=2026-12-02");

    expect(await screen.findByRole("alert")).toHaveTextContent("From must be on or before To");
    expect(screen.queryByText("Loading changes…")).not.toBeInTheDocument();
    expect(historyQueries(fetchMock)).toEqual([]);
  });

  it.each([
    ["an editor", editorMe],
    ["a viewer", viewerMe],
  ])("tells %s they need the admin role, without requesting the history", async (_, me) => {
    const fetchMock = stubAudit(undefined, { body: me });
    renderAt("/admin/audit");

    expect(await screen.findByText("You need the admin role")).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("heading", { name: "Audit" })).not.toBeInTheDocument();
    expect(historyQueries(fetchMock)).toEqual([]);
  });
});
