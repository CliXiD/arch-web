import type { Criticality, Impact, Lifecycle } from "../api/impact";

const node = (
  id: string,
  name: string,
  owner: string,
  kind: Impact["root"]["kind"] = "application",
  type = "service",
  { lifecycle = null, criticality = null }: { lifecycle?: Lifecycle; criticality?: Criticality } = {},
) => ({
  id,
  kind,
  type,
  name,
  owner,
  tags: [],
  lifecycle,
  criticality,
});

/** Web shop is retired and high; Orders DB critical; Orders API and EKS prod have no criticality. */
const webShop = node("web-shop", "Web shop", "shop", "application", "service", { lifecycle: "retired", criticality: "high" });
const ordersDb = node("orders-db", "Orders DB", "orders", "infrastructure", "database", {
  lifecycle: "active",
  criticality: "critical",
});

/** The impact of orders-api in prod on the graph of the API's chain test. */
export const ordersApiImpact: Impact = {
  root: { environment: "prod", ...node("orders-api", "Orders API", "orders") },
  upstream: [{ node: webShop, distance: 1, via: ["uid-calls"] }],
  downstream: [
    { node: node("eks-prod", "EKS prod", "platform", "infrastructure", "k8s-cluster"), distance: 1, via: ["uid-runs-on"] },
    { node: ordersDb, distance: 1, via: ["uid-stores"] },
  ],
  edges: [
    { uid: "uid-calls", type: "calls", from: "web-shop", to: "orders-api" },
    { uid: "uid-runs-on", type: "runs_on", from: "orders-api", to: "eks-prod" },
    { uid: "uid-stores", type: "stores_data_in", from: "orders-api", to: "orders-db" },
  ],
  by_team: { orders: { upstream: 0, downstream: 1 }, platform: { upstream: 0, downstream: 1 }, shop: { upstream: 1, downstream: 0 } },
};

/** The impact of orders-db in prod: a chain of two upstream nodes, nothing downstream. */
export const ordersDbImpact: Impact = {
  root: { environment: "prod", ...ordersDb },
  upstream: [
    { node: node("orders-api", "Orders API", "orders"), distance: 1, via: ["uid-stores"] },
    { node: webShop, distance: 2, via: ["uid-calls", "uid-stores"] },
  ],
  downstream: [],
  edges: [
    { uid: "uid-calls", type: "calls", from: "web-shop", to: "orders-api" },
    { uid: "uid-stores", type: "stores_data_in", from: "orders-api", to: "orders-db" },
  ],
  by_team: { orders: { upstream: 1, downstream: 0 }, shop: { upstream: 1, downstream: 0 } },
};

export const environments = {
  items: [
    { id: "dev", name: "dev", sort: 1 },
    { id: "uat", name: "uat", sort: 2 },
    { id: "prod", name: "prod", sort: 3 },
  ],
};

const edgeType = (id: string, name: string) => ({
  id,
  name,
  attributes_schema: { type: "object", properties: {} },
  allowed: [],
  builtin: true,
});

export const types = {
  node_types: [],
  edge_types: [
    edgeType("calls", "Calls"),
    edgeType("depends_on", "Depends on"),
    edgeType("owned_by", "Owned by"),
    edgeType("routes_via", "Routes via"),
    edgeType("runs_on", "Runs on"),
    edgeType("stores_data_in", "Stores data in"),
  ],
};
