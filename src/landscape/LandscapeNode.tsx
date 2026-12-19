import { Handle, type NodeProps, Position } from "@xyflow/react";
import { createContext, type ReactNode, useContext } from "react";

import { hiddenLinksText, type Kind, type LandscapeFlowNode } from "./flow";

const badgeClass =
  "absolute -top-2.5 -right-2.5 rounded-full border border-white bg-slate-700 px-1.5 text-xs font-semibold text-white";

/** Whether the canvas shows labels at the current node count and zoom (see showLabels). */
export const LabelsContext = createContext(true);

const iconPaths: Record<Kind, ReactNode> = {
  // A window: an application.
  application: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M7 6.5h.01M10 6.5h.01" />
    </>
  ),
  // Two stacked servers: infrastructure.
  infrastructure: (
    <>
      <rect x="3" y="4" width="18" height="7" rx="1.5" />
      <rect x="3" y="13" width="18" height="7" rx="1.5" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </>
  ),
  // Three linked points: a network.
  network: (
    <>
      <circle cx="12" cy="5" r="2" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
      <path d="M12 7v5M12 12l-5.5 5.5M12 12l5.5 5.5" />
    </>
  ),
  // A cloud: an external system.
  external: <path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z" />,
  // Two people: a team.
  team: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M15.5 14.2A5 5 0 0 1 21 19" />
    </>
  ),
};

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
      {iconPaths[kind]}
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
