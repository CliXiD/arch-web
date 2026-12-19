import type { Graph } from "../api/graph";
import type { ExportInput, Positions } from "../landscape/export/input";
import { toLabels } from "../landscape/labels";
import { devGraph, landscapeTypes, teams } from "./landscape";

/** devGraph's labels: Service and Kubernetes cluster, Shop team and Platform team; ids otherwise. */
export const exportLabels = toLabels(landscapeTypes.node_types, teams.items);

/** An export of graph (devGraph by default) in dev, with no hidden links and no highlight. */
export function exportInput(overrides: Partial<ExportInput> = {}): ExportInput {
  return { graph: devGraph, labels: exportLabels, env: "dev", highlight: null, ...overrides };
}

/** Each node of graph on a row, 300px apart, starting at (12, 12). */
export function rowPositions(graph: Graph): Positions {
  return new Map(graph.nodes.map((n, i) => [n.id, { x: 12 + i * 300, y: 12 + (i % 2) * 120 }]));
}

/** A graph whose one node has a name holding Mermaid and XML punctuation and a line break. */
export function namedGraph(id: string, name: string): Graph {
  return { environment: "dev", nodes: [{ id, kind: "application", type: "service", name, owner: "shop", tags: [] }], edges: [] };
}
