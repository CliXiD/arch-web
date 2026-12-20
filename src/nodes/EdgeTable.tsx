import { type ReactNode, useRef, useState } from "react";
import { Link } from "react-router";

import type { Edge } from "../api/nodes";
import { secondaryButtonClass } from "../changes/ChangeRequestForm";
import { Attributes } from "./Attributes";
import { DeleteEdge } from "./DeleteEdge";
import { nodePath } from "./paths";

const cellClass = "px-3 py-2 text-left";

const linkClass =
  "rounded-sm font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

/** Edit and Delete on each row, for users who may edit the node. */
export type EdgeActions = {
  /** "<type name> edge to <target name>", for the actions' names and the delete question. */
  describe: (edge: Edge) => string;
  onEdit: (edge: Edge, opener: HTMLButtonElement) => void;
  onDeleted: () => void;
  onStale: () => void;
};

function EdgeRow({
  env,
  edge,
  outgoing,
  managedBy,
  pathCell,
  actions,
}: {
  env: string;
  edge: Edge;
  outgoing: boolean;
  managedBy?: (edge: Edge) => string;
  pathCell?: (edge: Edge) => ReactNode;
  actions?: EdgeActions;
}) {
  const [deleting, setDeleting] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const other = outgoing ? edge.to : edge.from;
  const description = actions?.describe(edge);

  const close = () => {
    setDeleting(false);
    opener.current?.focus();
  };

  return (
    <>
      <tr className="border-b border-slate-100 align-top last:border-b-0">
        <td className={cellClass}>{edge.type}</td>
        <td className={`${cellClass} break-all`}>
          <Link to={nodePath(env, other)} className={linkClass}>
            {other}
          </Link>
          {managedBy && <p className="text-xs text-slate-600">{managedBy(edge)}</p>}
        </td>
        <td className={cellClass}>
          <Attributes attributes={edge.attributes} empty="None" />
        </td>
        {pathCell && <td className={cellClass}>{pathCell(edge)}</td>}
        {actions && (
          <td className={cellClass}>
            <div className="flex gap-2">
              <button
                type="button"
                className={secondaryButtonClass}
                aria-label={`Edit ${description}`}
                onClick={(e) => actions.onEdit(edge, e.currentTarget)}
              >
                Edit
              </button>
              <button
                ref={opener}
                type="button"
                className={secondaryButtonClass}
                aria-label={`Delete ${description}`}
                onClick={() => setDeleting(true)}
              >
                Delete
              </button>
            </div>
          </td>
        )}
      </tr>
      {actions && deleting && (
        <tr>
          <td colSpan={pathCell ? 5 : 4} className={cellClass}>
            <DeleteEdge
              edge={edge}
              question={`Delete the ${description}?`}
              onClose={close}
              onDeleted={() => {
                setDeleting(false);
                actions.onDeleted();
              }}
              onStale={() => {
                close();
                actions.onStale();
              }}
            />
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * One direction of a node's edges as a table named by its heading: the edge type, the other node
 * (a link to its page) and the edge's attributes. With pathCell, a Network path column follows the
 * attributes. With actions, each row also has Edit and Delete, whose confirmation opens under the
 * row; with managedBy, each row says who manages the edge.
 * [SPEC-app-focus-view-02], -04, [NFR-006], [SPEC-editing-history-03]
 */
export function EdgeTable({
  env,
  edges,
  direction,
  managedBy,
  pathCell,
  actions,
}: {
  env: string;
  edges: Edge[];
  direction: "outgoing" | "incoming";
  managedBy?: (edge: Edge) => string;
  pathCell?: (edge: Edge) => ReactNode;
  actions?: EdgeActions;
}) {
  const outgoing = direction === "outgoing";
  const heading = outgoing ? "Outgoing" : "Incoming";
  const headingId = `node-edges-${direction}`;

  return (
    <section className="flex flex-col gap-2">
      <h3 id={headingId} className="text-base font-semibold">
        {heading}
      </h3>
      {edges.length === 0 ? (
        <p className="text-sm text-slate-600">{outgoing ? "No outgoing edges" : "No incoming edges"}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
          <table aria-labelledby={headingId} className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className={`${cellClass} font-medium`}>
                  Type
                </th>
                <th scope="col" className={`${cellClass} font-medium`}>
                  {outgoing ? "To" : "From"}
                </th>
                <th scope="col" className={`${cellClass} font-medium`}>
                  Attributes
                </th>
                {pathCell && (
                  <th scope="col" className={`${cellClass} font-medium`}>
                    Network path
                  </th>
                )}
                {actions && (
                  <th scope="col" className={`${cellClass} font-medium`}>
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {edges.map((e) => (
                <EdgeRow
                  key={e.uid}
                  env={env}
                  edge={e}
                  outgoing={outgoing}
                  managedBy={managedBy}
                  pathCell={pathCell}
                  actions={actions}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
