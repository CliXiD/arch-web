import { MarkerType } from "@xyflow/react";
import { describe, expect, it } from "vitest";

import type { Graph, GraphEdge } from "../api/graph";
import { devGraph } from "../test/landscape";
import { defaultEdgeStyle, edgeStyles, LABEL_ZOOM, showLabels, toLandscapeFlow } from "./flow";

const names = {
  typeNames: new Map([["service", "Service"]]),
  teamNames: new Map([["orders", "Orders team"]]),
};

const withEdges = (edges: GraphEdge[]): Graph => ({ ...devGraph, edges });
const calls = (attributes: Record<string, unknown>): GraphEdge => ({
  uid: "e",
  type: "calls",
  from: "web-shop",
  to: "orders-api",
  attributes,
});

describe("toLandscapeFlow", () => {
  it("labels nodes with type and team names, falling back to their ids", () => {
    const { nodes } = toLandscapeFlow(devGraph, names);
    const byId = new Map(nodes.map((n) => [n.id, n]));

    expect(byId.get("orders-api")!.data).toEqual({
      kind: "application",
      name: "Orders API",
      typeLabel: "Service",
      ownerLabel: "Orders team",
    });
    expect(byId.get("orders-api")!.ariaLabel).toBe("Orders API, application Service, owner Orders team");
    expect(byId.get("eks-dev")!.data).toMatchObject({ typeLabel: "k8s-cluster", ownerLabel: "platform" });
    expect(byId.get("eks-dev")!.ariaLabel).toBe("EKS dev, infrastructure k8s-cluster, owner platform");
  });

  it.each([
    { count: 2, suffix: ", 2 hidden links" },
    { count: 1, suffix: ", 1 hidden link" },
  ])("carries a hidden-link count of $count and announces it", ({ count, suffix }) => {
    const { nodes } = toLandscapeFlow(devGraph, names, new Map([["orders-api", count]]));
    const byId = new Map(nodes.map((n) => [n.id, n]));

    expect(byId.get("orders-api")!.data).toEqual({
      kind: "application",
      name: "Orders API",
      typeLabel: "Service",
      ownerLabel: "Orders team",
      hiddenLinks: count,
    });
    expect(byId.get("orders-api")!.ariaLabel).toBe(`Orders API, application Service, owner Orders team${suffix}`);
    expect(byId.get("web-shop")!.data).not.toHaveProperty("hiddenLinks");
    expect(byId.get("web-shop")!.ariaLabel).toBe("Web shop, application Service, owner shop");
  });

  it("keeps the data and label of a node with a count of 0 or without counts", () => {
    const counted = toLandscapeFlow(devGraph, names, new Map([["orders-api", 0]])).nodes;
    const plain = toLandscapeFlow(devGraph, names).nodes;
    expect(counted).toEqual(plain);
    expect(plain.every((n) => !("hiddenLinks" in n.data))).toBe(true);
  });

  it("places nodes on a grid before the layout", () => {
    const { nodes } = toLandscapeFlow(devGraph, names);
    expect(new Set(nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(nodes.length);
  });

  it.each([
    { attributes: { protocol: "https", port: 443 }, label: "https:443" },
    { attributes: { protocol: "grpc" }, label: "grpc" },
    { attributes: { port: 8080 }, label: "8080" },
    { attributes: {}, label: undefined },
  ])("labels a calls edge with $attributes as $label", ({ attributes, label }) => {
    const { edges } = toLandscapeFlow(withEdges([calls(attributes)]), names);
    expect(edges[0]!.label).toBe(label);
  });

  it("labels no other edge type, even with protocol and port", () => {
    const edge = { ...calls({ protocol: "https", port: 443 }), type: "routes_via" };
    const { edges } = toLandscapeFlow(withEdges([edge]), names);
    expect(edges[0]!.label).toBeUndefined();
  });

  it("styles each seeded type by its pattern or width, and any other type with the default", () => {
    const { edges } = toLandscapeFlow(
      withEdges(
        ["calls", "depends_on", "runs_on", "stores_data_in", "routes_via", "owned_by", "replicates_to"].map((type) => ({
          uid: type,
          type,
          from: "web-shop",
          to: "orders-api",
          attributes: {},
        })),
      ),
      names,
    );
    const byId = new Map(edges.map((e) => [e.id, e]));
    expect(byId.get("replicates_to")!.style).toEqual(defaultEdgeStyle);
    expect(byId.get("runs_on")!.style).toEqual(edgeStyles.runs_on);

    const shapes = Object.values(edgeStyles).map((s) => `${s.strokeWidth}/${s.strokeDasharray ?? "solid"}`);
    expect(new Set(shapes).size).toBe(shapes.length);
    for (const edge of edges) {
      expect(edge.markerEnd).toEqual({ type: MarkerType.ArrowClosed, color: edge.style!.stroke });
    }
    expect(byId.get("calls")!.ariaLabel).toBe("Web shop calls Orders API");
  });

  it("maps 2,000 nodes and 10,000 edges to as many nodes and edges", () => {
    const graph: Graph = {
      environment: "prod",
      nodes: Array.from({ length: 2000 }, (_, i) => ({
        id: `n${i}`,
        kind: "application" as const,
        type: "service",
        name: `Node ${i}`,
        owner: "orders",
        tags: [],
      })),
      edges: Array.from({ length: 10000 }, (_, i) => ({
        uid: `e${i}`,
        type: i % 2 === 0 ? "calls" : "depends_on",
        from: `n${i % 2000}`,
        to: `n${(i * 7 + 1) % 2000}`,
        attributes: { protocol: "https", port: 443 },
      })),
    };
    const { nodes, edges } = toLandscapeFlow(graph, names);
    expect(nodes).toHaveLength(2000);
    expect(edges).toHaveLength(10000);
  });
});

describe("showLabels", () => {
  it.each([
    { nodes: 500, zoom: 0.1, shown: true },
    { nodes: 500, zoom: 2, shown: true },
    { nodes: 501, zoom: 0.59, shown: false },
    { nodes: 501, zoom: LABEL_ZOOM, shown: true },
    { nodes: 501, zoom: 1, shown: true },
  ])("is $shown at $nodes nodes and zoom $zoom", ({ nodes, zoom, shown }) => {
    expect(showLabels(nodes, zoom)).toBe(shown);
  });

  it("uses 0.6 as the zoom threshold", () => {
    expect(LABEL_ZOOM).toBe(0.6);
  });
});
