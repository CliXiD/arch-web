import { Link } from "react-router";

import type { Edge } from "../api/nodes";
import { Attributes } from "./Attributes";
import { nodePath } from "./paths";

const cellClass = "px-3 py-2 text-left";

const linkClass =
  "rounded-sm font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

/**
 * One direction of a node's edges as a table named by its heading: the edge type, the other node
 * (a link to its page) and the edge's attributes. [SPEC-app-focus-view-04], [NFR-006]
 */
export function EdgeTable({
  env,
  edges,
  direction,
}: {
  env: string;
  edges: Edge[];
  direction: "outgoing" | "incoming";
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
              </tr>
            </thead>
            <tbody>
              {edges.map((e) => {
                const other = outgoing ? e.to : e.from;
                return (
                  <tr key={e.uid} className="border-b border-slate-100 align-top last:border-b-0">
                    <td className={cellClass}>{e.type}</td>
                    <td className={`${cellClass} break-all`}>
                      <Link to={nodePath(env, other)} className={linkClass}>
                        {other}
                      </Link>
                    </td>
                    <td className={cellClass}>
                      <Attributes attributes={e.attributes} empty="None" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
