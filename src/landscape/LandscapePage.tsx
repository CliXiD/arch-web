import { type ReactNode, useMemo } from "react";
import { useSearchParams } from "react-router";

import { type Graph, useGraph, useNodeTypes, useTeams } from "../api/graph";
import { useEnvironments } from "../api/impact";
import { ApiError } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { toLandscapeFlow } from "./flow";
import { LandscapeCanvas } from "./LandscapeCanvas";

const selectClass = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3">
      <p>Couldn&apos;t load the landscape</p>
      <button type="button" className={buttonClass} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-sm text-slate-600">
        Loading the landscape…
      </p>
      <div aria-hidden="true" className="h-[36rem] animate-pulse rounded-md bg-slate-200" />
    </div>
  );
}

/** The canvas, with type and team names once /types and /teams answer, and their ids until then. */
function Canvas({ graph }: { graph: Graph }) {
  const nodeTypes = useNodeTypes();
  const teams = useTeams();
  const flow = useMemo(
    () =>
      toLandscapeFlow(graph, {
        typeNames: new Map((nodeTypes.data ?? []).map((t) => [t.id, t.name])),
        teamNames: new Map((teams.data ?? []).map((t) => [t.id, t.name])),
      }),
    [graph, nodeTypes.data, teams.data],
  );
  return <LandscapeCanvas flow={flow} />;
}

/**
 * / and /landscape?env=: one environment's whole graph on a canvas, the first environment when env
 * is missing. [SPEC-landscape-view-01], [SPEC-landscape-view-02]
 */
export function LandscapePage() {
  const [params, setParams] = useSearchParams();
  const environments = useEnvironments();
  const options = environments.data ?? [];
  const env = params.get("env") ?? options[0]?.id ?? "";
  const graph = useGraph(env);

  const unknown =
    (environments.isSuccess && options.length > 0 && !options.some((o) => o.id === env)) ||
    (graph.error instanceof ApiError && graph.error.status === 422);

  const onEnvironment = (next: string) =>
    setParams((p) => {
      p.set("env", next);
      return p;
    });

  let body: ReactNode;
  if (environments.isPending) {
    body = <Loading />;
  } else if (environments.isError) {
    body = <Failed onRetry={() => void environments.refetch()} />;
  } else if (options.length === 0) {
    body = <p>No environments are configured</p>;
  } else if (unknown) {
    body = <p role="alert">Environment {env} doesn&apos;t exist</p>;
  } else if (graph.isPending) {
    body = <Loading />;
  } else if (graph.isError) {
    body = <Failed onRetry={() => void graph.refetch()} />;
  } else if (graph.data.nodes.length === 0) {
    body = <p>Nothing modelled in {env} yet</p>;
  } else {
    body = <Canvas graph={graph.data} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-xl font-semibold">Landscape</h2>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Environment
          <select className={selectClass} value={env} onChange={(e) => onEnvironment(e.target.value)}>
            {env !== "" && !options.some((o) => o.id === env) && <option value={env}>{env}</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {body}
    </div>
  );
}
