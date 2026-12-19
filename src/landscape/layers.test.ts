import { describe, expect, it } from "vitest";

import type { Graph } from "../api/graph";
import { devGraph, layeredGraph } from "../test/landscape";
import { filterGraph } from "./filters";
import { type Layer, layerGraph, layers, readLayer } from "./layers";

const ids = (items: { id: string }[]) => items.map((n) => n.id);
const uids = (graph: Graph) => graph.edges.map((e) => e.uid);

describe("layers", () => {
  it("lists Business, Application, Infrastructure and Network in that order, each with its kind", () => {
    expect(layers.map((l) => [l.value, l.label, l.kind])).toEqual([
      ["business", "Business", "team"],
      ["application", "Application", "application"],
      ["infrastructure", "Infrastructure", "infrastructure"],
      ["network", "Network", "network"],
    ]);
  });
});

describe("readLayer", () => {
  it.each<{ query: string; layer: Layer | null }>([
    { query: "layer=business", layer: "business" },
    { query: "layer=application", layer: "application" },
    { query: "layer=infrastructure", layer: "infrastructure" },
    { query: "env=dev&layer=network&kind=network", layer: "network" },
    { query: "env=dev", layer: null },
    { query: "layer=", layer: null },
    { query: "layer=bogus", layer: null },
    { query: "layer=Application", layer: null },
    { query: "layer=external", layer: null },
  ])("reads $query as $layer", ({ query, layer }) => {
    expect(readLayer(new URLSearchParams(query))).toBe(layer);
  });
});

describe("layerGraph", () => {
  it("returns the graph itself and no counts with no layer", () => {
    const { graph, hiddenLinks } = layerGraph(layeredGraph, null);
    expect(graph).toBe(layeredGraph);
    expect(hiddenLinks).toBeUndefined();
  });

  it.each<{ layer: Layer; nodes: string[]; edges: string[]; counts: [string, number][] }>([
    { layer: "business", nodes: ["shop-team"], edges: [], counts: [["shop-team", 1]] },
    { layer: "application", nodes: ["web-shop"], edges: [], counts: [["web-shop", 3]] },
    { layer: "infrastructure", nodes: ["dev-eks"], edges: [], counts: [["dev-eks", 1]] },
    { layer: "network", nodes: ["dev-vpc"], edges: [], counts: [["dev-vpc", 2]] },
  ])("keeps only the $layer layer's kind, hides external nodes and counts links", ({ layer, nodes, edges, counts }) => {
    const { graph, hiddenLinks } = layerGraph(layeredGraph, layer);
    expect(ids(graph.nodes)).toEqual(nodes);
    expect(graph.nodes.some((n) => n.kind === "external")).toBe(false);
    expect(uids(graph)).toEqual(edges);
    expect([...hiddenLinks!]).toEqual(counts);
  });

  it("keeps the edges between kept nodes and counts links in both directions on the kept end", () => {
    const application = layerGraph(devGraph, "application");
    expect(ids(application.graph.nodes)).toEqual(["web-shop", "orders-api"]);
    expect(uids(application.graph)).toEqual(["uid-calls"]);
    // Two outgoing edges, to EKS dev and Orders DB; Web shop has none.
    expect([...application.hiddenLinks!]).toEqual([["orders-api", 2]]);

    const infrastructure = layerGraph(devGraph, "infrastructure");
    expect(ids(infrastructure.graph.nodes)).toEqual(["eks-dev", "orders-db"]);
    expect(uids(infrastructure.graph)).toEqual([]);
    // One incoming edge each, from Orders API.
    expect([...infrastructure.hiddenLinks!]).toEqual([
      ["eks-dev", 1],
      ["orders-db", 1],
    ]);
  });

  it("counts an edge to an external node as a hidden link under every named layer", () => {
    const graph: Graph = {
      ...layeredGraph,
      edges: layers.map((l) => ({
        uid: l.value,
        type: "calls",
        from: layeredGraph.nodes.find((n) => n.kind === l.kind)!.id,
        to: "payments",
        attributes: {},
      })),
    };
    for (const l of layers) {
      const { graph: kept, hiddenLinks } = layerGraph(graph, l.value);
      expect(ids(kept.nodes)).not.toContain("payments");
      expect([...hiddenLinks!.values()]).toEqual([1]);
    }
  });

  it("counts nothing for a node a filter hid before the layer", () => {
    const filtered = filterGraph(devGraph, { kind: [], type: [], owner: ["orders"], tag: [] });
    const { graph, hiddenLinks } = layerGraph(filtered, "application");
    expect(ids(graph.nodes)).toEqual(["orders-api"]);
    expect([...hiddenLinks!]).toEqual([["orders-api", 1]]);
  });

  it("counts nothing for an edge whose other end is missing from the graph", () => {
    const graph: Graph = {
      ...devGraph,
      edges: [{ uid: "dangling", type: "calls", from: "web-shop", to: "gone", attributes: {} }],
    };
    expect([...layerGraph(graph, "application").hiddenLinks!]).toEqual([]);
  });
});
