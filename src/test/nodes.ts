import type { Edge, Node } from "../api/nodes";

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
