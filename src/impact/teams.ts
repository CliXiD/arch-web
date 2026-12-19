import type { Impact, ImpactEdge, ImpactEntry } from "../api/impact";

/** The entries grouped by owner team, teams sorted by name, entries in the order given. */
export function groupByTeam(entries: ImpactEntry[]): [string, ImpactEntry[]][] {
  const teams = new Map<string, ImpactEntry[]>();
  for (const e of entries) teams.set(e.node.owner, [...(teams.get(e.node.owner) ?? []), e]);
  return [...teams.keys()].sort().map((team) => [team, teams.get(team)!]);
}

/** The impact's edges by uid and node names by id (the root included), as pathText reads them. */
export function pathLookups(impact: Impact): { edges: Map<string, ImpactEdge>; names: Map<string, string> } {
  const edges = new Map(impact.edges.map((e) => [e.uid, e]));
  const names = new Map<string, string>([[impact.root.id, impact.root.name]]);
  for (const e of [...impact.upstream, ...impact.downstream]) names.set(e.node.id, e.node.name);
  return { edges, names };
}
