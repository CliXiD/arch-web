import { MarkerType } from "@xyflow/react";
import { describe, expect, it } from "vitest";

import { ordersApiImpact, ordersDbImpact } from "../test/impact";
import { retiredClass } from "./criticality";
import { edgeColor, retiredSideClass, sideClass, toFlow } from "./flow";

describe("toFlow", () => {
  it("marks the root selected and each side with its own class and distance", () => {
    const { nodes } = toFlow(ordersApiImpact);
    const byId = new Map(nodes.map((n) => [n.id, n]));

    const root = byId.get("orders-api")!;
    expect(root.selected).toBe(true);
    expect(root.data).toEqual({ name: "Orders API", side: "root", distance: "", criticality: null, retired: false });
    expect(root.ariaLabel).toBe("Orders API, selected node, criticality Not set");
    expect(root.className).toContain(sideClass.root);

    const up = byId.get("web-shop")!;
    expect(up.selected).toBeFalsy();
    expect(up.data).toEqual({ name: "Web shop", side: "upstream", distance: "distance 1", criticality: "high", retired: true });
    expect(up.ariaLabel).toBe("Web shop, upstream, distance 1, criticality High, retired");
    expect(up.className).toContain(retiredSideClass.upstream);

    const down = byId.get("orders-db")!;
    expect(down.data).toEqual({
      name: "Orders DB",
      side: "downstream",
      distance: "distance 1",
      criticality: "critical",
      retired: false,
    });
    expect(down.ariaLabel).toBe("Orders DB, downstream, distance 1, criticality Critical");
    expect(down.className).toContain(sideClass.downstream);

    expect(sideClass.upstream).not.toBe(sideClass.downstream);
    expect(up.position.x).toBeLessThan(root.position.x);
    expect(down.position.x).toBeGreaterThan(root.position.x);
  });

  it("dims only retired nodes, with a muted surface in their side colours", () => {
    const { nodes } = toFlow(ordersApiImpact);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const webShop = byId.get("web-shop")!.className!;
    expect(webShop).toContain(retiredClass);
    expect(webShop).toContain(retiredSideClass.upstream);
    expect(webShop).not.toContain(sideClass.upstream);
    expect(webShop).not.toMatch(/opacity/);
    expect(byId.get("orders-api")!.className).toContain(sideClass.root);
    expect(byId.get("orders-db")!.className).toContain(sideClass.downstream);
    for (const id of ["orders-api", "orders-db", "eks-prod"]) {
      expect(byId.get(id)!.className).not.toContain(retiredClass);
      expect(byId.get(id)!.data.retired).toBe(false);
    }
  });

  it("gives every non-root node its distance", () => {
    const { nodes } = toFlow(ordersDbImpact);
    expect(nodes.map((n) => [n.id, n.data.distance])).toEqual([
      ["orders-db", ""],
      ["orders-api", "distance 1"],
      ["web-shop", "distance 2"],
    ]);
    expect(nodes.find((n) => n.id === "web-shop")!.ariaLabel).toBe("Web shop, upstream, distance 2, criticality High, retired");
    expect(nodes[0]!.ariaLabel).toBe("Orders DB, selected node, criticality Critical");
  });

  it("draws only the response's nodes and edges", () => {
    const { nodes, edges } = toFlow(ordersApiImpact);
    expect(nodes.map((n) => n.id).sort()).toEqual(["eks-prod", "orders-api", "orders-db", "web-shop"]);
    expect(edges.map((e) => [e.id, e.source, e.target, e.label])).toEqual([
      ["uid-calls", "web-shop", "orders-api", "calls"],
      ["uid-runs-on", "orders-api", "eks-prod", "runs_on"],
      ["uid-stores", "orders-api", "orders-db", "stores_data_in"],
    ]);
    expect(edges[0]!.ariaLabel).toBe("Web shop calls Orders API");
  });

  it("draws every edge 2px wide in the edge colour, with an arrowhead in the same colour", () => {
    const { edges } = toFlow(ordersApiImpact);
    expect(edgeColor).toBe("#64748b");
    expect(edges).toHaveLength(3);
    for (const edge of edges) {
      expect(edge.style).toEqual({ stroke: edgeColor, strokeWidth: 2 });
      expect(edge.markerEnd).toEqual({ type: MarkerType.ArrowClosed, color: edgeColor });
    }
  });

  it("draws a node on a cycle with the root once, on both sides", () => {
    const c = {
      id: "cycle-b",
      kind: "application" as const,
      type: "service",
      name: "Cycle B",
      owner: "shop",
      tags: [],
      lifecycle: "deprecated" as const,
      criticality: "low" as const,
    };
    const { nodes, edges } = toFlow({
      root: {
        environment: "prod",
        id: "cycle-a",
        kind: "application",
        type: "service",
        name: "Cycle A",
        owner: "shop",
        tags: [],
        lifecycle: "retired",
        criticality: null,
      },
      upstream: [{ node: c, distance: 1, via: ["ba"] }],
      downstream: [{ node: c, distance: 1, via: ["ab"] }],
      edges: [
        { uid: "ab", type: "calls", from: "cycle-a", to: "cycle-b" },
        { uid: "ba", type: "calls", from: "cycle-b", to: "cycle-a" },
      ],
      by_team: { shop: { upstream: 1, downstream: 1 } },
    });
    expect(nodes).toHaveLength(2);
    expect(nodes[1]!.data.side).toBe("both");
    expect(nodes[1]!.ariaLabel).toBe("Cycle B, upstream, distance 1, downstream, distance 1, criticality Low");
    expect(nodes[1]!.className).toContain(sideClass.both);
    expect(nodes[1]!.data).toMatchObject({ criticality: "low", retired: false });
    expect(nodes[0]!.ariaLabel).toBe("Cycle A, selected node, criticality Not set, retired");
    expect(nodes[0]!.className).toContain(retiredClass);
    expect(nodes[0]!.className).toContain(retiredSideClass.root);
    expect(nodes[0]!.className).not.toContain(sideClass.root);
    expect(edges).toHaveLength(2);
  });
});
