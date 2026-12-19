import "@xyflow/react/dist/style.css";

import {
  Background,
  Controls,
  type Edge,
  type NodeMouseHandler,
  ReactFlow,
  ReactFlowProvider,
  useViewportStore,
} from "@xyflow/react";
import { type KeyboardEvent, type Ref, useEffect, useMemo, useState } from "react";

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

/** Opens the details of node id; opener is the element focus returns to when they close. */
export type OpenNode = (id: string, opener: HTMLElement) => void;

/** The rendered node element an event came from, as ImpactCanvas finds it. */
function nodeElement(event: { target: EventTarget; currentTarget: EventTarget }): HTMLElement {
  return (event.target as Element).closest<HTMLElement>(".react-flow__node") ?? (event.currentTarget as HTMLElement);
}

function LandscapeFlowView({
  nodes,
  edges,
  onOpen,
  onFocus,
}: {
  nodes: LandscapeFlowNode[];
  edges: Edge[];
  onOpen: OpenNode;
  onFocus: (id: string) => void;
}) {
  // A boolean selector on the viewport store (useStore before React Flow 13): the canvas re-renders
  // when labels toggle, not on every zoom step.
  const labels = useViewportStore((s) => showLabels(nodes.length, s.transform[2]));
  const shownEdges = useMemo(() => (labels ? edges : edges.map((e) => ({ ...e, label: undefined }))), [labels, edges]);
  const onNodeClick: NodeMouseHandler<LandscapeFlowNode> = (event, node) => onOpen(node.id, nodeElement(event));
  const onNodeDoubleClick: NodeMouseHandler<LandscapeFlowNode> = (_event, node) => onFocus(node.id);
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
        onNodeClick={onNodeClick}
        // d3-zoom's double-click zoom stops the event before React sees it, so a node's double-click
        // would only zoom.
        zoomOnDoubleClick={false}
        onNodeDoubleClick={onNodeDoubleClick}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </LabelsContext>
  );
}

/**
 * One environment's whole graph, read-only, laid out left to right by ELK. [SPEC-landscape-view-01]
 * A click or Enter on a node calls onOpen, a double-click calls onFocus. [SPEC-landscape-view-05]
 * ref is the section, focused when the element that opened the details is gone.
 */
export function LandscapeCanvas({
  flow,
  onOpen,
  onFocus,
  ref,
}: {
  flow: LandscapeFlow;
  onOpen: OpenNode;
  onFocus: (id: string) => void;
  ref?: Ref<HTMLElement>;
}) {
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

  // React Flow's own Enter on a node only selects it, and selection is off: Enter opens the details.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter") return;
    const node = (event.target as Element).closest<HTMLElement>(".react-flow__node");
    const id = node?.dataset.id;
    if (!node || id === undefined) return;
    event.preventDefault();
    onOpen(id, node);
  };

  const ready = laidOut?.flow === flow;
  return (
    <section
      ref={ref}
      aria-label="Landscape graph"
      tabIndex={-1}
      className="h-[36rem] min-w-0 flex-1 rounded-md border border-slate-200 bg-stone-50"
      onKeyDown={onKeyDown}
    >
      {/* A new key once laid out gives a fresh store, so fitView applies to the final positions. */}
      <ReactFlowProvider key={ready ? "laid-out" : "grid"}>
        <LandscapeFlowView
          nodes={ready ? laidOut.nodes : flow.nodes}
          edges={flow.edges}
          onOpen={onOpen}
          onFocus={onFocus}
        />
      </ReactFlowProvider>
    </section>
  );
}
