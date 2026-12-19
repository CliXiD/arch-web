import Elk, { type ELK, type ElkNode } from "elkjs/lib/elk-api";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";

import { type Flow, type ImpactFlowNode, nodeHeight, nodeWidth } from "./flow";

let elk: ELK | undefined;

/**
 * Positions the nodes with ELK's layered algorithm, edges pointing right, so upstream sits left of
 * the root and downstream right of it. ELK runs in a web worker ([ADR-0007]).
 */
export async function layout({ nodes, edges }: Flow): Promise<ImpactFlowNode[]> {
  elk ??= new Elk({ workerUrl: elkWorkerUrl });
  const graph: ElkNode = {
    id: "impact",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
    },
    children: nodes.map((n) => ({ id: n.id, width: nodeWidth, height: nodeHeight })),
    edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };
  const laidOut = await elk.layout(graph);
  const positions = new Map((laidOut.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
  return nodes.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position }));
}
