import type {
  ChangeRequest,
  ChangeRequestDetail,
  CRCondition,
  CRSnapshot,
  CRTimelineEntry,
  Node,
  RequiredApproval,
} from "../api/changes";
import type { Criticality, Lifecycle } from "../api/impact";
import { editorMe } from "./fakeAuth";

const impactNode = (
  id: string,
  name: string,
  owner: string,
  { lifecycle = null, criticality = null }: { lifecycle?: Lifecycle; criticality?: Criticality } = {},
) => ({ id, kind: "application" as const, type: "service", name, owner, tags: [], lifecycle, criticality });

/** The requester of the fixtures: an editor of team billing, which owns no target. */
export const requesterMe = { ...editorMe, subject: "requester-sub", name: "Requester", teams: ["billing"] };
/** An editor of orders, the owner of the fixtures' target orders-api. */
export const ordersEditorMe = { ...editorMe, subject: "orders-sub", name: "Orders Editor", teams: ["orders"] };
/** An editor of an unrelated team (platform). */
export const unrelatedEditorMe = editorMe;
export const adminMe = { ...editorMe, subject: "admin-sub", name: "Admin", roles: ["viewer", "editor", "admin"], teams: [] };
export const viewerMe = { ...editorMe, subject: "viewer-sub", name: "Viewer", roles: ["viewer"], teams: [] };
/** An editor of shop, an impacted team in the approval fixtures. */
export const shopEditorMe = { ...editorMe, subject: "shop-sub", name: "Shop Editor", teams: ["shop"] };
/** A viewer with the cab role. */
export const cabMe = { ...editorMe, subject: "cab-sub", name: "CAB member", roles: ["viewer", "cab"], teams: [] };
/** A service account of shop with every role. */
export const serviceMe = {
  ...editorMe,
  subject: "arch-ci-shop",
  name: "arch-ci-shop",
  roles: ["viewer", "editor", "admin", "cab"],
  teams: ["shop"],
  actor_kind: "service",
};

export const draftCR: ChangeRequestDetail = {
  id: 7,
  display_id: "CR-7",
  provider: "internal",
  external_ref: "CHG-100",
  external_url: null,
  change_type: "normal",
  status: "draft",
  title: "Upgrade orders-api",
  description: "Roll out version 2.4 of orders-api.",
  environment: "prod",
  targets: ["orders-api"],
  planned_start: "2027-01-10T08:00:00Z",
  planned_end: "2027-01-10T09:00:00Z",
  implementation_plan: "helm upgrade orders-api",
  rollback_plan: "helm rollback orders-api",
  requester: "requester-sub",
  requester_name: "requester",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  submitted_at: null,
  version: 1,
  snapshot: null,
  required_approvals: [],
  conditions: [],
  timeline: [{ status: "draft", at: "2026-12-01T10:00:00Z", by: "requester-sub", by_name: "requester", note: null }],
};

/**
 * The frozen impact of orders-api: upstream Web shop (shop, retired, high, distance 1) and Billing
 * API (billing, critical, distance 2); downstream Orders DB (orders, critical) and EKS prod
 * (platform, no criticality).
 */
export const snapshot: CRSnapshot = {
  taken_at: "2026-12-02T09:00:00Z",
  upstream: [
    { node: impactNode("web-shop", "Web shop", "shop", { lifecycle: "retired", criticality: "high" }), distance: 1 },
    { node: impactNode("billing-api", "Billing API", "billing", { criticality: "critical" }), distance: 2 },
  ],
  downstream: [
    { node: impactNode("eks-prod", "EKS prod", "platform"), distance: 1 },
    { node: impactNode("orders-db", "Orders DB", "orders", { lifecycle: "active", criticality: "critical" }), distance: 1 },
  ],
  by_team: {
    shop: { upstream: 1, downstream: 0 },
    billing: { upstream: 1, downstream: 0 },
    platform: { upstream: 0, downstream: 1 },
    orders: { upstream: 0, downstream: 1 },
  },
  criticality_counts: { critical: 1, high: 1, medium: 0, low: 0, not_set: 0 },
  highest_criticality: "critical",
  model_changed_since: false,
};

/** An approver that has not decided: the CAB, or team. */
export const pendingApproval = (team?: string): RequiredApproval => ({
  as: team === undefined ? "cab" : "team",
  ...(team === undefined ? {} : { team }),
  status: "pending",
  decided_by: null,
  decided_by_name: null,
  decided_at: null,
  conditions: [],
  reason: null,
});

