import { describe, expect, it } from "vitest";

import type { Me } from "../api/me";
import { adminMe, ordersEditorMe, shopEditorMe, viewerMe } from "../test/changes";
import { canEditNode } from "./access";

describe("canEditNode", () => {
  it.each<[string, unknown, boolean]>([
    ["an admin with no teams", adminMe, true],
    ["an editor whose teams include the owner", ordersEditorMe, true],
    ["an editor of another team", shopEditorMe, false],
    ["a viewer", viewerMe, false],
    ["a viewer in the owner team", { ...viewerMe, teams: ["orders"] }, false],
    ["an unknown user", undefined, false],
  ])("for %s", (_who, me, want) => {
    expect(canEditNode(me as Me | undefined, "orders")).toBe(want);
  });
});
