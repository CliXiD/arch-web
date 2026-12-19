import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useEdgeTypes, useEnvironments, useImpact } from "../api/impact";
import { ApiError } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { ImpactCanvas } from "./ImpactCanvas";
import { ImpactList } from "./ImpactList";
import { impactPath } from "./paths";

const depths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const selectClass = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";

function Controls({
  env,
  maxDepth,
  unchecked,
  onEnvironment,
  onMaxDepth,
  onToggle,
}: {
  env: string;
  maxDepth: number | null;
  unchecked: string[];
  onEnvironment: (env: string) => void;
  onMaxDepth: (depth: number | null) => void;
  onToggle: (edgeType: string) => void;
}) {
  const environments = useEnvironments();
  const edgeTypes = useEdgeTypes();
  const options = environments.data ?? [];
  const types = edgeTypes.data ?? [];
  const checkedCount = types.filter((t) => !unchecked.includes(t.id)).length;

  return (
    <div className="flex flex-wrap items-start gap-6">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Environment
        <select className={selectClass} value={env} onChange={(e) => onEnvironment(e.target.value)}>
          {!options.some((o) => o.id === env) && <option value={env}>{env}</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Maximum depth
        <select
          className={selectClass}
          value={maxDepth ?? ""}
          onChange={(e) => onMaxDepth(e.target.value === "" ? null : Number(e.target.value))}
        >
          <option value="">Unlimited</option>
          {depths.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-col gap-1 text-sm">
        <legend className="font-medium">Edge types</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {types.map((t) => {
            const checked = !unchecked.includes(t.id);
            return (
              <label key={t.id} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={checked}
                  // The last checked type stays checked, so the selection is never empty.
                  disabled={checked && checkedCount === 1}
                  onChange={() => onToggle(t.id)}
                />
                {t.name}
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

/**
 * /impact/:env/:id: what a change to the node affects upstream and depends on downstream, as a
 * graph and as team-grouped lists ([SPEC-impact-analysis-02] to -05, -07).
 */
export function ImpactPage() {
  const { env = "", id = "" } = useParams();
  const navigate = useNavigate();
  const [maxDepth, setMaxDepth] = useState<number | null>(null);
  const [unchecked, setUnchecked] = useState<string[]>([]);
  const [switched, setSwitched] = useState(false);
  const edgeTypes = useEdgeTypes();

  const selected = (edgeTypes.data ?? []).map((t) => t.id).filter((t) => !unchecked.includes(t));
  const impact = useImpact(env, id, { maxDepth, edgeTypes: unchecked.length === 0 ? null : selected });
  const notFound = impact.error instanceof ApiError && impact.error.status === 404;

  if (notFound && !switched) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Node not found</p>
        <Link to="/" className={buttonClass}>
          Back to home
        </Link>
      </div>
    );
  }

  const onEnvironment = (next: string) => {
    setSwitched(true);
    void navigate(impactPath(next, id));
  };
  const onToggle = (edgeType: string) =>
    setUnchecked((u) => (u.includes(edgeType) ? u.filter((t) => t !== edgeType) : [...u, edgeType]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">Impact analysis</h2>
        {impact.data && (
          <p className="text-sm text-slate-600">
            {impact.data.root.name} ({impact.data.root.id}) in {env}
          </p>
        )}
      </div>
      <Controls
        env={env}
        maxDepth={maxDepth}
        unchecked={unchecked}
        onEnvironment={onEnvironment}
        onMaxDepth={setMaxDepth}
        onToggle={onToggle}
      />
      {impact.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading impact…
        </p>
      ) : notFound ? (
        <p role="alert">
          {id} doesn&apos;t exist in {env}
        </p>
      ) : impact.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load the impact analysis</p>
          <button type="button" className={buttonClass} onClick={() => void impact.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ImpactCanvas impact={impact.data} env={env} />
          <ImpactList impact={impact.data} env={env} />
        </div>
      )}
    </div>
  );
}
