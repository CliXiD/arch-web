import { describe, expect, it } from "vitest";

import { ordersApiImpact, ordersDbImpact } from "../test/impact";
import { sideClass, toFlow } from "./flow";

describe("toFlow", () => {
  it("marks the root selected and each side with its own class and distance", () => {
    const { nodes } = toFlow(ordersApiImpact);
    const byId = new Map(nodes.map((n) => [n.id, n]));

    const root = byId.get("orders-api")!;
    expect(root.selected).toBe(true);
    expect(root.data).toEqual({ name: "Orders API", side: "root", distance: "" });
    expect(root.ariaLabel).toBe("Orders API, selected node");
    expect(root.className).toContain(sideClass.root);

    const up = byId.get("web-shop")!;
    expect(up.selected).toBeFalsy();
    expect(up.data).toEqual({ name: "Web shop", side: "upstream", distance: "distance 1" });
    expect(up.ariaLabel).toBe("Web shop, upstream, distance 1");
    expect(up.className).toContain(sideClass.upstream);

    const down = byId.get("orders-db")!;
    expect(down.data).toEqual({ name: "Orders DB", side: "downstream", distance: "distance 1" });
    expect(down.ariaLabel).toBe("Orders DB, downstream, distance 1");
    expect(down.className).toContain(sideClass.downstream);

    expect(sideClass.upstream).not.toBe(sideClass.downstream);
    expect(up.position.x).toBeLessThan(root.position.x);
    expect(down.position.x).toBeGreaterThan(root.position.x);
  });

  it("gives every non-root node its distance", () => {
    const { nodes } = toFlow(ordersDbImpact);
    expect(nodes.map((n) => [n.id, n.data.distance])).toEqual([
      ["orders-db", ""],
      ["orders-api", "distance 1"],
      ["web-shop", "distance 2"],
    ]);
    expect(nodes.find((n) => n.id === "web-shop")!.ariaLabel).toBe("Web shop, upstream, distance 2");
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

  it("draws a node on a cycle with the root once, on both sides", () => {
    const c = { id: "cycle-b", kind: "application" as const, type: "service", name: "Cycle B", owner: "shop", tags: [] };
    const { nodes, edges } = toFlow({
      root: { environment: "prod", id: "cycle-a", kind: "application", type: "service", name: "Cycle A", owner: "shop", tags: [] },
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
    expect(nodes[1]!.ariaLabel).toBe("Cycle B, upstream, distance 1, downstream, distance 1");
    expect(nodes[1]!.className).toContain(sideClass.both);
    expect(edges).toHaveLength(2);
  });
});
