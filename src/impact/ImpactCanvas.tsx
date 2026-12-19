import "@xyflow/react/dist/style.css";

import { Background, Controls, Handle, type NodeProps, Position, ReactFlow } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";

import type { Impact } from "../api/impact";
import { CriticalityBadge, RetiredLabel } from "./criticality";
import { type Flow, type ImpactFlowNode, toFlow } from "./flow";
import { layout } from "./layout";

function ImpactNode({ data }: NodeProps<ImpactFlowNode>) {
  return (
    <div className="flex w-44 flex-col">
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <span className="truncate font-medium">{data.name}</span>
      {data.distance && <span className="text-xs">{data.distance}</span>}
      <span className="mt-1 flex gap-1">
        <CriticalityBadge criticality={data.criticality} />
        {data.retired && <RetiredLabel />}
      </span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

const nodeTypes = { impact: ImpactNode };

/** The impact as a read-only graph: the root highlighted, upstream left, downstream right. */
export function ImpactCanvas({ impact }: { impact: Impact }) {
  const flow = useMemo(() => toFlow(impact), [impact]);
  const [laidOut, setLaidOut] = useState<{ flow: Flow; nodes: ImpactFlowNode[] } | null>(null);

  useEffect(() => {
    let live = true;
    // On a layout failure the columns from toFlow stay.
    layout(flow).then(
      (nodes) => live && setLaidOut({ flow, nodes }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [flow]);

  const ready = laidOut?.flow === flow;
  return (
    <section aria-label="Impact graph" className="h-[32rem] rounded-md border border-slate-200 bg-stone-50">
      <ReactFlow
        // Always light: the app has no dark theme, and a dark pane would cover the off-white surface.
        forceColorMode="light"
        // A new key once laid out fits the view to the final positions.
        key={ready ? "laid-out" : "columns"}
        nodes={ready ? laidOut.nodes : flow.nodes}
        edges={flow.edges}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        fitView
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </section>
  );
}
