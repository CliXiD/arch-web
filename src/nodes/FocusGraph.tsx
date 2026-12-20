import { useId } from "react";
import { Link } from "react-router";

import type { Neighbourhood, NeighbourhoodNode, useNeighbourhood } from "../api/nodes";
import { buttonClass } from "../components/StatusMessage";
import { type FocusColumn, focusColumns } from "./focus";
import { NetworkPathLinks } from "./NetworkPathLinks";
import { networkPath, type PathElement } from "./networkPath";
import { nodePath } from "./paths";

export const depths = [1, 2, 3] as const;

/** The depth of a `depth` search parameter: 1 when it is missing or not 1, 2 or 3. */
export function depthOf(param: string | null): number {
  return depths.find((d) => String(d) === param) ?? 1;
}

const selectClass = "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm";

function NodeLink({ env, node }: { env: string; node: NeighbourhoodNode }) {
  return (
    <>
      <Link to={nodePath(env, node.id)} className="break-words font-medium text-slate-900 underline hover:text-slate-700">
        {node.name}
      </Link>{" "}
      <span className="text-xs text-slate-600">
        {node.type} · {node.owner}
      </span>
    </>
  );
}

/**
 * A column of the focus graph. With paths (Calls / depends on), each entry the root calls shows its
 * network path, or "No network path modelled", under it. [SPEC-app-focus-view-02]
 */
function Column({
  env,
  column,
  paths,
}: {
  env: string;
  column: FocusColumn;
  paths?: Map<string, PathElement[] | undefined>;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-48 flex-1 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3">
      <h3 id={headingId} className="text-base font-semibold">
        {column.label}
      </h3>
      {column.entries.length === 0 ? (
        <p className="text-sm text-slate-600">None</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {column.entries.map((entry) => (
            <li key={entry.node.id}>
              <NodeLink env={env} node={entry.node} />
              {paths?.has(entry.node.id) && <NetworkPathLinks env={env} path={paths.get(entry.node.id)} />}
              {entry.links.length > 0 && <p className="text-xs text-slate-600">{entry.links.join(", ")}</p>}
              {entry.children.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1 border-l border-slate-200 pl-3">
                  {entry.children.map((child) => (
                    <li key={child.id}>
                      <NodeLink env={env} node={child} />{" "}
                      <span className="text-xs text-slate-600">{child.distance} hops</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The focus graph: the node in the middle, the columns of its incoming links before it and of its
 * outgoing links and Other links after it, each neighbour a link to its page with deeper nodes
 * nested under it, and the network path of each node it calls. Semantic HTML, no canvas; the Edges
 * tab stays the list alternative. [SPEC-app-focus-view-01], -02, [NFR-006]
 */
export function FocusGraph({ env, neighbourhood }: { env: string; neighbourhood: Neighbourhood }) {
  const columns = focusColumns(neighbourhood);
  const incoming = columns.filter((c) => c.id === "called_by");
  const outgoing = columns.filter((c) => c.id !== "called_by");
  const { node } = neighbourhood;
  // The network path of each target of the root's outgoing calls edges, undefined without one.
  const callPaths = new Map(
    neighbourhood.edges
      .filter((e) => e.type === "calls" && e.from === node.id && e.to !== node.id)
      .map((e) => [e.to, networkPath(neighbourhood, e)]),
  );
  return (
    <div className="flex flex-wrap items-start gap-3">
      {incoming.map((c) => (
        <Column key={c.id} env={env} column={c} />
      ))}
      <div className="flex min-w-40 flex-col gap-1 self-center rounded-md border-2 border-slate-900 bg-white p-3 text-sm">
        <span className="break-words font-semibold">{node.name}</span>
        <span className="text-xs text-slate-600">
          {node.type} · {node.owner}
        </span>
      </div>
      {outgoing.map((c) => (
        <Column key={c.id} env={env} column={c} paths={c.id === "calls" ? callPaths : undefined} />
      ))}
    </div>
  );
}

/**
 * The Overview panel: the Depth control and the focus graph, with loading, error and empty states.
 * Problem bodies are never shown. [SPEC-app-focus-view-01], [NFR-001]
 */
export function FocusPanel({
  env,
  query,
  depth,
  onDepth,
}: {
  env: string;
  query: ReturnType<typeof useNeighbourhood>;
  depth: number;
  onDepth: (depth: number) => void;
}) {
  const depthId = useId();
  if (query.data && query.data.nodes.length === 0) {
    return <p className="text-sm text-slate-600">This node has no links yet</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <label htmlFor={depthId}>Depth</label>
        <select id={depthId} className={selectClass} value={depth} onChange={(e) => onDepth(Number(e.target.value))}>
          {depths.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {query.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load the focus graph</p>
          <button type="button" className={buttonClass} onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : !query.data ? (
        <p role="status" className="text-sm text-slate-600">
          Loading the focus graph…
        </p>
      ) : (
        <FocusGraph env={env} neighbourhood={query.data} />
      )}
    </div>
  );
}
