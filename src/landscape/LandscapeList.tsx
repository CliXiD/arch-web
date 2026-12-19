import { type Ref, useEffect, useRef } from "react";

import type { Graph } from "../api/graph";
import type { Highlight, OpenNode } from "./LandscapeCanvas";
import { edgeLabel } from "./flow";
import type { Labels } from "./labels";

const tableClass = "w-full border-collapse rounded-md border border-slate-200 bg-white text-left text-sm";
const captionClass = "mb-2 text-left text-base font-semibold";
const thClass = "border-b border-slate-200 bg-slate-50 px-3 py-2 font-medium text-slate-700";
const tdClass = "border-b border-slate-100 px-3 py-2 align-top text-slate-900";
/** The search result's row: a background and an outline, not only a colour. */
const highlightRowClass = "bg-amber-50 outline-2 -outline-offset-2 outline-slate-900";
const nameClass =
  "rounded-sm text-left font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

/**
 * The landscape as two tables, Nodes then Edges, in the API's order: the accessible alternative to
 * the canvas ([SPEC-landscape-view-08], [NFR-006]). A node's name opens its details through onOpen.
 * ref is the Nodes table, focused when the name that opened the details is gone. The highlighted
 * node's row is marked current and scrolled into view each time it is chosen. [SPEC-landscape-view-03]
 * With hiddenLinks (a layer is chosen), the Nodes table ends with a Hidden links column: each node's
 * count of links to nodes the layer hides, 0 when it has none. [SPEC-landscape-view-06]
 */
export function LandscapeList({
  graph,
  labels,
  hiddenLinks,
  highlight,
  onOpen,
  ref,
}: {
  graph: Graph;
  labels: Labels;
  hiddenLinks?: Map<string, number>;
  highlight: Highlight | null;
  onOpen: OpenNode;
  ref?: Ref<HTMLTableElement>;
}) {
  const highlightRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlight) highlightRow.current?.scrollIntoView({ block: "center" });
  }, [highlight]);

  const names = new Map(graph.nodes.map((n) => [n.id, n.name]));
  const name = (id: string) => names.get(id) ?? id;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <table ref={ref} tabIndex={-1} className={tableClass}>
        <caption className={captionClass}>Nodes</caption>
        <thead>
          <tr>
            {["Name", "Id", "Kind", "Type", "Owner", "Tags", ...(hiddenLinks ? ["Hidden links"] : [])].map((h) => (
              <th key={h} scope="col" className={thClass}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {graph.nodes.map((n) => (
            <tr
              key={n.id}
              ref={n.id === highlight?.id ? highlightRow : undefined}
              aria-current={n.id === highlight?.id ? "true" : undefined}
              className={n.id === highlight?.id ? highlightRowClass : undefined}
            >
              <td className={tdClass}>
                <button type="button" className={nameClass} onClick={(e) => onOpen(n.id, e.currentTarget)}>
                  {n.name}
                </button>
              </td>
              <td className={tdClass}>{n.id}</td>
              <td className={tdClass}>{n.kind}</td>
              <td className={tdClass}>{labels.type(n.type)}</td>
              <td className={tdClass}>{labels.team(n.owner)}</td>
              <td className={tdClass}>{n.tags.join(", ")}</td>
              {hiddenLinks && <td className={tdClass}>{hiddenLinks.get(n.id) ?? 0}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <table className={tableClass}>
        <caption className={captionClass}>Edges</caption>
        <thead>
          <tr>
            {["Type", "From", "To", "Attributes"].map((h) => (
              <th key={h} scope="col" className={thClass}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {graph.edges.map((e) => (
            <tr key={e.uid}>
              <td className={tdClass}>{e.type}</td>
              <td className={tdClass}>{name(e.from)}</td>
              <td className={tdClass}>{name(e.to)}</td>
              <td className={tdClass}>{edgeLabel(e) ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
