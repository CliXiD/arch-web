import Elk, { type ELK, type ElkNode, type LayoutOptions } from "elkjs/lib/elk-api";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";

/** The one ELK instance of the app, shared by every canvas; it runs in a web worker ([ADR-0007]). */
let elk: ELK | undefined;

type Positioned = { id: string; position: { x: number; y: number } };
type Link = { id: string; source: string; target: string };

/**
 * Lays out the nodes with ELK, every node the given size, and returns them with ELK's positions.
 * A node ELK leaves out keeps its position.
 */
export async function layoutGraph<N extends Positioned>(
  nodes: N[],
  edges: Link[],
  size: { width: number; height: number },
  options: LayoutOptions,
): Promise<N[]> {
  elk ??= new Elk({ workerUrl: elkWorkerUrl });
  const graph: ElkNode = {
    id: "root",
    layoutOptions: options,
    children: nodes.map((n) => ({ id: n.id, width: size.width, height: size.height })),
    edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };
  const laidOut = await elk.layout(graph);
  const positions = new Map((laidOut.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
  return nodes.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position }));
}
