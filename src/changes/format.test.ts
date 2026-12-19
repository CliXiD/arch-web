import { describe, expect, it } from "vitest";

import type { Me } from "../api/me";
import { adminMe, cabMe, pendingApproval, requesterMe, serviceMe, shopEditorMe, submittedCR, viewerMe } from "../test/changes";
import { canDecide } from "./format";

describe("canDecide", () => {
  const cab = pendingApproval();
  const shop = pendingApproval("shop");
  const shopDecided = { ...shop, status: "reject" as const, decided_by: "shop-sub", decided_by_name: "shop-editor" };
  const cabShopEditor = { ...shopEditorMe, roles: ["viewer", "editor", "cab"] };
  const shopViewer = { ...viewerMe, teams: ["shop"] };
  const shopAdmin = { ...adminMe, teams: ["shop"] };

  it.each([
    ["an editor of the team", shopEditorMe, shop, true],
    ["an editor of the team that already decided", shopEditorMe, shopDecided, true],
    ["an admin in the team", shopAdmin, shop, true],
    ["an editor of the team for the CAB", shopEditorMe, cab, false],
    ["a cab member for the CAB", cabMe, cab, true],
    ["a cab member for a team", cabMe, shop, false],
    ["an admin without cab for the CAB", adminMe, cab, false],
    ["an admin outside the team", adminMe, shop, false],
    ["a viewer of the team", shopViewer, shop, false],
    ["an editor with cab, for both", cabShopEditor, shop, true],
    ["the requester for the CAB", { ...requesterMe, roles: ["viewer", "editor", "cab"], teams: ["shop"] }, cab, false],
    ["the requester for the team", { ...requesterMe, roles: ["viewer", "editor", "cab"], teams: ["shop"] }, shop, false],
    ["a service account for the CAB", serviceMe, cab, false],
    ["a service account for the team", serviceMe, shop, false],
    ["nobody signed in", undefined, cab, false],
  ])("on a submitted CR: %s → %s", (_, me, approval, want) => {
    expect(canDecide(me as Me | undefined, submittedCR, approval)).toBe(want);
  });

  it.each(["draft", "approved", "rejected", "cancelled"] as const)("is false for everyone on a %s CR", (status) => {
    const cr = { ...submittedCR, status };
    expect(canDecide(cabMe as Me, cr, cab)).toBe(false);
    expect(canDecide(shopEditorMe as Me, cr, shop)).toBe(false);
  });
});
