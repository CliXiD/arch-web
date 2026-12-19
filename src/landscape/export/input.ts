import type { Graph, GraphEdge } from "../../api/graph";
import type { Labels } from "../labels";

/**
 * What an export is built from: exactly what the landscape shows, the graph after the filters and
 * then the layer, its hidden-link counts, the type and team names, the environment and the search
 * result. [SPEC-landscape-view-07]
 */
export type ExportInput = {
  graph: Graph;
  hiddenLinks?: Map<string, number>;
  labels: Pick<Labels, "type" | "team">;
  env: string;
  /** The search result's node id, or null. */
  highlight: string | null;
};

/** Each node's laid-out top-left corner, its box nodeWidth × nodeHeight. */
export type Positions = Map<string, { x: number; y: number }>;

/**
 * The edges with both ends in the graph, as the canvas draws them; ids maps a node id to its index.
 * An edge to a node missing from the graph is in no export.
 */
export function drawnEdges(graph: Graph, ids: Map<string, number>): GraphEdge[] {
  return graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
}

/** Each node's index in graph order. */
export function nodeIndexes(graph: Graph): Map<string, number> {
  return new Map(graph.nodes.map((n, i) => [n.id, i]));
}
