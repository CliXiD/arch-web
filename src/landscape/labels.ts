import type { NodeType, Team } from "../api/graph";

/**
 * Type and team names by id, with the id as the fallback while /types and /teams are unknown. The
 * canvas, the list and the details panel all read them, so they show the same labels.
 */
export type Labels = {
  typeNames: Map<string, string>;
  teamNames: Map<string, string>;
  type: (id: string) => string;
  team: (id: string) => string;
};

export function toLabels(nodeTypes: NodeType[], teams: Team[]): Labels {
  const typeNames = new Map(nodeTypes.map((t) => [t.id, t.name]));
  const teamNames = new Map(teams.map((t) => [t.id, t.name]));
  return {
    typeNames,
    teamNames,
    type: (id) => typeNames.get(id) ?? id,
    team: (id) => teamNames.get(id) ?? id,
  };
}
