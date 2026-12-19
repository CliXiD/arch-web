import "@xyflow/react/dist/style.css";

import { Background, Controls, Handle, type NodeMouseHandler, type NodeProps, Position, ReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";

import type { Impact } from "../api/impact";
import { ContextMenu } from "../components/ContextMenu";
import { CriticalityBadge, RetiredLabel } from "./criticality";
import { type Flow, type ImpactFlowNode, toFlow } from "./flow";
import { layout } from "./layout";
import { impactPath } from "./paths";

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

type Menu = { x: number; y: number; node: ImpactFlowNode };

const ignoreClick = () => {};

/**
 * The impact as a read-only graph: the root highlighted, upstream left, downstream right.
 * Right-clicking a node opens a menu whose Show impact opens that node's impact in env, keeping the
 * CR reference cr. Hidden in print: the lists carry the same result.
 */
export function ImpactCanvas({ impact, env, cr }: { impact: Impact; env: string; cr: string }) {
  const navigate = useNavigate();
  const flow = useMemo(() => toFlow(impact), [impact]);
  const [laidOut, setLaidOut] = useState<{ flow: Flow; nodes: ImpactFlowNode[] } | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  // The right-clicked node's element, focused again when the menu closes without navigating.
  const restoreFocus = useRef<HTMLElement | null>(null);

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

  const closeMenu = useCallback(() => setMenu(null), []);

  useEffect(() => {
    if (menu) return;
    const node = restoreFocus.current;
    restoreFocus.current = null;
    if (node?.isConnected) node.focus();
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    window.addEventListener("scroll", closeMenu);
    return () => window.removeEventListener("scroll", closeMenu);
  }, [menu, closeMenu]);

  const onNodeContextMenu: NodeMouseHandler<ImpactFlowNode> = (event, node) => {
    event.preventDefault();
    restoreFocus.current =
      (event.target as Element).closest<HTMLElement>(".react-flow__node") ?? (event.currentTarget as HTMLElement);
    setMenu({ x: event.clientX, y: event.clientY, node });
  };

  const ready = laidOut?.flow === flow;
  return (
    <section aria-label="Impact graph" className="h-[32rem] rounded-md border border-slate-200 bg-stone-50 print:hidden">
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
        // React Flow gives nodes pointer events only with a click or mouse handler (a context menu
        // one doesn't count), so a left-click does nothing here and the right-click reaches the node.
        onNodeClick={ignoreClick}
        onNodeContextMenu={onNodeContextMenu}
        onMoveStart={closeMenu}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
      {menu && (
        <ContextMenu
          position={{ x: menu.x, y: menu.y }}
          onClose={closeMenu}
          items={[
            {
              label: "Show impact",
              accessibleName: `Show impact of ${menu.node.data.name}`,
              disabled: menu.node.data.side === "root",
              onSelect: () => {
                // The page shows another node: its element is gone or no longer the one chosen.
                restoreFocus.current = null;
                void navigate(impactPath(env, menu.node.id, cr));
              },
            },
          ]}
        />
      )}
    </section>
  );
}