export const submittedCR: ChangeRequestDetail = {
  ...draftCR,
  status: "submitted",
  submitted_at: snapshot.taken_at,
  version: 2,
  snapshot,
  required_approvals: [pendingApproval(), pendingApproval("orders")],
  timeline: [
    ...draftCR.timeline,
    { status: "submitted", at: snapshot.taken_at, by: "requester-sub", by_name: "requester", note: null },
  ],
};

/** A condition set by the CAB or a team, not acknowledged yet. */
export const condition = (id: string, text: string, team?: string): CRCondition => ({
  id,
  text,
  set_by: team === undefined ? "cab" : `${team}-editor`,
  as: team === undefined ? "cab" : "team",
  ...(team === undefined ? {} : { team }),
  acknowledged_by: null,
  acknowledged_by_name: null,
  acknowledged_at: null,
});

const approvedEntry: CRTimelineEntry = {
  status: "approved",
  at: "2026-12-03T10:00:00Z",
  by: "cab-sub",
  by_name: "cab",
  note: "Urgent fix",
};

/** submittedCR approved by the CAB, with two conditions: cab-1 and team-orders-1. */
export const approvedCR: ChangeRequestDetail = {
  ...submittedCR,
  status: "approved",
  version: 3,
  required_approvals: [
    {
      ...pendingApproval(),
      status: "approve_with_conditions",
      decided_by: "cab-sub",
      decided_by_name: "cab",
      decided_at: approvedEntry.at,
      conditions: [{ id: "cab-1", text: "Run the smoke tests" }],
      reason: "Urgent fix",
    },
    {
      ...pendingApproval("orders"),
      status: "approve_with_conditions",
      decided_by: "orders-sub",
      decided_by_name: "orders-editor",
      decided_at: "2026-12-02T12:00:00Z",
      conditions: [{ id: "team-orders-1", text: "Deploy after 18:00" }],
    },
  ],
  conditions: [condition("cab-1", "Run the smoke tests"), condition("team-orders-1", "Deploy after 18:00", "orders")],
  timeline: [...submittedCR.timeline, approvedEntry],
};

const implementedAt = "2026-12-04T18:30:00Z";

/** approvedCR marked implemented by the orders editor, both conditions acknowledged. */
export const implementedCR: ChangeRequestDetail = {
  ...approvedCR,
  status: "implemented",
  version: 4,
  conditions: approvedCR.conditions.map((c) => ({
    ...c,
    acknowledged_by: "orders-sub",
    acknowledged_by_name: "Orders Editor",
    acknowledged_at: implementedAt,
  })),
  timeline: [
    ...approvedCR.timeline,
    { status: "implemented", at: implementedAt, by: "orders-sub", by_name: "Orders Editor", note: null },
  ],
};

/** approvedCR marked failed by the orders editor. */
export const failedCR: ChangeRequestDetail = {
  ...approvedCR,
  status: "failed",
  version: 4,
  timeline: [
    ...approvedCR.timeline,
    { status: "failed", at: implementedAt, by: "orders-sub", by_name: "Orders Editor", note: "Rolled back at 18:40" },
  ],
};

/** implementedCR closed by a CAB member. */
export const closedCR: ChangeRequestDetail = {
  ...implementedCR,
  status: "closed",
  version: 5,
  timeline: [
    ...implementedCR.timeline,
    { status: "closed", at: "2026-12-05T09:00:00Z", by: "cab-sub", by_name: "CAB member", note: null },
  ],
};

/** The current orders-api node: owned by orders. */
export const ordersApiNode: Node = {
  environment: "prod",
  id: "orders-api",
  kind: "application",
  type: "service",
  name: "Orders API",
  description: "",
  owner: "orders",
  attributes: {},
  tags: [],
  source: "ui",
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:00:00Z",
  version: 1,
};

/** cr as the list returns it: without the snapshot and approvals. */
export const listItem = (cr: ChangeRequestDetail, changes: Partial<ChangeRequest>): ChangeRequest => {
  const item: Partial<ChangeRequestDetail> = { ...cr, ...changes };
  delete item.snapshot;
  delete item.required_approvals;
  delete item.conditions;
  delete item.timeline;
  return item as ChangeRequest;
};

/** Two CRs, newest planned start first. */
export const crList = {
  items: [
    listItem(submittedCR, { id: 9, display_id: "CR-9", title: "Move orders-db", planned_start: "2027-02-01T08:00:00Z" }),
    listItem(draftCR, {}),
  ],
  next_cursor: null,
};

export const teams = {
  items: [
    { id: "orders", name: "Orders", created_at: "2026-11-01T10:00:00Z" },
    { id: "shop", name: "Shop", created_at: "2026-11-01T10:00:00Z" },
  ],
};
