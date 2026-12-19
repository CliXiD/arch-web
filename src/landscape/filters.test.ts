import { describe, expect, it } from "vitest";

import type { GraphNode } from "../api/graph";
import { devGraph } from "../test/landscape";
import { type Filters, filterGraph, filterOptions, readFilters, searchNodes } from "./filters";
import { toLabels } from "./labels";

const none: Filters = { kind: [], type: [], owner: [], tag: [] };
const ids = (nodes: { id: string }[]) => nodes.map((n) => n.id);

describe("readFilters", () => {
  it("reads every value of each repeated parameter, and nothing for a missing one", () => {
    expect(readFilters(new URLSearchParams("env=dev&kind=application&kind=network&tag=pci&q=api"))).toEqual({
      kind: ["application", "network"],
      type: [],
      owner: [],
      tag: ["pci"],
    });
  });
});

describe("filterGraph", () => {
  it("returns the graph itself with no filter set", () => {
    expect(filterGraph(devGraph, none)).toBe(devGraph);
  });

  it.each<{ name: string; filters: Partial<Filters>; nodes: string[]; edges: string[] }>([
    {
      name: "one kind",
      filters: { kind: ["infrastructure"] },
      nodes: ["eks-dev", "orders-db"],
      edges: [],
    },
    {
      name: "OR within a filter",
      filters: { owner: ["shop", "platform"] },
      nodes: ["web-shop", "eks-dev"],
      edges: [],
    },
    {
      name: "AND across filters",
      filters: { kind: ["application"], owner: ["orders"] },
      nodes: ["orders-api"],
      edges: [],
    },
    {
      name: "a type, keeping the edge between kept nodes",
      filters: { type: ["service"] },
      nodes: ["web-shop", "orders-api"],
      edges: ["uid-calls"],
    },
    {
      name: "an edge dropped when one end is hidden",
      filters: { owner: ["orders"] },
      nodes: ["orders-api", "orders-db"],
      edges: ["uid-stores"],
    },
    {
      name: "a tag only some nodes carry",
      filters: { tag: ["pci"] },
      nodes: ["orders-db"],
      edges: [],
    },
    {
      name: "any of a node's tags",
      filters: { tag: ["shared", "nope"] },
      nodes: ["eks-dev", "orders-db"],
      edges: [],
    },
    {
      name: "a value no node has",
      filters: { kind: ["nothing"] },
      nodes: [],
      edges: [],
    },
  ])("keeps the matching nodes and their edges: $name", ({ filters, nodes, edges }) => {
    const graph = filterGraph(devGraph, { ...none, ...filters });
    expect(ids(graph.nodes)).toEqual(nodes);
    expect(graph.edges.map((e) => e.uid)).toEqual(edges);
    expect(graph.environment).toBe("dev");
  });
});

describe("filterOptions", () => {
  const labels = toLabels(
    [{ id: "service", kind: "application", name: "Service", attributes_schema: {}, builtin: true }],
    [
      { id: "shop", name: "Shop team", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
      { id: "platform", name: "platform crew", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
    ],
  );

  it.each<{ key: keyof Filters; options: { value: string; label: string }[] }>([
    {
      key: "kind",
      options: [
        { value: "application", label: "application" },
        { value: "infrastructure", label: "infrastructure" },
      ],
    },
    {
      key: "type",
      options: [
        { value: "database", label: "database" },
        { value: "k8s-cluster", label: "k8s-cluster" },
        { value: "service", label: "Service" },
      ],
    },
    {
      key: "owner",
      options: [
        { value: "orders", label: "orders" },
        { value: "platform", label: "platform crew" },
        { value: "shop", label: "Shop team" },
      ],
    },
    {
      key: "tag",
      options: [
        { value: "pci", label: "pci" },
        { value: "shared", label: "shared" },
      ],
    },
  ])("lists the distinct $key values with labels, sorted case-insensitively", ({ key, options }) => {
    expect(filterOptions(devGraph, labels)[key]).toEqual(options);
  });

  it("lists no tags when no node has one", () => {
    const untagged = { ...devGraph, nodes: devGraph.nodes.map((n) => ({ ...n, tags: [] })) };
    expect(filterOptions(untagged, labels).tag).toEqual([]);
  });
});

describe("searchNodes", () => {
  const many: GraphNode[] = Array.from({ length: 15 }, (_, i) => ({
    id: `match-${i}`,
    kind: "application",
    type: "service",
    name: `Node ${i}`,
    owner: "shop",
    tags: [],
  }));

  it.each<{ name: string; nodes: GraphNode[]; q: string; found: string[] }>([
    { name: "by name", nodes: devGraph.nodes, q: "orders", found: ["orders-api", "orders-db"] },
    { name: "by id, case-insensitively", nodes: devGraph.nodes, q: "WEB-SHOP", found: ["web-shop"] },
    { name: "by name, case-insensitively", nodes: devGraph.nodes, q: "eks DEV", found: ["eks-dev"] },
    { name: "trimming the query", nodes: devGraph.nodes, q: "  api ", found: ["orders-api"] },
    { name: "nothing for no match", nodes: devGraph.nodes, q: "<b>zzz</b>", found: [] },
    { name: "nothing for a blank query", nodes: devGraph.nodes, q: "   ", found: [] },
    { name: "nothing for an empty query", nodes: devGraph.nodes, q: "", found: [] },
    { name: "at most 10, in order", nodes: many, q: "match", found: ids(many.slice(0, 10)) },
  ])("finds nodes $name", ({ nodes, q, found }) => {
    expect(ids(searchNodes(nodes, q))).toEqual(found);
  });
});
