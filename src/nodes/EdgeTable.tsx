import { Link } from "react-router";

import type { Edge } from "../api/nodes";
import { Attributes } from "./Attributes";
import { nodePath } from "./paths";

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
        <table aria-labelledby={headingId} className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th scope="col" className="py-2 pr-4 font-medium">
                Type
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                {outgoing ? "To" : "From"}
              </th>
              <th scope="col" className="py-2 font-medium">
                Attributes
              </th>
            </tr>
          </thead>
          <tbody>
            {edges.map((e) => {
              const other = outgoing ? e.to : e.from;
              return (
                <tr key={e.uid} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-4">{e.type}</td>
                  <td className="py-2 pr-4">
                    <Link to={nodePath(env, other)} className={linkClass}>
                      {other}
                    </Link>
                  </td>
                  <td className="py-2">
                    <Attributes attributes={e.attributes} empty="None" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
