import { type Edge, MarkerType, type Node } from "@xyflow/react";

import type { Graph, GraphEdge, GraphNode } from "../api/graph";

export type Kind = GraphNode["kind"];

export type LandscapeNodeData = {
  kind: Kind;
  name: string;
  /** The node type's name from /types, or its id while that is unknown. */
  typeLabel: string;
  /** The owner team's name from /teams, or its id while that is unknown. */
  ownerLabel: string;
  /** Links to nodes the layer hides, when there are any. [SPEC-landscape-view-06] */
  hiddenLinks?: number;
};

export type LandscapeFlowNode = Node<LandscapeNodeData, "landscape">;

export type LandscapeFlow = { nodes: LandscapeFlowNode[]; edges: Edge[] };

/** Node size the layout reserves: LandscapeNode is w-44 inside px-3 and a 2px border, three rows high. */
export const nodeWidth = 208;
export const nodeHeight = 80;
const columnGap = 80;
const rowGap = 24;

/** ELK's options for the landscape, left to right: the canvas and the export lay out with them. */
export const landscapeLayout = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "80",
};

/** Past this many nodes, labels show only from LABEL_ZOOM on. [NFR-005] */
export const LABEL_NODE_LIMIT = 500;
export const LABEL_ZOOM = 0.6;

/** Whether node and edge labels show: always up to LABEL_NODE_LIMIT nodes, beyond it only when zoomed in. */
export function showLabels(nodeCount: number, zoom: number): boolean {
  return nodeCount <= LABEL_NODE_LIMIT || zoom >= LABEL_ZOOM;
}

type EdgeStyle = { stroke: string; strokeWidth: number; strokeDasharray?: string };

/**
 * Stroke per seeded edge type. Each differs by its pattern or width, not only its colour, and every
 * colour is at least 3:1 against the canvas's stone-50 surface.
 */
export const edgeStyles: Record<string, EdgeStyle> = {
  calls: { stroke: "#0369a1", strokeWidth: 2 }, // sky-700, solid
  depends_on: { stroke: "#6d28d9", strokeWidth: 2, strokeDasharray: "8 4" }, // violet-700, dashed
  runs_on: { stroke: "#047857", strokeWidth: 3 }, // emerald-700, solid and wider
  stores_data_in: { stroke: "#b45309", strokeWidth: 2, strokeDasharray: "2 4" }, // amber-700, dotted
  routes_via: { stroke: "#be123c", strokeWidth: 2, strokeDasharray: "12 4 2 4" }, // rose-700, dash-dot
  owned_by: { stroke: "#475569", strokeWidth: 1.5, strokeDasharray: "4 4" }, // slate-600, short dashes
};

/** Any other edge type: slate-500, solid and thin. */
export const defaultEdgeStyle: EdgeStyle = { stroke: "#64748b", strokeWidth: 1.5 };

const nodeClass = "rounded-md border-2 border-slate-400 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm";

/**
 * A calls edge's label: protocol:port, or whichever of the two is set; nothing for other types. The
 * canvas labels and the list's Attributes column both use it.
 */
export function edgeLabel(edge: GraphEdge): string | undefined {
  if (edge.type !== "calls") return undefined;
  const { protocol, port } = edge.attributes;
  const parts = [protocol, port].filter((v) => v !== undefined && v !== null && v !== "").map(String);
  return parts.length > 0 ? parts.join(":") : undefined;
}

/** "<n> hidden link(s)": a node's hidden-link badge title and its label's suffix. */
export function hiddenLinksText(count: number): string {
  return `${count} hidden ${count === 1 ? "link" : "links"}`;
}

/**
 * Maps an environment's graph to React Flow nodes and edges: every node and every edge. Nodes start
 * on a grid, so the canvas is readable before the ELK layout replaces the positions. A node with a
 * count in hiddenLinks above 0 carries it and is announced with `, <n> hidden link(s)`.
 * [SPEC-landscape-view-06]
 */
export function toLandscapeFlow(
  graph: Graph,
  { typeNames, teamNames }: { typeNames: Map<string, string>; teamNames: Map<string, string> },
  hiddenLinks?: Map<string, number>,
): LandscapeFlow {
  const columns = Math.max(1, Math.ceil(Math.sqrt(graph.nodes.length)));
  const nodes: LandscapeFlowNode[] = graph.nodes.map((n, i) => {
    const typeLabel = typeNames.get(n.type) ?? n.type;
    const ownerLabel = teamNames.get(n.owner) ?? n.owner;
    const hidden = hiddenLinks?.get(n.id) ?? 0;
    const label = `${n.name}, ${n.kind} ${typeLabel}, owner ${ownerLabel}`;
    return {
      id: n.id,
      type: "landscape",
      position: { x: (i % columns) * (nodeWidth + columnGap), y: Math.floor(i / columns) * (nodeHeight + rowGap) },
      // The size before React Flow measures the node: with onlyRenderVisibleElements a node off screen
      // is never measured, and fitView and the culling still need its bounds.
      initialWidth: nodeWidth,
      initialHeight: nodeHeight,
      data: { kind: n.kind, name: n.name, typeLabel, ownerLabel, ...(hidden > 0 && { hiddenLinks: hidden }) },
      className: nodeClass,
      ariaLabel: hidden > 0 ? `${label}, ${hiddenLinksText(hidden)}` : label,
    };
  });

  const names = new Map(graph.nodes.map((n) => [n.id, n.name]));
  const edges: Edge[] = graph.edges.map((e) => {
    const style = edgeStyles[e.type] ?? defaultEdgeStyle;
    return {
      id: e.uid,
      source: e.from,
      target: e.to,
      label: edgeLabel(e),
      ariaLabel: `${names.get(e.from) ?? e.from} ${e.type} ${names.get(e.to) ?? e.to}`,
      style,
      markerEnd: { type: MarkerType.ArrowClosed, color: style.stroke },
    };
  });
  return { nodes, edges };
}
