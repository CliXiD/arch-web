import { defaultEdgeStyle, edgeLabel, edgeStyles, hiddenLinksText, nodeHeight, nodeWidth } from "../flow";
import { drawnEdges, type ExportInput, nodeIndexes, type Positions } from "./input";
import { escapeXml } from "./xml";

/**
 * The landscape as an uncompressed draw.io file: one vertex per node at its laid-out position, with
 * its name, type and owner (and hidden-link count) on separate lines, and one edge per edge, styled
 * as on the canvas. The highlighted node has a wider border. [SPEC-landscape-view-07]
 */
export function toDrawio({ graph, hiddenLinks, labels, env, highlight }: ExportInput, positions: Positions): string {
  const ids = nodeIndexes(graph);
  const cells = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
  graph.nodes.forEach((n, i) => {
    const hidden = hiddenLinks?.get(n.id) ?? 0;
    const lines = [n.name, labels.type(n.type), labels.team(n.owner)];
    if (hidden > 0) lines.push(`+${hiddenLinksText(hidden)}`);
    const value = lines.map(escapeXml).join("&#xa;");
    const style = `rounded=1;whiteSpace=wrap;html=0;${n.id === highlight ? "strokeWidth=4;" : ""}`;
    const { x, y } = positions.get(n.id) ?? { x: 0, y: 0 };
    cells.push(
      `<mxCell id="n${i}" value="${value}" style="${style}" vertex="1" parent="1">` +
        `<mxGeometry x="${x}" y="${y}" width="${nodeWidth}" height="${nodeHeight}" as="geometry"/></mxCell>`,
    );
  });
  drawnEdges(graph, ids).forEach((e, i) => {
    const { stroke, strokeWidth, strokeDasharray } = edgeStyles[e.type] ?? defaultEdgeStyle;
    const dashed = strokeDasharray ? `dashed=1;dashPattern=${strokeDasharray};` : "";
    const extra = edgeLabel(e);
    const value = escapeXml(extra === undefined ? e.type : `${e.type} ${extra}`);
    cells.push(
      `<mxCell id="e${i}" value="${value}" style="endArrow=classic;strokeColor=${stroke};strokeWidth=${strokeWidth};${dashed}" ` +
        `edge="1" parent="1" source="n${ids.get(e.from)}" target="n${ids.get(e.to)}">` +
        '<mxGeometry relative="1" as="geometry"/></mxCell>',
    );
  });
  return (
    `<mxfile><diagram id="landscape" name="Landscape ${escapeXml(env)}"><mxGraphModel><root>\n` +
    `${cells.join("\n")}\n</root></mxGraphModel></diagram></mxfile>\n`
  );
}
