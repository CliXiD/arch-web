import type { Graph, GraphEdge, GraphNode } from "../api/graph";
import type { Kind } from "./flow";

/**
 * The landscape's layers, in the Layer control's order, each the node kind it shows. No layer is All.
 * external nodes belong to none, so they show under All only. [SPEC-landscape-view-06]
 */
export const layers = [
  { value: "business", label: "Business", kind: "team" },
  { value: "application", label: "Application", kind: "application" },
  { value: "infrastructure", label: "Infrastructure", kind: "infrastructure" },
  { value: "network", label: "Network", kind: "network" },
] as const satisfies readonly { value: string; label: string; kind: Kind }[];

export type Layer = (typeof layers)[number]["value"];

/** The graph a layer leaves, and each kept node's count of links to nodes the layer hides. */
export type Layered = { graph: Graph; hiddenLinks?: Map<string, number> };

/** The layer in params (layer=), or null (All) when it is missing or not a layer. */
export function readLayer(params: URLSearchParams): Layer | null {
  const value = params.get("layer");
  return layers.find((l) => l.value === value)?.value ?? null;
}

/**
 * The nodes of the layer's kind and the edges with both ends kept, and per kept node the number of
 * edges, incoming and outgoing, whose other end is a node of the graph the layer hides (only nodes
 * with at least one); an edge to a node missing from the graph counts for nothing. With no layer, the
 * graph itself and no counts. One pass over the nodes and one over the edges. [NFR-005]
 */
export function layerGraph(graph: Graph, layer: Layer | null): Layered {
  if (layer === null) return { graph };
  const kind = layers.find((l) => l.value === layer)!.kind;
  const nodes: GraphNode[] = [];
  const kept = new Set<string>();
  const hidden = new Set<string>();
  for (const n of graph.nodes) {
    if (n.kind === kind) {
      nodes.push(n);
      kept.add(n.id);
    } else hidden.add(n.id);
  }
  const edges: GraphEdge[] = [];
  const hiddenLinks = new Map<string, number>();
  const count = (id: string) => hiddenLinks.set(id, (hiddenLinks.get(id) ?? 0) + 1);
  for (const e of graph.edges) {
    const from = kept.has(e.from);
    const to = kept.has(e.to);
    if (from && to) edges.push(e);
    else if (from && hidden.has(e.to)) count(e.from);
    else if (to && hidden.has(e.from)) count(e.to);
  }
  return { graph: { ...graph, nodes, edges }, hiddenLinks };
}
