import { type ReactNode, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";

import { type Graph, useGraph, useNodeTypes, useTeams } from "../api/graph";
import { useEnvironments } from "../api/impact";
import { ApiError, useMe } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { canAddNode } from "../nodes/access";
import { type FilterKey, filterGraph, filterKeys, filterOptions, type Filters, readFilters } from "./filters";
import { toLandscapeFlow } from "./flow";
import { toLabels } from "./labels";
import { type Highlight, LandscapeCanvas, type OpenNode } from "./LandscapeCanvas";
import { LandscapeFilters } from "./LandscapeFilters";
import { LandscapeExport } from "./LandscapeExport";
import { LandscapeList } from "./LandscapeList";
import { type Layer, layerGraph, layers, readLayer } from "./layers";
import { linkClass, NodePanel } from "./NodePanel";
import { NodeSearch } from "./NodeSearch";
import { focusPath } from "./paths";

const selectClass = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";
const toggleClass =
  "px-3 py-1 text-sm font-medium first:rounded-l-md last:rounded-r-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
const toggleOn = "bg-slate-900 text-white";
const toggleOff = "bg-white text-slate-900 hover:bg-slate-100";

type View = "graph" | "list";

/** The Layer control's options: All (no layer), then each layer. [SPEC-landscape-view-06] */
const layerOptions: [Layer | null, string][] = [
  [null, "All"],
  ...layers.map((l): [Layer, string] => [l.value, l.label]),
];

/** The selected node, and the element focus returns to; it holds only for the env and view it was chosen in. */
type Selection = { env: string; view: View; id: string; opener: HTMLElement };

/** The node a search result chose; like Selection, it holds only for the env and view it was chosen in. */
type Found = Highlight & { env: string; view: View };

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
 * The search box and the filters, then the canvas or the tables of the nodes the filters and then the
 * layer keep, and the selected node's details beside them. A node with links to nodes the layer hides
 * shows their count. Type and team names come once /types and /teams answer, their ids until then, the
 * same in all of them. While any node shows, the Export button goes into exportSlot, in the page's
 * header. [SPEC-landscape-view-03], [SPEC-landscape-view-04], [SPEC-landscape-view-05],
 * [SPEC-landscape-view-06], [SPEC-landscape-view-07]
 */
function Landscape({
  graph: all,
  env,
  exportSlot,
  view,
  filters,
  layer,
  q,
  onToggleFilter,
  onClearFilters,
  onLayer,
  onQuery,
}: {
  graph: Graph;
  env: string;
  /** The header element the Export button renders into; null until it mounts. */
  exportSlot: HTMLElement | null;
  view: View;
  filters: Filters;
  layer: Layer | null;
  q: string;
  onToggleFilter: (key: FilterKey, value: string) => void;
  onClearFilters: () => void;
  onLayer: (layer: Layer | null) => void;
  onQuery: (q: string) => void;
}) {
  const navigate = useNavigate();
  const nodeTypes = useNodeTypes();
  const teams = useTeams();
  const labels = useMemo(() => toLabels(nodeTypes.data ?? [], teams.data ?? []), [nodeTypes.data, teams.data]);
  const options = useMemo(() => filterOptions(all, labels), [all, labels]);
  const filtered = useMemo(() => filterGraph(all, filters), [all, filters]);
  // The layer after the filters: a node a filter hides adds nothing to any hidden-link count.
  const { graph, hiddenLinks } = useMemo(() => layerGraph(filtered, layer), [filtered, layer]);
  const flow = useMemo(() => toLandscapeFlow(graph, labels, hiddenLinks), [graph, labels, hiddenLinks]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  // Focused on close when the opener is gone, e.g. a canvas node culled after a pan.
  const canvas = useRef<HTMLElement>(null);
  const nodesTable = useRef<HTMLTableElement>(null);

  // The details close when the environment or the view changes, or the node leaves the graph.
  const node =
    selected && selected.env === env && selected.view === view
      ? graph.nodes.find((n) => n.id === selected.id)
      : undefined;
  if (selected && !node) setSelected(null);

  // The same for the search result, against the nodes the filters and the layer keep.
  const highlight =
    found && found.env === env && found.view === view && graph.nodes.some((n) => n.id === found.id) ? found : null;
  if (found && !highlight) setFound(null);

  const onOpen: OpenNode = (id, opener) => setSelected({ env, view, id, opener });
  const onFocus = (id: string) => void navigate(focusPath(env, id));
  const onClose = () => {
    const opener = selected?.opener;
    setSelected(null);
    if (opener?.isConnected) opener.focus();
    else (view === "list" ? nodesTable : canvas).current?.focus();
  };

  let content: ReactNode;
  if (graph.nodes.length === 0) {
    content = (
      <div className="flex flex-1 items-center gap-3">
        <p>No nodes match these filters</p>
        {layer !== null && (
          <button type="button" className={buttonClass} onClick={() => onLayer(null)}>
            Show all layers
          </button>
        )}
      </div>
    );
  } else if (view === "list") {
    content = (
      <LandscapeList
        ref={nodesTable}
        graph={graph}
        labels={labels}
        hiddenLinks={hiddenLinks}
        highlight={highlight}
        onOpen={onOpen}
      />
    );
  } else {
    content = <LandscapeCanvas ref={canvas} flow={flow} highlight={highlight} onOpen={onOpen} onFocus={onFocus} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {exportSlot &&
        graph.nodes.length > 0 &&
        createPortal(
          <LandscapeExport input={{ graph, hiddenLinks, labels, env, highlight: highlight?.id ?? null }} flow={flow} />,
          exportSlot,
        )}
      <NodeSearch nodes={graph.nodes} q={q} onQuery={onQuery} onChoose={(id) => setFound({ env, view, id })} />
      <LandscapeFilters options={options} filters={filters} onToggle={onToggleFilter} onClear={onClearFilters} />
      <div className="flex items-start gap-4">
        {content}
        {node && <NodePanel node={node} env={env} labels={labels} onClose={onClose} />}
      </div>
    </div>
  );
}

/**
 * / and /landscape?env=&view=&kind=&type=&owner=&tag=&layer=&q=: one environment's whole graph on a
 * canvas, the first environment when env is missing; with view=list, as two tables. kind, type, owner
 * and tag repeat once per selected value; layer shows one layer's nodes (All when missing or unknown);
 * q is the search text. After a delete, the router state's `deleted` name shows "<name> was deleted".
 * [SPEC-landscape-view-01], [SPEC-landscape-view-02], [SPEC-landscape-view-03],
 * [SPEC-landscape-view-04], [SPEC-landscape-view-06], [SPEC-landscape-view-08]
 */
export function LandscapePage() {
  const [params, setParams] = useSearchParams();
  // Only from navigation state, never the URL: the next landscape navigation drops it.
  const deleted = (useLocation().state as { deleted?: unknown } | null)?.deleted;
  const environments = useEnvironments();
  const options = environments.data ?? [];
  const env = params.get("env") ?? options[0]?.id ?? "";
  const view: View = params.get("view") === "list" ? "list" : "graph";
  const q = params.get("q") ?? "";
  // Only the filter parameters: typing a search keeps the filtered graph, so the canvas isn't laid out again.
  const filterQuery = new URLSearchParams(filterKeys.flatMap((k) => params.getAll(k).map((v) => [k, v]))).toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(filterQuery)), [filterQuery]);
  // A string or null like filterQuery, so typing a search keeps the layered graph and its layout.
  const layer = readLayer(params);
  const graph = useGraph(env);
  const me = useMe();
  // Hidden from viewers, not access control: the API checks the role. [SPEC-identity-access-05]
  const addNode =
    canAddNode(me.data) && options.some((o) => o.id === env) ? `/nodes/new?env=${encodeURIComponent(env)}` : null;
  const [exportSlot, setExportSlot] = useState<HTMLElement | null>(null);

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

  const onToggleFilter = (key: FilterKey, value: string) =>
    setParams((p) => {
      if (p.getAll(key).includes(value)) p.delete(key, value);
      else p.append(key, value);
      return p;
    });

  const onLayer = (next: Layer | null) =>
    setParams((p) => {
      if (next === null) p.delete("layer");
      else p.set("layer", next);
      return p;
    });

  const onClearFilters = () =>
    setParams((p) => {
      for (const k of filterKeys) p.delete(k);
      return p;
    });

  // One history entry for the search, not one per keystroke.
  const onQuery = (next: string) =>
    setParams(
      (p) => {
        if (next === "") p.delete("q");
        else p.set("q", next);
        return p;
      },
      { replace: true },
    );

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
    body = (
      <div className="flex flex-col items-start gap-2">
        <p>Nothing modelled in {env} yet</p>
        {addNode && (
          <Link to={addNode} className={`${linkClass} text-sm`}>
            Add a node
          </Link>
        )}
      </div>
    );
  } else {
    body = (
      <Landscape
        graph={graph.data}
        env={env}
        exportSlot={exportSlot}
        view={view}
        filters={filters}
        layer={layer}
        q={q}
        onToggleFilter={onToggleFilter}
        onClearFilters={onClearFilters}
        onLayer={onLayer}
        onQuery={onQuery}
      />
    );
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
          <div role="group" aria-label="Layer" className="flex rounded-md border border-slate-300">
            {layerOptions.map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={layer === value}
                className={`${toggleClass} ${layer === value ? toggleOn : toggleOff}`}
                onClick={() => onLayer(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {/* The Export button, from Landscape: only while it shows nodes. No box, so no gap when empty. */}
          <div ref={setExportSlot} className="contents" />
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
          {addNode && (
            <Link to={addNode} className={buttonClass}>
              Add node
            </Link>
          )}
        </div>
      </div>
      {typeof deleted === "string" && (
        <p role="status" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
          {deleted} was deleted
        </p>
      )}
      {body}
    </div>
  );
}
