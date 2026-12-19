import { describe, expect, it } from "vitest";

import { editorMe } from "../test/fakeAuth";
import { isCurrent, type NavEntry, navEntries, visibleEntries } from "./nav";

const everyone: NavEntry = { label: "Landscape", to: "/", match: ["/", "/landscape"] };
const admins: NavEntry = { label: "Admin", to: "/admin", match: ["/admin/*"], roles: ["admin"] };

describe("visibleEntries", () => {
  it.each([
    { roles: editorMe.roles, shown: ["Landscape"] },
    { roles: ["admin"], shown: ["Landscape", "Admin"] },
    { roles: [], shown: ["Landscape"] },
  ])("shows $shown for roles $roles", ({ roles, shown }) => {
    expect(visibleEntries([everyone, admins], roles).map((e) => e.label)).toEqual(shown);
  });
});

describe("isCurrent", () => {
  it.each([
    { entry: everyone, pathname: "/", current: true },
    { entry: everyone, pathname: "/landscape", current: true },
    { entry: everyone, pathname: "/impact/prod/orders-api", current: false },
    { entry: everyone, pathname: "/some/route", current: false },
    { entry: admins, pathname: "/admin", current: true },
    { entry: admins, pathname: "/admin/types", current: true },
    { entry: admins, pathname: "/administrators", current: false },
  ])("is $current for $entry.label on $pathname", ({ entry, pathname, current }) => {
    expect(isCurrent(entry, pathname)).toBe(current);
  });
});

describe("navEntries", () => {
  it("has Landscape and Change requests for everyone, Approvals for editors and cab members, then Admin for admins", () => {
    expect(navEntries.map((e) => [e.label, e.to, e.roles])).toEqual([
      ["Landscape", "/", undefined],
      ["Change requests", "/changes", undefined],
      ["Approvals", "/approvals", ["editor", "cab"]],
      ["Admin", "/admin/teams", ["admin"]],
    ]);
  });

  it.each([
    { pathname: "/changes", current: "Change requests" },
    { pathname: "/changes/new", current: "Change requests" },
    { pathname: "/changes/cr-1", current: "Change requests" },
    { pathname: "/", current: "Landscape" },
    { pathname: "/approvals", current: "Approvals" },
    { pathname: "/admin", current: "Admin" },
    { pathname: "/admin/teams", current: "Admin" },
  ])("marks only $current current on $pathname", ({ pathname, current }) => {
    expect(navEntries.filter((e) => isCurrent(e, pathname)).map((e) => e.label)).toEqual([current]);
  });
});
