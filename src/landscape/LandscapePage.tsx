import { type ReactNode, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { type Graph, useGraph, useNodeTypes, useTeams } from "../api/graph";
import { useEnvironments } from "../api/impact";
import { ApiError } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { toLandscapeFlow } from "./flow";
import { toLabels } from "./labels";
import { LandscapeCanvas, type OpenNode } from "./LandscapeCanvas";
import { LandscapeList } from "./LandscapeList";
import { NodePanel } from "./NodePanel";
import { focusPath } from "./paths";

const selectClass = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";
const toggleClass =
  "px-3 py-1 text-sm font-medium first:rounded-l-md last:rounded-r-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const toggleOn = "bg-slate-900 text-white";
const toggleOff = "bg-white text-slate-900 hover:bg-slate-100";

type View = "graph" | "list";

/** The selected node, and the element focus returns to; it holds only for the env and view it was chosen in. */
type Selection = { env: string; view: View; id: string; opener: HTMLElement };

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

/**
 * The canvas or the tables, and the selected node's details beside them. Type and team names come
 * once /types and /teams answer, their ids until then, the same in all three. [SPEC-landscape-view-05]
 */
function Landscape({ graph, env, view }: { graph: Graph; env: string; view: View }) {
  const navigate = useNavigate();
  const nodeTypes = useNodeTypes();
  const teams = useTeams();
  const labels = useMemo(() => toLabels(nodeTypes.data ?? [], teams.data ?? []), [nodeTypes.data, teams.data]);
  const flow = useMemo(() => toLandscapeFlow(graph, labels), [graph, labels]);
  const [selected, setSelected] = useState<Selection | null>(null);
  // Focused on close when the opener is gone, e.g. a canvas node culled after a pan.
  const canvas = useRef<HTMLElement>(null);
  const nodesTable = useRef<HTMLTableElement>(null);

  // The details close when the environment or the view changes, or the node leaves the graph.
  const node =
    selected && selected.env === env && selected.view === view
      ? graph.nodes.find((n) => n.id === selected.id)
      : undefined;
  if (selected && !node) setSelected(null);

  const onOpen: OpenNode = (id, opener) => setSelected({ env, view, id, opener });
  const onFocus = (id: string) => void navigate(focusPath(env, id));
  const onClose = () => {
    const opener = selected?.opener;
    setSelected(null);
    if (opener?.isConnected) opener.focus();
    else (view === "list" ? nodesTable : canvas).current?.focus();
  };

  return (
    <div className="flex items-start gap-4">
      {view === "list" ? (
        <LandscapeList ref={nodesTable} graph={graph} labels={labels} onOpen={onOpen} />
      ) : (
        <LandscapeCanvas ref={canvas} flow={flow} onOpen={onOpen} onFocus={onFocus} />
      )}
      {node && <NodePanel node={node} env={env} labels={labels} onClose={onClose} />}
    </div>
  );
}

/**
 * / and /landscape?env=: one environment's whole graph on a canvas, the first environment when env
 * is missing; with view=list, as two tables. [SPEC-landscape-view-01], [SPEC-landscape-view-02],
 * [SPEC-landscape-view-08]
 */
export function LandscapePage() {
  const [params, setParams] = useSearchParams();
  const environments = useEnvironments();
  const options = environments.data ?? [];
  const env = params.get("env") ?? options[0]?.id ?? "";
  const view: View = params.get("view") === "list" ? "list" : "graph";
  const graph = useGraph(env);

  const unknown =
    (environments.isSuccess && options.length > 0 && !options.some((o) => o.id === env)) ||
    (graph.error instanceof ApiError && graph.error.status === 422);

  const onEnvironment = (next: string) =>
    setParams((p) => {
      p.set("env", next);
      return p;
    });

  const onView = (next: View) =>
    setParams((p) => {
      if (next === "list") p.set("view", "list");
      else p.delete("view");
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
    body = <Landscape graph={graph.data} env={env} view={view} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-xl font-semibold">Landscape</h2>
        <div className="flex flex-wrap items-end gap-4">
          <div role="group" aria-label="View" className="flex rounded-md border border-slate-300">
            {(
              [
                ["graph", "Graph"],
                ["list", "List"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                className={`${toggleClass} ${view === value ? toggleOn : toggleOff}`}
                onClick={() => onView(value)}
              >
                {label}
              </button>
            ))}
          </div>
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
      </div>
      {body}
    </div>
  );
}
