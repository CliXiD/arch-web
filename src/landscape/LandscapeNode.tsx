import { Handle, type NodeProps, Position } from "@xyflow/react";
import { createContext, createElement, useContext } from "react";

import { hiddenLinksText, type Kind, type LandscapeFlowNode } from "./flow";
import { iconShapes } from "./icons";

const badgeClass =
  "absolute -top-2.5 -right-2.5 rounded-full border border-white bg-slate-700 px-1.5 text-xs font-semibold text-white";

/** Whether the canvas shows labels at the current node count and zoom (see showLabels). */
export const LabelsContext = createContext(true);

function KindIcon({ kind }: { kind: Kind }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconShapes[kind].map((shape, i) => createElement(shape.tag, { key: i, ...shape.attrs }))}
    </svg>
  );
}

/**
 * A landscape node: its kind's icon, name, type and owner; only the icon when labels are hidden. A node
 * with links the layer hides shows their count as a +<n> badge in its corner, in both states; the node's
 * label already announces it, so the badge is hidden from assistive technology. [SPEC-landscape-view-06]
 */
export function LandscapeNode({ data }: NodeProps<LandscapeFlowNode>) {
  const labels = useContext(LabelsContext);
  return (
    // Icon only: a compact card with the icon centred, not the full-width card. The layout still
    // reserves nodeWidth, so the spacing doesn't change.
    <div className={labels ? "flex w-44 items-start gap-2" : "flex items-center justify-center"}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <KindIcon kind={data.kind} />
      {labels && (
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{data.name}</span>
          <span className="truncate text-xs text-slate-600">{data.typeLabel}</span>
          <span className="truncate text-xs text-slate-600">{data.ownerLabel}</span>
        </div>
      )}
      {data.hiddenLinks !== undefined && (
        <span
          aria-hidden="true"
          title={hiddenLinksText(data.hiddenLinks)}
          className={badgeClass}
        >
          +{data.hiddenLinks}
        </span>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
