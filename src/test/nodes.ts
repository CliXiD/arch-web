import type { Change, Edge, Neighbourhood, NeighbourhoodNode, Node } from "../api/nodes";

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

const near = (id: string, name: string, type: string, owner: string, distance = 1): NeighbourhoodNode => ({
  id,
  kind: type === "team" ? "team" : "application",
  type,
  name,
  owner,
  tags: [],
  distance,
  lifecycle: null,
  criticality: null,
});

const depth1Nodes = [
  near("audit-log", "Audit log", "service", "platform"),
  near("orders-db", "Orders DB", "database", "orders"),
  near("orders-team", "Orders team", "team", "orders"),
  near("payments-api", "Payments API", "service", "payments"),
  near("vpc-prod", "VPC prod", "vpc", "platform"),
  near("web-shop", "Web shop", "service", "shop"),
];

const depth1Edges = [
  edge("uid-n-audits", "audits", "orders-api", "audit-log"),
  edge("uid-n-calls", "calls", "orders-api", "payments-api", { protocol: "https" }),
  edge("uid-n-called", "calls", "web-shop", "orders-api"),
  edge("uid-n-owned", "owned_by", "orders-api", "orders-team"),
  edge("uid-n-routes", "routes_via", "orders-api", "vpc-prod"),
  edge("uid-n-stores", "stores_data_in", "orders-api", "orders-db"),
];

/**
 * orders-api's neighbourhood at depth 1: calls payments-api, stores data in orders-db, is called
 * by web-shop, owned by orders-team, routes via vpc-prod (not shown) and audits audit-log (an
 * admin-defined type); nothing runs it.
 */
export const neighbourhood1: Neighbourhood = { node: ordersApi, nodes: depth1Nodes, edges: depth1Edges, paths: [] };

/** At depth 2: payments-db behind payments-api, mobile-app calling web-shop. */
export const neighbourhood2: Neighbourhood = {
  node: ordersApi,
  nodes: [
    ...depth1Nodes,
    near("mobile-app", "Mobile app", "service", "shop", 2),
    near("payments-db", "Payments DB", "database", "payments", 2),
  ],
  edges: [
    ...depth1Edges,
    edge("uid-n-mobile", "calls", "mobile-app", "web-shop"),
    edge("uid-n-pay-db", "stores_data_in", "payments-api", "payments-db"),
  ],
  paths: [],
};

const pathCallsPayments = edge("uid-p-calls-pay", "calls", "orders-api", "payments-api", { protocol: "https" });
const pathCallsLedger = edge("uid-p-calls-ledger", "calls", "orders-api", "ledger");
const pathDependsOn = edge("uid-p-depends", "depends_on", "orders-api", "billing");

/**
 * orders-api's neighbourhood with network paths: it calls payments-api through vpc-prod and
 * transit-gw (not in nodes), calls ledger with no path, depends on billing and routes via vpc-prod.
 */
export const pathsNeighbourhood: Neighbourhood = {
  node: ordersApi,
  nodes: [
    near("billing", "Billing", "service", "payments"),
    near("ledger", "Ledger", "service", "payments"),
    near("payments-api", "Payments API", "service", "payments"),
    near("vpc-prod", "VPC prod", "vpc", "platform"),
  ],
  edges: [
    pathCallsLedger,
    pathCallsPayments,
    pathDependsOn,
    edge("uid-p-routes", "routes_via", "orders-api", "vpc-prod"),
  ],
  paths: [{ edge_uid: "uid-p-calls-pay", via: ["vpc-prod", "transit-gw"] }],
};

/** orders-api's outgoing edges matching pathsNeighbourhood, one page. */
export const pathsOutgoingPage = { items: [pathCallsLedger, pathCallsPayments, pathDependsOn], next_cursor: null };

/** A neighbourhood with no other node. */
export const lonelyNeighbourhood: Neighbourhood = { node: ordersApi, nodes: [], edges: [], paths: [] };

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

