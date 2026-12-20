import type { Edge, Neighbourhood } from "../api/nodes";

/** One element of a network path: a node id and its name, or the id for a node not in the neighbourhood. */
export type PathElement = { id: string; name: string };

/**
 * The network path of edge, one of the node's outgoing calls edges: the caller, each network node
 * it routes via in order, then the target; undefined when the neighbourhood has no path for it.
 * [SPEC-app-focus-view-02]
 */
export function networkPath(n: Neighbourhood, edge: Edge): PathElement[] | undefined {
  const path = n.paths.find((p) => p.edge_uid === edge.uid);
  if (!path) return undefined;
  const names = new Map(n.nodes.map((node) => [node.id, node.name]));
  names.set(n.node.id, n.node.name);
  return [edge.from, ...path.via, edge.to].map((id) => ({ id, name: names.get(id) ?? id }));
}
