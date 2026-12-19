import { defaultEdgeStyle, edgeLabel, edgeStyles, nodeHeight, nodeWidth } from "../flow";
import { iconShapes } from "../icons";
import { drawnEdges, type ExportInput, nodeIndexes, type Positions } from "./input";
import { escapeXml } from "./xml";

/** Space around the nodes, room for the badges and the highlight ring. */
const margin = 24;
/** SVG has no CSS ellipsis: text is cut at a character count that fits the card's text column. */
const nameChars = 20;
const detailChars = 22;

/** text cut to max characters, ending in "…" when cut. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

type Attributes = Record<string, string | number | undefined>;

/**
 * An element: tag is always a literal of this module; every attribute value and the text content are
 * XML-escaped, children are elements made here. An undefined attribute is left out.
 */
function el(tag: string, attrs: Attributes, content: { text: string } | string[] = []): string {
  const attributes = Object.entries(attrs)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${escapeXml(String(v))}"`)
    .join("");
  const inner = Array.isArray(content) ? content.join("") : escapeXml(content.text);
  return inner === "" ? `<${tag}${attributes}/>` : `<${tag}${attributes}>${inner}</${tag}>`;
}

/**
 * The landscape as a standalone SVG document, drawn like the canvas: a card per node with its kind's
 * icon, name, type and owner (always, whatever the node count), the +<n> hidden-link badge and a ring
 * on the highlighted node; an edge per edge from right to left side, stroked per type with an
 * arrowhead, and a calls edge's protocol:port at its middle. A system font only: no external
 * resources. [SPEC-landscape-view-07]
 */
export function toSvg({ graph, hiddenLinks, labels, highlight }: ExportInput, positions: Positions): string {
  const ids = nodeIndexes(graph);
  const at = (id: string) => positions.get(id) ?? { x: 0, y: 0 };
  const corners = graph.nodes.map((n) => at(n.id));
  // A loop, not Math.min(...): no argument per node, however large the graph.
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of corners) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const width = Math.ceil(maxX - minX + nodeWidth + 2 * margin);
  const height = Math.ceil(maxY - minY + nodeHeight + 2 * margin);
  // Every position shifted so the leftmost and topmost node sits at the margin.
  const place = (id: string) => {
    const p = at(id);
    return { x: p.x - minX + margin, y: p.y - minY + margin };
  };

  const edges = drawnEdges(graph, ids);
  // One arrowhead marker per stroke colour in use, the same size whatever the stroke width.
  const colours = [...new Set(edges.map((e) => (edgeStyles[e.type] ?? defaultEdgeStyle).stroke))];
  const marker = { viewBox: "0 0 10 10", refX: 10, refY: 5, markerUnits: "userSpaceOnUse" };
  const markers = colours.map((fill, i) =>
    el("marker", { id: `arrow-${i}`, ...marker, markerWidth: 12, markerHeight: 12, orient: "auto" }, [
      el("path", { d: "M0 0L10 5L0 10z", fill }),
    ]),
  );

  const paths: string[] = [];
  const edgeLabels: string[] = [];
  for (const e of edges) {
    const style = edgeStyles[e.type] ?? defaultEdgeStyle;
    const from = place(e.from);
    const to = place(e.to);
    const sx = from.x + nodeWidth;
    const sy = from.y + nodeHeight / 2;
    const tx = to.x;
    const ty = to.y + nodeHeight / 2;
    const bend = Math.max(Math.abs(tx - sx) / 2, 40);
    paths.push(
      el("path", {
        d: `M${sx} ${sy}C${sx + bend} ${sy} ${tx - bend} ${ty} ${tx} ${ty}`,
        fill: "none",
        stroke: style.stroke,
        "stroke-width": style.strokeWidth,
        "stroke-dasharray": style.strokeDasharray,
        "marker-end": `url(#arrow-${colours.indexOf(style.stroke)})`,
      }),
    );
    const label = edgeLabel(e);
    if (label !== undefined) {
      // The curve is symmetric, so its middle is the middle of its ends.
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;
      const w = Array.from(label).length * 6.5 + 8;
      edgeLabels.push(
        el("g", {}, [
          el("rect", { x: mx - w / 2, y: my - 9, width: w, height: 18, rx: 3, fill: "#ffffff" }),
          el("text", { x: mx, y: my + 4, "text-anchor": "middle", "font-size": 11, fill: "#0f172a" }, { text: label }),
        ]),
      );
    }
  }

  const ring = el("rect", {
    x: -4,
    y: -4,
    width: nodeWidth + 8,
    height: nodeHeight + 8,
    rx: 10,
    fill: "none",
    stroke: "#0f172a",
    "stroke-width": 2,
  });
  const card = el("rect", {
    width: nodeWidth,
    height: nodeHeight,
    rx: 6,
    fill: "#ffffff",
    stroke: "#94a3b8",
    "stroke-width": 2,
  });
  const detail = { x: 42, "font-size": 12, fill: "#475569" };
  const nodes = graph.nodes.map((n) => {
    const { x, y } = place(n.id);
    const hidden = hiddenLinks?.get(n.id) ?? 0;
    const parts = [
      ...(n.id === highlight ? [ring] : []),
      card,
      // The canvas's size-5 icon: the 24-unit icon at 20px, inside the card's padding.
      el(
        "g",
        {
          transform: "translate(14 10) scale(0.8333)",
          fill: "none",
          stroke: "#0f172a",
          "stroke-width": 2,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        },
        iconShapes[n.kind].map((s) => el(s.tag, s.attrs)),
      ),
      el("text", { x: 42, y: 24, "font-size": 14, "font-weight": 500, fill: "#0f172a" }, {
        text: truncate(n.name, nameChars),
      }),
      el("text", { ...detail, y: 42 }, { text: truncate(labels.type(n.type), detailChars) }),
      el("text", { ...detail, y: 58 }, { text: truncate(labels.team(n.owner), detailChars) }),
    ];
    if (hidden > 0) {
      // The canvas's badge: slate-700, overlapping the top-right corner.
      const text = `+${hidden}`;
      const w = text.length * 7 + 12;
      parts.push(
        el("g", { class: "badge" }, [
          el("rect", { x: nodeWidth + 10 - w, y: -10, width: w, height: 18, rx: 9, fill: "#334155", stroke: "#ffffff" }),
          el(
            "text",
            { x: nodeWidth + 10 - w / 2, y: 3, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "#ffffff" },
            { text },
          ),
        ]),
      );
    }
    return el("g", { transform: `translate(${x} ${y})` }, parts);
  });

  const svg = el(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      "font-family": "ui-sans-serif, system-ui, sans-serif",
    },
    [
      el("rect", { width, height, fill: "#fafaf9" }),
      el("defs", {}, markers),
      el("g", { id: "edges" }, paths),
      el("g", { id: "edge-labels" }, edgeLabels),
      el("g", { id: "nodes" }, nodes),
    ],
  );
  return `${svg}\n`;
}

