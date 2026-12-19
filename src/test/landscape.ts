import type { Graph, GraphNode } from "../api/graph";

const node = (
  id: string,
  name: string,
  kind: GraphNode["kind"],
  type: string,
  owner: string,
  tags: string[] = [],
): GraphNode => ({
  id,
  kind,
  type,
  name,
  owner,
  tags,
});

/**
 * The dev graph: Web shop calls Orders API over https:443, which runs on EKS dev and stores in Orders
 * DB. Only the infrastructure nodes have tags.
 */
export const devGraph: Graph = {
  environment: "dev",
  nodes: [
    node("web-shop", "Web shop", "application", "service", "shop"),
    node("orders-api", "Orders API", "application", "service", "orders"),
    node("eks-dev", "EKS dev", "infrastructure", "k8s-cluster", "platform", ["shared"]),
    node("orders-db", "Orders DB", "infrastructure", "database", "orders", ["pci", "shared"]),
  ],
  edges: [
    { uid: "uid-calls", type: "calls", from: "web-shop", to: "orders-api", attributes: { protocol: "https", port: 443 } },
    { uid: "uid-runs-on", type: "runs_on", from: "orders-api", to: "eks-dev", attributes: {} },
    { uid: "uid-stores", type: "stores_data_in", from: "orders-api", to: "orders-db", attributes: {} },
  ],
};

const nodeType = (id: string, kind: GraphNode["kind"], name: string) => ({
  id,
  kind,
  name,
  attributes_schema: { type: "object", properties: {} },
  builtin: true,
});

/** /types with the node types of devGraph but database, so its id shows. */
export const landscapeTypes = {
  node_types: [nodeType("service", "application", "Service"), nodeType("k8s-cluster", "infrastructure", "Kubernetes cluster")],
  edge_types: [],
};

/** /teams without orders, so its id shows. */
export const teams = {
  items: [
    { id: "shop", name: "Shop team", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
    { id: "platform", name: "Platform team", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
  ],
};

/**
 * One node of every kind: Web shop is owned by the Shop team, routes via the dev VPC and calls the
 * Payment provider, an external system.
 */
export const layeredGraph: Graph = {
  environment: "dev",
  nodes: [
    node("web-shop", "Web shop", "application", "service", "shop"),
    node("dev-eks", "EKS dev", "infrastructure", "k8s-cluster", "platform"),
    node("shop-team", "Shop", "team", "team", "shop"),
    node("dev-vpc", "Dev VPC", "network", "vpc", "platform"),
    node("payments", "Payment provider", "external", "saas", "shop"),
  ],
  edges: [
    { uid: "uid-owned", type: "owned_by", from: "web-shop", to: "shop-team", attributes: {} },
    { uid: "uid-routes", type: "routes_via", from: "web-shop", to: "dev-vpc", attributes: {} },
    { uid: "uid-pays", type: "calls", from: "web-shop", to: "payments", attributes: {} },
    { uid: "uid-eks-vpc", type: "routes_via", from: "dev-eks", to: "dev-vpc", attributes: {} },
  ],
};
