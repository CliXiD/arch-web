import type { Edge, Neighbourhood, NeighbourhoodNode } from "../api/nodes";

export type ColumnId = "calls" | "runs_on" | "stores_data_in" | "called_by" | "owned_by" | "other";

/** The focus graph's columns in their tie-break order. [SPEC-app-focus-view-01] */
export const focusColumnLabels: { id: ColumnId; label: string }[] = [
  { id: "calls", label: "Calls / depends on" },
  { id: "runs_on", label: "Runs on" },
  { id: "stores_data_in", label: "Stores data in" },
  { id: "called_by", label: "Called by / depended on by" },
  { id: "owned_by", label: "Owned by" },
  { id: "other", label: "Other links" },
];

/** A direct neighbour in a column, with its deeper nodes. */
export type FocusEntry = {
  node: NeighbourhoodNode;
  /** In Other links, the root's edges to it as "<type> (outgoing)" or "<type> (incoming)"; else []. */
  links: string[];
  /** Nodes 2 or 3 hops away placed under this neighbour, by distance, then name, then id. */
  children: NeighbourhoodNode[];
};

export type FocusColumn = { id: ColumnId; label: string; entries: FocusEntry[] };

type Direction = "outgoing" | "incoming";

const columnIndex = (id: ColumnId) => focusColumnLabels.findIndex((c) => c.id === id);

/** The column of one of the root's edges, or undefined for outgoing routes_via, which isn't shown. */
function columnOf(type: string, direction: Direction): ColumnId | undefined {
  if (direction === "outgoing") {
    if (type === "calls" || type === "depends_on") return "calls";
    if (type === "runs_on" || type === "stores_data_in" || type === "owned_by") return type;
    if (type === "routes_via") return undefined;
    return "other";
  }
  if (type === "calls" || type === "depends_on") return "called_by";
  return "other";
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const byDistanceNameId = (a: NeighbourhoodNode, b: NeighbourhoodNode) =>
  a.distance - b.distance || compare(a.name, b.name) || compare(a.id, b.id);

/**
 * Breadth-first from the root over edges in one direction (ends gives an edge's near and far end):
 * each reached node's hop count and the depth-1 neighbours on its shortest paths.
 */
function walk(rootId: string, edges: Edge[], ends: (e: Edge) => [string, string]) {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    const [near, far] = ends(e);
    next.set(near, [...(next.get(near) ?? []), far]);
  }
  const dist = new Map<string, number>([[rootId, 0]]);
  const first = new Map<string, Set<string>>();
  const queue = [rootId];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] as string;
    const d = dist.get(at) as number;
    for (const to of next.get(at) ?? []) {
      if (to === rootId) continue;
      const hops = at === rootId ? new Set([to]) : (first.get(at) ?? new Set<string>());
      if (!dist.has(to)) {
        dist.set(to, d + 1);
        first.set(to, new Set(hops));
        queue.push(to);
      } else if (dist.get(to) === d + 1) {
        for (const h of hops) first.get(to)?.add(h);
      }
    }
  }
  return { dist, first };
}

/**
 * Groups a neighbourhood into the focus graph's columns. A direct neighbour goes into each column
 * one of the root's edges with it places it in (outgoing routes_via places it nowhere). A node 2 or
 * 3 hops away goes once under a direct neighbour on one of its shortest one-direction paths, in a
 * column of the root's edge that starts that path: the first column wins, then the smallest
 * neighbour id. [SPEC-app-focus-view-01]
 */
export function focusColumns(n: Neighbourhood): FocusColumn[] {
  const rootId = n.node.id;
  const byId = new Map(n.nodes.map((node) => [node.id, node]));
  // The columns each direct neighbour sits in, per direction of the root's edge.
  const placed = new Map<string, { column: ColumnId; direction: Direction; link: string }[]>();
  for (const e of n.edges) {
    if (e.from === e.to) continue;
    const direction: Direction | undefined = e.from === rootId ? "outgoing" : e.to === rootId ? "incoming" : undefined;
    if (!direction) continue;
    const other = direction === "outgoing" ? e.to : e.from;
    const column = columnOf(e.type, direction);
    if (!column || !byId.has(other)) continue;
    placed.set(other, [...(placed.get(other) ?? []), { column, direction, link: `${e.type} (${direction})` }]);
  }

  const entries = new Map<string, FocusEntry>(); // key: column + "\0" + neighbour id
  const key = (column: ColumnId, id: string) => `${column}\0${id}`;
  for (const [id, places] of placed) {
    for (const p of places) {
      const k = key(p.column, id);
      const entry = entries.get(k) ?? { node: byId.get(id) as NeighbourhoodNode, links: [], children: [] };
      if (p.column === "other") entry.links.push(p.link);
      entries.set(k, entry);
    }
  }

  const forward = walk(rootId, n.edges, (e) => [e.from, e.to]);
  const backward = walk(rootId, n.edges, (e) => [e.to, e.from]);
  for (const node of n.nodes) {
    if (node.distance < 2) continue;
    let best: { column: ColumnId; parent: string } | undefined;
    for (const [walked, direction] of [
      [forward, "outgoing"],
      [backward, "incoming"],
    ] as const) {
      if (walked.dist.get(node.id) !== node.distance) continue;
      for (const parent of walked.first.get(node.id) ?? []) {
        for (const p of placed.get(parent) ?? []) {
          if (p.direction !== direction) continue;
          if (
            !best ||
            columnIndex(p.column) < columnIndex(best.column) ||
            (p.column === best.column && compare(parent, best.parent) < 0)
          ) {
            best = { column: p.column, parent };
          }
        }
      }
    }
    if (best) entries.get(key(best.column, best.parent))?.children.push(node);
  }

  return focusColumnLabels.map(({ id, label }) => {
    const inColumn = [...entries.entries()].filter(([k]) => k.startsWith(`${id}\0`)).map(([, entry]) => entry);
    for (const entry of inColumn) {
      entry.links.sort(compare);
      entry.children.sort(byDistanceNameId);
    }
    inColumn.sort((a, b) => byDistanceNameId(a.node, b.node));
    return { id, label, entries: inColumn };
  });
}
