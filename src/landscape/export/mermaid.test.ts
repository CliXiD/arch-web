import { describe, expect, it } from "vitest";

import { exportInput, namedGraph } from "../../test/export";
import { devGraph, layeredGraph } from "../../test/landscape";
import { escapeMermaid, toMermaid } from "./mermaid";

describe("toMermaid", () => {
  it("declares one quoted node per node with generated ids, after a comment with its id", () => {
    const lines = toMermaid(exportInput()).trimEnd().split("\n");

    expect(lines[0]).toBe("flowchart LR");
    expect(lines.filter((l) => /^\s+n\d+\["/.test(l))).toEqual([
      '  n0["Web shop"]',
      '  n1["Orders API"]',
      '  n2["EKS dev"]',
      '  n3["Orders DB"]',
    ]);
    expect(lines).toContain("  %% n0: web-shop");
    expect(lines.indexOf("  %% n2: eks-dev")).toBe(lines.indexOf('  n2["EKS dev"]') - 1);
  });

  it("labels edges with their type, calls with its protocol and port, and arrows by type", () => {
    const text = toMermaid(exportInput());

    expect(text).toContain('  n0 --> |"calls https:443"| n1\n');
    expect(text).toContain('  n1 ==> |"runs_on"| n2\n');
    expect(text).toContain('  n1 -.-> |"stores_data_in"| n3\n');
    expect(toMermaid(exportInput({ graph: layeredGraph }))).toContain('  n0 --> |"calls"| n4\n');
  });

  it("writes punctuation in names as entity codes on one line, and never a node id as a Mermaid id", () => {
    const text = toMermaid(exportInput({ graph: namedGraph("end", 'A "big" #1 <b> | `x`\nnext\t line') }));

    expect(text).toContain('  n0["A #34;big#34; #35;1 #60;b#62; #124; #96;x#96; next line"]\n');
    expect(text).toContain("  %% n0: end\n");
    expect(text.split("\n").filter((l) => !l.trimStart().startsWith("%%"))).not.toContainEqual(
      expect.stringMatching(/\bend\b/),
    );
  });

  it("collapses whitespace in comments, so an id can't start a new line", () => {
    expect(toMermaid(exportInput({ graph: namedGraph("a\nclick n0 call x()", "A") }))).toContain(
      "  %% n0: a click n0 call x()\n",
    );
  });

  it("marks the highlighted node with a class, and only then", () => {
    expect(toMermaid(exportInput({ highlight: "orders-api" }))).toMatch(
      /classDef highlight stroke-width:4px,stroke:#0f172a\n {2}class n1 highlight\n$/,
    );
    expect(toMermaid(exportInput())).not.toContain("highlight");
  });

  it("adds the hidden-link count to a node's label", () => {
    const text = toMermaid(exportInput({ hiddenLinks: new Map([["orders-api", 2], ["web-shop", 1]]) }));

    expect(text).toContain('n0["Web shop (1 hidden link)"]');
    expect(text).toContain('n1["Orders API (2 hidden links)"]');
  });

  it("leaves out tags and edges to nodes not in the graph", () => {
    const graph = { ...devGraph, edges: [...devGraph.edges, { uid: "x", type: "calls", from: "web-shop", to: "gone", attributes: {} }] };
    const text = toMermaid(exportInput({ graph }));

    expect(text).not.toContain("pci");
    expect(text).not.toContain("gone");
    expect(text.match(/^ {2}n\d+ \S+ \|/gm)).toHaveLength(3);
  });

  it("escapes every listed character as its decimal code", () => {
    expect(escapeMermaid('"#&<>|`')).toBe("#34;#35;#38;#60;#62;#124;#96;");
  });
});