const nodeType = (id: string, kind: Node["kind"], name: string, attributes_schema: Record<string, unknown>) => ({
  id,
  kind,
  name,
  attributes_schema,
  builtin: true,
});

/**
 * /types for the Add node form. Service has every shape the form renders (a string, a string enum, a
 * number with bounds, a boolean, an array of strings, lifecycle, criticality, a secret-named string
 * and an object it skips), with runtime required; Database shares only port with it. Two application
 * types to check the sort, and no external or team types.
 */
export const formTypes = {
  node_types: [
    nodeType("service", "application", "Service", {
      type: "object",
      properties: {
        runtime: { type: "string" },
        protocol: { type: "string", enum: ["http", "https", "grpc"] },
        port: { type: "number", minimum: 1, maximum: 65535 },
        public: { type: "boolean" },
        urls: { type: "array", items: { type: "string" } },
        lifecycle: { type: "string", enum: ["planned", "active", "deprecated", "retired"] },
        criticality: { type: "string", enum: ["critical", "high", "medium", "low"] },
        db_password: { type: "string" },
        settings: { type: "object" },
      },
      required: ["runtime"],
      additionalProperties: true,
    }),
    nodeType("batch-job", "application", "Batch job", { type: "object", properties: {} }),
    nodeType("database", "infrastructure", "Database", {
      type: "object",
      properties: {
        port: { type: "number" },
        engine: { type: "string", enum: ["postgres", "mysql"] },
      },
    }),
    nodeType("vpc", "network", "VPC", { type: "object", properties: {} }),
  ],
  edge_types: [],
};

/** The node the Add node form creates in dev. */
export const createdNode: Node = {
  ...ordersApi,
  environment: "dev",
  description: "",
  tags: [],
  attributes: { runtime: "go" },
  source: "ui",
  version: 1,
};

const edgeType = (
  id: string,
  name: string,
  allowed: { from: Node["kind"]; to: Node["kind"] }[],
  properties: Record<string, unknown> = {},
) => ({ id, name, allowed, attributes_schema: { type: "object", properties }, builtin: true });

/**
 * /types for the edge form. From an application: Calls (to an application; protocol enum, port 1-65535,
 * path), Runs on and Stores data in (to infrastructure; Stores data in declares protocol and port).
 * Routes via starts only from infrastructure, so an application never offers it.
 */
export const edgeTypes = {
  node_types: formTypes.node_types,
  edge_types: [
    edgeType("stores_data_in", "Stores data in", [{ from: "application", to: "infrastructure" }], {
      protocol: { type: "string" },
      port: { type: "number" },
    }),
    edgeType(
      "calls",
      "Calls",
      [
        { from: "application", to: "application" },
        { from: "external", to: "application" },
      ],
      {
        protocol: { type: "string", enum: ["http", "https", "grpc"] },
        port: { type: "number", minimum: 1, maximum: 65535 },
        path: { type: "string" },
      },
    ),
    edgeType("runs_on", "Runs on", [{ from: "application", to: "infrastructure" }]),
    edgeType("routes_via", "Routes via", [{ from: "infrastructure", to: "network" }]),
  ],
};

const graphNode = (id: string, name: string, kind: Node["kind"], type: string, owner: string) => ({
  id,
  name,
  kind,
  type,
  owner,
  tags: [],
});

/** The prod graph around orders-api: the ends of its outgoing and incoming edges. */
export const prodGraph = {
  environment: "prod",
  nodes: [
    graphNode("orders-api", "Orders API", "application", "service", "orders"),
    graphNode("orders-db", "Orders DB", "infrastructure", "database", "orders"),
    graphNode("eks-prod", "EKS prod", "infrastructure", "k8s-cluster", "platform"),
    graphNode("web-shop", "Web shop", "application", "service", "shop"),
  ],
  edges: [],
};

/** A node of GET /api/v1/nodes, in prod. */
export const searchNode = (id: string, name: string, kind: Node["kind"], type: string): Node => ({
  ...ordersApi,
  id,
  name,
  kind,
  type,
  owner: "platform",
  tags: [],
  description: "",
  attributes: {},
});
