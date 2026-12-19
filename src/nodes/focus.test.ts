import { describe, expect, it } from "vitest";

import type { Edge, Neighbourhood, NeighbourhoodNode } from "../api/nodes";
import { type ColumnId, focusColumns } from "./focus";

const root = "x";

const node = (id: string, distance = 1, name = id): NeighbourhoodNode => ({
  id,
  kind: "application",
  type: "service",
  name,
  owner: "core",
  tags: [],
  distance,
  lifecycle: null,
  criticality: null,
});

const edge = (type: string, from: string, to: string): Edge => ({
  uid: `${type}:${from}>${to}`,
  type,
  from,
  to,
  environment: "prod",
  attributes: {},
  source: "yaml",
  created_at: "2026-01-05T09:00:00Z",
  updated_at: "2026-01-05T09:00:00Z",
  version: 1,
});

const neighbourhood = (nodes: NeighbourhoodNode[], edges: Edge[]): Neighbourhood => ({
  node: {
    id: root,
    name: "X",
    environment: "prod",
    kind: "application",
    type: "service",
    owner: "core",
    tags: [],
    description: "",
    attributes: {},
    source: "yaml",
    created_at: "2026-01-05T09:00:00Z",
    updated_at: "2026-01-05T09:00:00Z",
    version: 1,
  },
  nodes,
  edges,
  paths: [],
});

/** Each column's entries as "id" or "id [links]", with children as "id@distance". */
function summary(n: Neighbourhood): Record<ColumnId, string[]> {
  return Object.fromEntries(
    focusColumns(n).map((c) => [
      c.id,
      c.entries.map((e) => {
        const links = e.links.length > 0 ? ` [${e.links.join(", ")}]` : "";
        const children = e.children.length > 0 ? ` > ${e.children.map((k) => `${k.id}@${k.distance}`).join(" ")}` : "";
        return `${e.node.id}${links}${children}`;
      }),
    ]),
  ) as Record<ColumnId, string[]>;
}

const empty: Record<ColumnId, string[]> = {
  calls: [],
  runs_on: [],
  stores_data_in: [],
  called_by: [],
  owned_by: [],
  other: [],
};

