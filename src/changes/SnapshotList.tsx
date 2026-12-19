import type { CRSnapshot, SnapshotEntry } from "../api/changes";
import { CriticalityBadge, RetiredLabel, retiredClass } from "../impact/criticality";

type Side = "upstream" | "downstream";

function Section({ snapshot, side, heading }: { snapshot: CRSnapshot; side: Side; heading: string }) {
  const entries = snapshot[side];
  const teams = new Map<string, SnapshotEntry[]>();
  for (const e of entries) teams.set(e.node.owner, [...(teams.get(e.node.owner) ?? []), e]);
  const headingId = `snapshot-${side}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="text-base font-semibold">
        {heading}
      </h4>
      {entries.length === 0 && <p className="text-sm text-slate-600">None</p>}
      {[...teams.keys()].sort().map((team) => (
        <section key={team} aria-labelledby={`${headingId}-${team}`} className="flex flex-col gap-1">
          <h5 id={`${headingId}-${team}`} className="text-sm font-medium text-slate-700">
            {team} ({snapshot.by_team[team]?.[side] ?? 0})
          </h5>
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
            {teams.get(team)!.map((e) => (
              <li
                key={e.node.id}
                className={`flex flex-col gap-0.5 px-3 py-2 text-sm${e.node.lifecycle === "retired" ? ` ${retiredClass} border-l-4 border-l-slate-400 bg-slate-50` : ""}`}
              >
                <span>
                  <span className="font-medium">{e.node.name}</span> <span className="text-slate-500">{e.node.id}</span>
                </span>
                <span className="flex gap-1">
                  <CriticalityBadge criticality={e.node.criticality} />
                  {e.node.lifecycle === "retired" && <RetiredLabel />}
                </span>
                <span className="text-slate-600">Distance {e.distance}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

/**
 * A CR's frozen impact as lists grouped by owner team, upstream first, with each node's distance,
 * criticality badge and retired styling. [SPEC-change-management-05]
 */
export function SnapshotList({ snapshot }: { snapshot: CRSnapshot }) {
  return (
    <div className="flex flex-col gap-6">
      <Section snapshot={snapshot} side="upstream" heading="Upstream (impacted)" />
      <Section snapshot={snapshot} side="downstream" heading="Downstream (dependencies)" />
    </div>
  );
}
