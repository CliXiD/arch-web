import { Link } from "react-router";

import type { Impact, ImpactEdge, ImpactEntry } from "../api/impact";
import { CriticalityBadge, RetiredLabel, retiredClass } from "./criticality";
import { impactPath } from "./paths";

/**
 * A path as node names joined by edge types, e.g. "Web shop → calls → Orders API". via lists the
 * edge uids in path order; both ends of every edge are in names.
 */
export function pathText(via: string[], edges: Map<string, ImpactEdge>, names: Map<string, string>): string {
  const steps = via.map((uid) => edges.get(uid)).filter((e) => e !== undefined);
  const first = steps[0];
  if (!first) return "";
  const name = (id: string) => names.get(id) ?? id;
  return [name(first.from), ...steps.flatMap((e) => [e.type, name(e.to)])].join(" → ");
}

type Side = "upstream" | "downstream";

function Section({
  impact,
  env,
  side,
  heading,
  empty,
}: {
  impact: Impact;
  env: string;
  side: Side;
  heading: string;
  empty?: string;
}) {
  const entries = impact[side];
  const edges = new Map(impact.edges.map((e) => [e.uid, e]));
  const names = new Map<string, string>([[impact.root.id, impact.root.name]]);
  for (const e of [...impact.upstream, ...impact.downstream]) names.set(e.node.id, e.node.name);

  const teams = new Map<string, ImpactEntry[]>();
  for (const e of entries) teams.set(e.node.owner, [...(teams.get(e.node.owner) ?? []), e]);
  const headingId = `impact-${side}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-base font-semibold">
        {heading}
      </h3>
      {entries.length === 0 && empty && <p className="text-sm text-slate-600">{empty}</p>}
      {[...teams.keys()].sort().map((team) => (
        <section key={team} aria-labelledby={`${headingId}-${team}`} className="flex flex-col gap-1">
          <h4 id={`${headingId}-${team}`} className="text-sm font-medium text-slate-700">
            {team} ({impact.by_team[team]?.[side] ?? 0})
          </h4>
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
            {teams.get(team)!.map((e) => (
              <li
                key={e.node.id}
                className={`flex flex-col gap-0.5 px-3 py-2 text-sm${e.node.lifecycle === "retired" ? ` ${retiredClass} border-l-4 border-l-slate-400 bg-slate-50` : ""}`}
              >
                <span>
                  <Link
                    to={impactPath(env, e.node.id)}
                    className="rounded-sm font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  >
                    {e.node.name}
                  </Link>{" "}
                  <span className="text-slate-500">{e.node.id}</span>
                </span>
                <span className="flex gap-1">
                  <CriticalityBadge criticality={e.node.criticality} />
                  {e.node.lifecycle === "retired" && <RetiredLabel />}
                </span>
                <span className="text-slate-600">Distance {e.distance}</span>
                <span className="text-slate-600">{pathText(e.via, edges, names)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

/**
 * The impact as lists grouped by owner team, the accessible alternative to the canvas ([NFR-006]).
 * Upstream comes first: it holds the teams to tell about the change ([SPEC-impact-analysis-03]).
 */
export function ImpactList({ impact, env }: { impact: Impact; env: string }) {
  return (
    <div className="flex flex-col gap-6">
      <Section
        impact={impact}
        env={env}
        side="upstream"
        heading="Upstream (impacted)"
        empty={`Nothing depends on ${impact.root.name} in ${env}`}
      />
      <Section impact={impact} env={env} side="downstream" heading="Downstream (dependencies)" />
    </div>
  );
}
