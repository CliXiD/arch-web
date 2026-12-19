import { describe, expect, it } from "vitest";

import { exportInput, namedGraph, rowPositions } from "../../test/export";
import { devGraph } from "../../test/landscape";
import { nodeHeight, nodeWidth } from "../flow";
import { toSvg, truncate } from "./svg";

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
}

const ring = (doc: Document) => [...doc.querySelectorAll('#nodes rect[stroke="#0f172a"]')];

describe("toSvg", () => {
  it("draws a group per node with its name, type and owner, and a path per edge, inside its size", () => {
    const positions = rowPositions(devGraph);
    const doc = parse(toSvg(exportInput(), positions));
    const svg = doc.documentElement;

    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    const width = Number(svg.getAttribute("width"));
    const height = Number(svg.getAttribute("height"));
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${width} ${height}`);
    // The nodes span 3 × 300 + 208 by 120 + 80, plus a 24px margin each side.
    expect([width, height]).toEqual([900 + nodeWidth + 48, 120 + nodeHeight + 48]);

    const groups = doc.querySelectorAll("#nodes > g");
    expect(groups).toHaveLength(devGraph.nodes.length);
    expect([...groups[1]!.querySelectorAll("text")].map((t) => t.textContent)).toEqual(["Orders API", "Service", "orders"]);
    for (const g of groups) {
      const [x, y] = /translate\(([\d.]+) ([\d.]+)\)/.exec(g.getAttribute("transform")!)!.slice(1).map(Number);
      expect(x! + nodeWidth).toBeLessThanOrEqual(width);
      expect(y! + nodeHeight).toBeLessThanOrEqual(height);
    }
    expect(doc.querySelector('rect[fill="#fafaf9"]')).not.toBeNull();
  });

  it("styles each edge by its type, with an arrowhead of its colour, and labels calls edges", () => {
    const doc = parse(toSvg(exportInput(), rowPositions(devGraph)));
    const paths = [...doc.querySelectorAll("#edges > path")];

    expect(paths).toHaveLength(devGraph.edges.length);
    expect(paths.map((p) => [p.getAttribute("stroke"), p.getAttribute("stroke-width"), p.getAttribute("stroke-dasharray")])).toEqual([
      ["#0369a1", "2", null],
      ["#047857", "3", null],
      ["#b45309", "2", "2 4"],
    ]);
    for (const p of paths) {
      const id = /^url\(#(.+)\)$/.exec(p.getAttribute("marker-end")!)![1]!;
      expect(doc.getElementById(id)!.querySelector("path")!.getAttribute("fill")).toBe(p.getAttribute("stroke"));
    }
    expect([...doc.querySelectorAll("#edge-labels text")].map((t) => t.textContent)).toEqual(["https:443"]);
  });

  it("keeps a script name as text only", () => {
    const graph = namedGraph("x", "<script>alert(1)</script>");
    const doc = parse(toSvg(exportInput({ graph }), rowPositions(graph)));

    expect(doc.querySelector("script")).toBeNull();
    expect(doc.querySelector("#nodes text")!.textContent).toBe(truncate("<script>alert(1)</script>", 20));
  });

  it("shows the hidden-link badge and rings only the highlighted node", () => {
    const doc = parse(
      toSvg(exportInput({ highlight: "orders-db", hiddenLinks: new Map([["web-shop", 4]]) }), rowPositions(devGraph)),
    );
    const groups = [...doc.querySelectorAll("#nodes > g")];

    expect(groups[0]!.querySelector(".badge")!.textContent).toBe("+4");
    expect(doc.querySelectorAll(".badge")).toHaveLength(1);
    expect(ring(doc)).toHaveLength(1);
    expect(groups[3]!.contains(ring(doc)[0]!)).toBe(true);
    expect(ring(parse(toSvg(exportInput(), rowPositions(devGraph))))).toHaveLength(0);
  });

  it("labels every node beyond 500 nodes, and holds no tags", () => {
    const nodes = Array.from({ length: 501 }, (_, i) => ({
      id: `n${i}`,
      kind: "application" as const,
      type: "service",
      name: `Node ${i}`,
      owner: "shop",
      tags: ["pci"],
    }));
    const graph = { environment: "dev", nodes, edges: [] };
    const svg = toSvg(exportInput({ graph }), rowPositions(graph));
    const doc = parse(svg);

    expect(doc.querySelectorAll("#nodes > g")).toHaveLength(501);
    expect([...doc.querySelectorAll("#nodes text")].filter((t) => t.textContent === "Shop team")).toHaveLength(501);
    expect(svg).toContain(">Node 500<");
    expect(svg).not.toContain("pci");
    expect(toSvg(exportInput(), rowPositions(devGraph))).not.toContain("pci");
  });

  it("cuts long text with an ellipsis", () => {
    expect(truncate("Short", 20)).toBe("Short");
    expect(truncate("A name far longer than twenty", 20)).toBe("A name far longer t…");
    expect(Array.from(truncate("A name far longer than twenty", 20))).toHaveLength(20);
  });
});
