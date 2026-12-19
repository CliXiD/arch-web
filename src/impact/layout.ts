import { layoutGraph } from "../graph/layout";
import { type Flow, type ImpactFlowNode, nodeHeight, nodeWidth } from "./flow";

/**
 * Positions the nodes with ELK's layered algorithm, edges pointing right, so upstream sits left of
 * the root and downstream right of it.
 */
export function layout({ nodes, edges }: Flow): Promise<ImpactFlowNode[]> {
  return layoutGraph(
    nodes,
    edges,
    { width: nodeWidth, height: nodeHeight },
    {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": "80",
    },
  );
}
