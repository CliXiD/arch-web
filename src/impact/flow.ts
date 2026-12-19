import { type Edge, MarkerType, type Node } from "@xyflow/react";

import type { Criticality, Impact } from "../api/impact";
import { labelOf, retiredClass } from "./criticality";

/** Where a canvas node sits relative to the analysed node; "both" is on a cycle with it. */
export type Side = "root" | "upstream" | "downstream" | "both";

export type ImpactNodeData = {
  name: string;
  side: Side;
  /** "distance 2", or both distances for a node on both sides; empty for the root. */
  distance: string;
  criticality: Criticality;
  /** The node's lifecycle is retired: drawn dimmed (muted surface, dashed border) with a Retired label. */
  retired: boolean;
};

export type ImpactFlowNode = Node<ImpactNodeData, "impact">;

export type Flow = { nodes: ImpactFlowNode[]; edges: Edge[] };

const nodeClass = "rounded-md border-2 px-3 py-2 text-sm shadow-sm";

/** Tailwind classes per side: the root highlighted, upstream and downstream in different colours. */
export const sideClass: Record<Side, string> = {
  root: "border-slate-900 bg-slate-900 text-white ring-2 ring-slate-900 ring-offset-2",
  upstream: "border-amber-500 bg-amber-50 text-amber-950",
  downstream: "border-sky-500 bg-sky-50 text-sky-950",
  both: "border-violet-500 bg-violet-50 text-violet-950",
};

/**
 * Tailwind classes per side for a retired node: the same border and text colours on a muted
 * surface, so it reads as dimmed while its text keeps full contrast (no opacity).
 * [SPEC-impact-analysis-08]
 */
export const retiredSideClass: Record<Side, string> = {
  root: "border-slate-500 bg-slate-500 text-white ring-2 ring-slate-500 ring-offset-2",
  upstream: "border-amber-500 bg-white text-amber-950",
  downstream: "border-sky-500 bg-white text-sky-950",
  both: "border-violet-500 bg-white text-violet-950",
};

/** Impact edge colour, Tailwind slate-500: about 4.6:1 against the canvas's stone-50 surface. */
export const edgeColor = "#64748b";

/** Node size the layout reserves: ImpactNode is w-44 inside px-3 and a 2px border, three rows high. */
export const nodeWidth = 208;
export const nodeHeight = 88;
const columnGap = 80;
const rowGap = 24;

/**
 * Maps an impact to React Flow nodes and edges: only the root, the returned nodes and the returned
 * edges ([SPEC-impact-analysis-02]). Nodes start in columns by distance (upstream left of the root,
 * downstream right), so the canvas is readable before the ELK layout replaces the positions.
 */
export function toFlow(impact: Impact): Flow {
  const up = new Map(impact.upstream.map((e) => [e.node.id, e]));
  const down = new Map(impact.downstream.map((e) => [e.node.id, e]));
  const rows = new Map<number, number>();
  const place = (column: number) => {
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    return { x: column * (nodeWidth + columnGap), y: row * (nodeHeight + rowGap) };
  };

  /** The classes and the end of the aria label that criticality and lifecycle add. */
  const marks = (criticality: Criticality, lifecycle: string | null) => {
    const retired = lifecycle === "retired";
    return {
      retired,
      className: (side: Side) => (retired ? `${retiredSideClass[side]} ${retiredClass}` : sideClass[side]),
      label: `, criticality ${labelOf(criticality)}${retired ? ", retired" : ""}`,
    };
  };

  const root = impact.root;
  const rootMarks = marks(root.criticality, root.lifecycle);
  const nodes: ImpactFlowNode[] = [
    {
      id: root.id,
      type: "impact",
      position: place(0),
      data: { name: root.name, side: "root", distance: "", criticality: root.criticality, retired: rootMarks.retired },
      selected: true,
      className: `${nodeClass} ${rootMarks.className("root")}`,
      ariaLabel: `${root.name}, selected node${rootMarks.label}`,
    },
  ];
  const seen = new Set([root.id]);
  for (const entry of [...impact.upstream, ...impact.downstream]) {
    const { id, name, criticality, lifecycle } = entry.node;
    if (seen.has(id)) continue;
    seen.add(id);
    const u = up.get(id);
    const d = down.get(id);
    // A node on both sides is the same node: its values are the same in both entries.
    const m = marks(criticality, lifecycle);
    let side: Side;
    let distance: string;
    let ariaLabel: string;
    let column: number;
    if (u && d) {
      side = "both";
      distance = `distance ${u.distance} up, ${d.distance} down`;
      ariaLabel = `${name}, upstream, distance ${u.distance}, downstream, distance ${d.distance}`;
      column = -u.distance;
    } else if (u) {
      side = "upstream";
      distance = `distance ${u.distance}`;
      ariaLabel = `${name}, upstream, distance ${u.distance}`;
      column = -u.distance;
    } else {
      side = "downstream";
      distance = `distance ${d!.distance}`;
      ariaLabel = `${name}, downstream, distance ${d!.distance}`;
      column = d!.distance;
    }
    nodes.push({
      id,
      type: "impact",
      position: place(column),
      data: { name, side, distance, criticality, retired: m.retired },
      className: `${nodeClass} ${m.className(side)}`,
      ariaLabel: `${ariaLabel}${m.label}`,
    });
  }

  const names = new Map(nodes.map((n) => [n.id, n.data.name]));
  const edges: Edge[] = impact.edges.map((e) => ({
    id: e.uid,
    source: e.from,
    target: e.to,
    label: e.type,
    ariaLabel: `${names.get(e.from)} ${e.type} ${names.get(e.to)}`,
    style: { stroke: edgeColor, strokeWidth: 2 },
    markerEnd: { type: MarkerType.ArrowClosed, color: edgeColor },
  }));
  return { nodes, edges };
}
