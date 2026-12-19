import type { Graph, GraphNode } from "../api/graph";
import type { Labels } from "./labels";

/** The landscape's filters, each a repeatable URL parameter. [SPEC-landscape-view-04] */
export const filterKeys = ["kind", "type", "owner", "tag"] as const;

export type FilterKey = (typeof filterKeys)[number];

/** The selected values per filter; an empty list is no filter. */
export type Filters = Record<FilterKey, string[]>;

export type FilterOption = { value: string; label: string };

/** At most this many search results. [SPEC-landscape-view-03] */
export const SEARCH_LIMIT = 10;

/** The filters in params: every value of each repeated parameter. */
export function readFilters(params: URLSearchParams): Filters {
  return {
    kind: params.getAll("kind"),
    type: params.getAll("type"),
    owner: params.getAll("owner"),
    tag: params.getAll("tag"),
  };
}

/** Whether any filter has a value. */
export function hasFilters(filters: Filters): boolean {
  return filterKeys.some((k) => filters[k].length > 0);
}

/**
 * The nodes matching every non-empty filter (AND across filters, OR within one; a node matches tag
 * when any of its tags is selected), and the edges with both ends kept. With no filter set, the graph
 * itself. Linear in nodes and edges. [NFR-005]
 */
export function filterGraph(graph: Graph, filters: Filters): Graph {
  if (!hasFilters(filters)) return graph;
  const sets = Object.fromEntries(filterKeys.map((k) => [k, new Set(filters[k])])) as Record<FilterKey, Set<string>>;
  const matches = (key: FilterKey, value: string) => sets[key].size === 0 || sets[key].has(value);
  const nodes = graph.nodes.filter(
    (n) =>
      matches("kind", n.kind) &&
      matches("type", n.type) &&
      matches("owner", n.owner) &&
      (sets.tag.size === 0 || n.tags.some((t) => sets.tag.has(t))),
  );
  const kept = new Set(nodes.map((n) => n.id));
  const edges = graph.edges.filter((e) => kept.has(e.from) && kept.has(e.to));
  return { ...graph, nodes, edges };
}

/**
 * Each filter's distinct values among the graph's nodes, with the label the canvas shows (type and
 * team names, the id as fallback), sorted by label case-insensitively.
 */
export function filterOptions(graph: Graph, labels: Labels): Record<FilterKey, FilterOption[]> {
  const values: Record<FilterKey, Set<string>> = { kind: new Set(), type: new Set(), owner: new Set(), tag: new Set() };
  for (const n of graph.nodes) {
    values.kind.add(n.kind);
    values.type.add(n.type);
    values.owner.add(n.owner);
    for (const t of n.tags) values.tag.add(t);
  }
  const label: Record<FilterKey, (value: string) => string> = {
    kind: (v) => v,
    type: labels.type,
    owner: labels.team,
    tag: (v) => v,
  };
  const options = (key: FilterKey) =>
    [...values[key]]
      .map((value) => ({ value, label: label[key](value) }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return { kind: options("kind"), type: options("type"), owner: options("owner"), tag: options("tag") };
}

/**
 * Up to SEARCH_LIMIT nodes whose id or name contains the trimmed q, case-insensitively, in the
 * nodes' order; none for a blank q. [SPEC-landscape-view-03]
 */
export function searchNodes(nodes: GraphNode[], q: string): GraphNode[] {
  const query = q.trim().toLowerCase();
  if (query === "") return [];
  const found: GraphNode[] = [];
  for (const n of nodes) {
    if (n.id.toLowerCase().includes(query) || n.name.toLowerCase().includes(query)) {
      found.push(n);
      if (found.length === SEARCH_LIMIT) break;
    }
  }
  return found;
}