describe("focusColumns", () => {
  it("keeps the column order and labels", () => {
    expect(focusColumns(neighbourhood([], [])).map((c) => c.label)).toEqual([
      "Calls / depends on",
      "Runs on",
      "Stores data in",
      "Called by / depended on by",
      "Owned by",
      "Other links",
    ]);
  });

  it.each<[string, Edge, Partial<Record<ColumnId, string[]>>]>([
    ["outgoing calls", edge("calls", root, "a"), { calls: ["a"] }],
    ["outgoing depends_on", edge("depends_on", root, "a"), { calls: ["a"] }],
    ["outgoing runs_on", edge("runs_on", root, "a"), { runs_on: ["a"] }],
    ["outgoing stores_data_in", edge("stores_data_in", root, "a"), { stores_data_in: ["a"] }],
    ["incoming calls", edge("calls", "a", root), { called_by: ["a"] }],
    ["incoming depends_on", edge("depends_on", "a", root), { called_by: ["a"] }],
    ["outgoing owned_by", edge("owned_by", root, "a"), { owned_by: ["a"] }],
    ["outgoing routes_via is omitted", edge("routes_via", root, "a"), {}],
    ["incoming runs_on", edge("runs_on", "a", root), { other: ["a [runs_on (incoming)]"] }],
    ["incoming stores_data_in", edge("stores_data_in", "a", root), { other: ["a [stores_data_in (incoming)]"] }],
    ["incoming owned_by", edge("owned_by", "a", root), { other: ["a [owned_by (incoming)]"] }],
    ["incoming routes_via", edge("routes_via", "a", root), { other: ["a [routes_via (incoming)]"] }],
    ["an admin-defined type outgoing", edge("audits", root, "a"), { other: ["a [audits (outgoing)]"] }],
    ["an admin-defined type incoming", edge("audits", "a", root), { other: ["a [audits (incoming)]"] }],
  ])("places a neighbour by its %s edge", (_, e, want) => {
    expect(summary(neighbourhood([node("a")], [e]))).toEqual({ ...empty, ...want });
  });

  it("puts a neighbour in each column one of the root's edges places it in", () => {
    const n = neighbourhood(
      [node("a")],
      [edge("calls", root, "a"), edge("calls", "a", root), edge("audits", root, "a"), edge("routes_via", "a", root)],
    );
    expect(summary(n)).toEqual({
      ...empty,
      calls: ["a"],
      called_by: ["a"],
      other: ["a [audits (outgoing), routes_via (incoming)]"],
    });
  });

  it("orders neighbours by name, then id", () => {
    const n = neighbourhood(
      [node("c", 1, "Beta"), node("a", 1, "Gamma"), node("b", 1, "Alpha"), node("d", 1, "Beta")],
      [edge("calls", root, "a"), edge("calls", root, "b"), edge("calls", root, "c"), edge("calls", root, "d")],
    );
    expect(summary(n).calls).toEqual(["b", "c", "d", "a"]);
  });

  it("nests deeper nodes under the neighbour that starts a shortest path, in that edge's column", () => {
    // x -calls-> a -runs_on-> a2 -depends_on-> a3; w -calls-> x, v -calls-> w
    const n = neighbourhood(
      [node("a"), node("w"), node("a2", 2), node("v", 2), node("a3", 3)],
      [
        edge("calls", root, "a"),
        edge("runs_on", "a", "a2"),
        edge("depends_on", "a2", "a3"),
        edge("calls", "w", root),
        edge("calls", "v", "w"),
      ],
    );
    expect(summary(n)).toEqual({ ...empty, calls: ["a > a2@2 a3@3"], called_by: ["w > v@2"] });
  });

  it("picks the first column, then the smallest neighbour id, when several paths qualify", () => {
    // d is 2 hops forward through b (runs_on) and c (calls), and through a (calls).
    const n = neighbourhood(
      [node("a"), node("b"), node("c"), node("d", 2)],
      [
        edge("runs_on", root, "b"),
        edge("calls", root, "c"),
        edge("calls", root, "a"),
        edge("calls", "a", "d"),
        edge("calls", "b", "d"),
        edge("calls", "c", "d"),
      ],
    );
    expect(summary(n)).toEqual({ ...empty, calls: ["a > d@2", "c"], runs_on: ["b"] });
  });

  it("only uses paths of the node's own distance and direction", () => {
    // y is 2 hops backward (y -calls-> w -calls-> x) and 3 forward (x -calls-> a -> b -> y).
    const n = neighbourhood(
      [node("a"), node("w"), node("b", 2), node("y", 2)],
      [
        edge("calls", root, "a"),
        edge("calls", "a", "b"),
        edge("calls", "b", "y"),
        edge("calls", "y", "w"),
        edge("calls", "w", root),
      ],
    );
    expect(summary(n)).toEqual({ ...empty, calls: ["a > b@2"], called_by: ["w > y@2"] });
  });

  it("places a node on a cycle reached both ways once", () => {
    // x -calls-> a -calls-> c -calls-> b -calls-> x: c is 2 hops both ways.
    const n = neighbourhood(
      [node("a"), node("b"), node("c", 2)],
      [edge("calls", root, "a"), edge("calls", "a", "c"), edge("calls", "c", "b"), edge("calls", "b", root)],
    );
    const columns = focusColumns(n);
    const placements = columns.flatMap((c) => c.entries.flatMap((e) => e.children.map((k) => `${c.id}/${e.node.id}/${k.id}`)));
    expect(placements).toEqual(["calls/a/c"]);
  });

  it("does not place deeper nodes behind an outgoing routes_via neighbour", () => {
    const n = neighbourhood(
      [node("vpc"), node("tgw", 2)],
      [edge("routes_via", root, "vpc"), edge("routes_via", "vpc", "tgw")],
    );
    expect(summary(n)).toEqual(empty);
  });
});
