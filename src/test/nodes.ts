import type { Change, Edge, Node } from "../api/nodes";

/** Orders API in prod: high, retired, with a non-string attribute; last changed 2026-12-16 10:00 UTC. */
export const ordersApi: Node = {
  id: "orders-api",
  name: "Orders API",
  environment: "prod",
  kind: "application",
  type: "service",
  owner: "orders",
  tags: ["payments", "tier-1"],
  description: "Takes and tracks customer orders.",
  attributes: { criticality: "high", lifecycle: "retired", port: 443, runtime: "go" },
  source: "yaml",
  created_at: "2026-01-05T09:00:00Z",
  updated_at: "2026-12-16T10:00:00Z",
  version: 4,
};

const edge = (uid: string, type: string, from: string, to: string, attributes: Record<string, unknown> = {}): Edge => ({
  uid,
  type,
  from,
  to,
  environment: "prod",
  attributes,
  source: "yaml",
  created_at: "2026-01-05T09:00:00Z",
  updated_at: "2026-01-05T09:00:00Z",
  version: 1,
});

/** The first page of orders-api's outgoing edges, with a next_cursor. */
export const outgoingPage1 = {
  items: [edge("uid-stores", "stores_data_in", "orders-api", "orders-db", { protocol: "postgres", port: 5432 })],
  next_cursor: "cursor-2",
};

/** The last page of orders-api's outgoing edges. */
export const outgoingPage2 = {
  items: [edge("uid-runs-on", "runs_on", "orders-api", "eks-prod")],
  next_cursor: null,
};

/** orders-api's incoming edges, one page. */
export const incomingPage = {
  items: [edge("uid-calls", "calls", "web-shop", "orders-api", { protocol: "https" })],
  next_cursor: null,
};

export const emptyPage = { items: [], next_cursor: null };

const change = (
  id: number,
  at: string,
  fields: Pick<Change, "action" | "entity" | "source" | "before" | "after"> & Partial<Change>,
): Change => ({
  id,
  at,
  actor: "subject-editor",
  actor_name: "editor",
  actor_kind: "user",
  entity_key: "prod/orders-api",
  ...fields,
});

const ordersBefore = {
  ...ordersApi,
  description: "Takes customer orders.",
  attributes: { criticality: "high", lifecycle: "retired", port: 8080, runtime: "go" },
  updated_at: "2026-12-10T10:00:00Z",
  version: 3,
};

const ordersAfter = {
  ...ordersApi,
  attributes: { criticality: "high", lifecycle: "retired", port: 8443, runtime: "go", tls: true },
};

const dependsOn = edge("uid-depends", "depends_on", "orders-api", "payments-db");

/** The first page of orders-api's history, newest first, with a next_cursor. */
export const historyPage1 = {
  items: [
    change(105, "2026-12-19T08:00:00Z", {
      action: "update",
      entity: "node",
      source: "ui",
      before: ordersBefore,
      after: ordersAfter,
    }),
    change(104, "2026-12-18T10:00:00Z", {
      action: "create",
      entity: "edge",
      entity_key: "uid-depends",
      source: "yaml",
      actor: "arch-ci-platform",
      actor_name: "arch-ci-platform",
      actor_kind: "service",
      before: null,
      after: dependsOn,
    }),
    change(103, "2026-12-12T10:00:00Z", {
      action: "delete",
      entity: "edge",
      entity_key: "uid-calls",
      source: "api",
      before: incomingPage.items[0] as Edge,
      after: null,
    }),
    change(102, "2026-01-03T09:00:00Z", {
      action: "create",
      entity: "node",
      source: "import",
      before: null,
      after: { ...ordersApi, version: 1 },
    }),
  ],
  next_cursor: "history-2",
};

/** The last page of orders-api's history: an update that only touched bookkeeping fields. */
export const historyPage2 = {
  items: [
    change(101, "2026-01-04T09:00:00Z", {
      action: "update",
      entity: "node",
      source: "discovery",
      before: { ...ordersApi, version: 1 },
      after: { ...ordersApi, version: 2, updated_at: "2026-01-04T09:00:00Z" },
    }),
  ],
  next_cursor: null,
};
