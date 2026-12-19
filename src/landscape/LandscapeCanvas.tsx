import "@xyflow/react/dist/style.css";

import { Background, Controls, type Edge, ReactFlow, ReactFlowProvider, useViewportStore } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";

import { layoutGraph } from "../graph/layout";
import { type LandscapeFlow, type LandscapeFlowNode, nodeHeight, nodeWidth, showLabels } from "./flow";
import { LabelsContext, LandscapeNode } from "./LandscapeNode";

const nodeTypes = { landscape: LandscapeNode };

const layeredRight = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "80",
};

const fitAllNodes = { includeHiddenNodes: true };

function LandscapeFlowView({ nodes, edges }: { nodes: LandscapeFlowNode[]; edges: Edge[] }) {
  // A boolean selector on the viewport store (useStore before React Flow 13): the canvas re-renders
  // when labels toggle, not on every zoom step.
  const labels = useViewportStore((s) => showLabels(nodes.length, s.transform[2]));
  const shownEdges = useMemo(() => (labels ? edges : edges.map((e) => ({ ...e, label: undefined }))), [labels, edges]);
  return (
    <LabelsContext value={labels}>
      <ReactFlow
        // Always light: the app has no dark theme, and a dark pane would cover the off-white surface.
        forceColorMode="light"
        nodes={nodes}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onlyRenderVisibleElements
        fitView
        // Nodes off screen are never rendered, so never measured: fit to every node's initial size
        // instead of only the measured ones.
        fitViewOptions={fitAllNodes}
        // Far enough out to fit a whole landscape of 2,000 nodes. [NFR-005]
        minZoom={0.05}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </LabelsContext>
  );
}

/** One environment's whole graph, read-only, laid out left to right by ELK. [SPEC-landscape-view-01] */
export function LandscapeCanvas({ flow }: { flow: LandscapeFlow }) {
  const [laidOut, setLaidOut] = useState<{ flow: LandscapeFlow; nodes: LandscapeFlowNode[] } | null>(null);

  useEffect(() => {
    let live = true;
    // On a layout failure the grid from toLandscapeFlow stays.
    layoutGraph(flow.nodes, flow.edges, { width: nodeWidth, height: nodeHeight }, layeredRight).then(
      (nodes) => live && setLaidOut({ flow, nodes }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [flow]);

  const ready = laidOut?.flow === flow;
  return (
    <section aria-label="Landscape graph" className="h-[36rem] rounded-md border border-slate-200 bg-stone-50">
      {/* A new key once laid out gives a fresh store, so fitView applies to the final positions. */}
      <ReactFlowProvider key={ready ? "laid-out" : "grid"}>
        <LandscapeFlowView nodes={ready ? laidOut.nodes : flow.nodes} edges={flow.edges} />
      </ReactFlowProvider>
    </section>
  );
}
