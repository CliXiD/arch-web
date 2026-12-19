import { describe, expect, it } from "vitest";

import { exportInput, namedGraph, rowPositions } from "../../test/export";
import { devGraph } from "../../test/landscape";
import { toDrawio } from "./drawio";

function parse(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
}

describe("toDrawio", () => {
  it("parses, with the two root cells, one vertex per node at its position and one edge per edge", () => {
    const positions = rowPositions(devGraph);
    const doc = parse(toDrawio(exportInput(), positions));

    expect(doc.documentElement.tagName).toBe("mxfile");
    expect(doc.querySelector("diagram")!.getAttribute("name")).toBe("Landscape dev");
    const cells = doc.querySelectorAll("mxCell");
    expect(cells).toHaveLength(devGraph.nodes.length + devGraph.edges.length + 2);
    expect(cells[0]!.getAttribute("id")).toBe("0");
    expect(cells[1]!.getAttribute("parent")).toBe("0");

    const vertices = [...doc.querySelectorAll('mxCell[vertex="1"]')];
    expect(vertices).toHaveLength(devGraph.nodes.length);
    vertices.forEach((v, i) => {
      const at = positions.get(devGraph.nodes[i]!.id)!;
      expect(v.getAttribute("id")).toBe(`n${i}`);
      expect(v.getAttribute("parent")).toBe("1");
      const geometry = v.querySelector("mxGeometry")!;
      expect(geometry.getAttribute("x")).toBe(String(at.x));
      expect(geometry.getAttribute("y")).toBe(String(at.y));
      expect(geometry.getAttribute("width")).toBe("208");
      expect(geometry.getAttribute("height")).toBe("80");
    });
    expect(vertices[1]!.getAttribute("value")).toBe("Orders API\nService\norders");

    const edges = [...doc.querySelectorAll('mxCell[edge="1"]')];
    expect(edges.map((e) => [e.getAttribute("source"), e.getAttribute("target"), e.getAttribute("value")])).toEqual([
      ["n0", "n1", "calls https:443"],
      ["n1", "n2", "runs_on"],
      ["n1", "n3", "stores_data_in"],
    ]);
    expect(edges[0]!.getAttribute("style")).toBe("endArrow=classic;strokeColor=#0369a1;strokeWidth=2;");
    expect(edges[2]!.getAttribute("style")).toBe("endArrow=classic;strokeColor=#b45309;strokeWidth=2;dashed=1;dashPattern=2 4;");
    expect(edges[0]!.querySelector("mxGeometry")!.getAttribute("relative")).toBe("1");
  });

  it("round-trips XML punctuation in names and the environment", () => {
    const graph = namedGraph("x", `<&">'`);
    const doc = parse(toDrawio(exportInput({ graph, env: `d<&"` }), rowPositions(graph)));

    expect(doc.querySelector('mxCell[vertex="1"]')!.getAttribute("value")!.split("\n")[0]).toBe(`<&">'`);
    expect(doc.querySelector("diagram")!.getAttribute("name")).toBe(`Landscape d<&"`);
  });

  it("widens the highlighted vertex's border, adds hidden links as a line, and holds no tags", () => {
    const xml = toDrawio(
      exportInput({ highlight: "eks-dev", hiddenLinks: new Map([["eks-dev", 3]]) }),
      rowPositions(devGraph),
    );
    const doc = parse(xml);
    const styles = [...doc.querySelectorAll('mxCell[vertex="1"]')].map((v) => v.getAttribute("style"));

    expect(styles.filter((s) => s!.includes("strokeWidth=4;"))).toHaveLength(1);
    expect(doc.getElementById("n2")!.getAttribute("style")).toBe("rounded=1;whiteSpace=wrap;html=0;strokeWidth=4;");
    expect(doc.getElementById("n2")!.getAttribute("value")).toBe("EKS dev\nKubernetes cluster\nPlatform team\n+3 hidden links");
    expect(xml).not.toContain("pci");
  });
});
