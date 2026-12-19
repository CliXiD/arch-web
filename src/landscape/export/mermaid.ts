import { edgeLabel, edgeStyles, hiddenLinksText } from "../flow";
import { drawnEdges, type ExportInput, nodeIndexes } from "./input";

/** Each run of whitespace, line breaks included, as one space. */
const oneLine = (text: string) => text.replace(/\s+/g, " ");

/** Text made safe inside a quoted Mermaid label: one line, and " # & < > | ` as #<code>; entities. */
export function escapeMermaid(text: string): string {
  return oneLine(text).replace(/["#&<>|`]/g, (c) => `#${c.charCodeAt(0)};`);
}

/** The arrow per edge type: dotted for a dashed or dotted type, thick for runs_on, plain otherwise. */
function arrow(type: string): string {
  if (type === "runs_on") return "==>";
  return edgeStyles[type]?.strokeDasharray ? "-.->" : "-->";
}

/**
 * The landscape as a Mermaid flowchart, left to right. Nodes get the ids n0, n1, … in graph order,
 * with the original id in a comment before each, since an id can be a Mermaid keyword or hold
 * characters Mermaid rejects; labels are names, with the hidden-link count. [SPEC-landscape-view-07]
 */
export function toMermaid({ graph, hiddenLinks, highlight }: ExportInput): string {
  const ids = nodeIndexes(graph);
  const lines = ["flowchart LR"];
  graph.nodes.forEach((n, i) => {
    const hidden = hiddenLinks?.get(n.id) ?? 0;
    const label = hidden > 0 ? `${n.name} (${hiddenLinksText(hidden)})` : n.name;
    lines.push(`  %% n${i}: ${oneLine(n.id)}`, `  n${i}["${escapeMermaid(label)}"]`);
  });
  for (const e of drawnEdges(graph, ids)) {
    const extra = edgeLabel(e);
    const label = extra === undefined ? e.type : `${e.type} ${extra}`;
    lines.push(`  n${ids.get(e.from)} ${arrow(e.type)} |"${escapeMermaid(label)}"| n${ids.get(e.to)}`);
  }
  const marked = highlight === null ? undefined : ids.get(highlight);
  if (marked !== undefined) {
    lines.push("  classDef highlight stroke-width:4px,stroke:#0f172a", `  class n${marked} highlight`);
  }
  return `${lines.join("\n")}\n`;
}
