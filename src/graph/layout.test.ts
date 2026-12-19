import { beforeEach, describe, expect, it, vi } from "vitest";

const { ElkMock, elkLayout } = vi.hoisted(() => {
  const elkLayout = vi.fn();
  // A constructor: the module calls it with `new`.
  const ElkMock = vi.fn(function () {
    return { layout: elkLayout };
  });
  return { ElkMock, elkLayout };
});

vi.mock("elkjs/lib/elk-api", () => ({ default: ElkMock }));

import { layoutGraph } from "./layout";

const nodes = [
  { id: "a", position: { x: 0, y: 0 } },
  { id: "b", position: { x: 10, y: 10 } },
];
const edges = [{ id: "ab", source: "a", target: "b" }];
const options = { "elk.algorithm": "layered", "elk.direction": "RIGHT" };

beforeEach(() => {
  elkLayout.mockImplementation(async () => ({
    id: "root",
    children: [
      { id: "a", x: 100, y: 200 },
      { id: "b", x: 300, y: 400 },
    ],
  }));
});

describe("layoutGraph", () => {
  it("creates one Elk with a worker URL and reuses it", async () => {
    await layoutGraph(nodes, edges, { width: 10, height: 5 }, options);
    await layoutGraph(nodes, edges, { width: 10, height: 5 }, options);

    expect(ElkMock).toHaveBeenCalledTimes(1);
    expect(ElkMock).toHaveBeenCalledWith({ workerUrl: expect.any(String) });
    expect(elkLayout).toHaveBeenCalledTimes(2);
  });

  it("passes the nodes, edges, size and layered options to ELK", async () => {
    await layoutGraph(nodes, edges, { width: 10, height: 5 }, options);

    const graph = elkLayout.mock.lastCall![0];
    expect(graph.layoutOptions).toMatchObject({ "elk.algorithm": "layered", "elk.direction": "RIGHT" });
    expect(graph.children).toEqual([
      { id: "a", width: 10, height: 5 },
      { id: "b", width: 10, height: 5 },
    ]);
    expect(graph.edges).toEqual([{ id: "ab", sources: ["a"], targets: ["b"] }]);
  });

  it("returns the nodes at the positions ELK gave", async () => {
    const laidOut = await layoutGraph(nodes, edges, { width: 10, height: 5 }, options);
    expect(laidOut).toEqual([
      { id: "a", position: { x: 100, y: 200 } },
      { id: "b", position: { x: 300, y: 400 } },
    ]);
  });
});
