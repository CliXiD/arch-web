import { describe, expect, it } from "vitest";

import type { Change } from "../api/nodes";
import { actorLabel, changeLabel, fieldChanges } from "./historyDiff";

describe("fieldChanges", () => {
  it.each([
    { name: "no change", before: { name: "a" }, after: { name: "a" }, want: [] },
    {
      name: "a changed string",
      before: { name: "a" },
      after: { name: "b" },
      want: [{ field: "name", before: "a", after: "b" }],
    },
    {
      name: "bookkeeping fields are never listed",
      before: { version: 1, updated_at: "2026-01-01T00:00:00Z", created_at: "x" },
      after: { version: 2, updated_at: "2026-01-02T00:00:00Z", created_at: "y" },
      want: [],
    },
    {
      name: "tags compared as a whole, as JSON",
      before: { tags: ["a"] },
      after: { tags: ["a", "b"] },
      want: [{ field: "tags", before: '["a"]', after: '["a","b"]' }],
    },
    {
      name: "equal tags are not listed",
      before: { tags: ["a", "b"] },
      after: { tags: ["a", "b"] },
      want: [],
    },
    {
      name: "a field missing on one side shows None",
      before: { description: "x" },
      after: {},
      want: [{ field: "description", before: "x", after: "None" }],
    },
    {
      name: "attributes key by key, non-strings as JSON",
      before: { attributes: { port: 8080, runtime: "go", gone: "yes" } },
      after: { attributes: { port: 8443, runtime: "go", tls: true } },
      want: [
        { field: "attributes.gone", before: "yes", after: "None" },
        { field: "attributes.port", before: "8080", after: "8443" },
        { field: "attributes.tls", before: "None", after: "true" },
      ],
    },
    {
      name: "nested attribute values compared deeply",
      before: { attributes: { ports: [80, 443], meta: { a: 1 } } },
      after: { attributes: { ports: [80, 443], meta: { a: 2 } } },
      want: [{ field: "attributes.meta", before: '{"a":1}', after: '{"a":2}' }],
    },
    {
      name: "top-level fields sorted by name, then attributes",
      before: { owner: "a", attributes: { z: 1 }, description: "d", name: "n" },
      after: { owner: "b", attributes: { z: 2 }, description: "e", name: "n" },
      want: [
        { field: "description", before: "d", after: "e" },
        { field: "owner", before: "a", after: "b" },
        { field: "attributes.z", before: "1", after: "2" },
      ],
    },
    {
      name: "null before (create) lists every field",
      before: null,
      after: { name: "n", attributes: { a: "1" } },
      want: [
        { field: "name", before: "None", after: "n" },
        { field: "attributes.a", before: "None", after: "1" },
      ],
    },
  ])("$name", ({ before, after, want }) => {
    expect(fieldChanges(before, after)).toEqual(want);
  });
});

const base: Change = {
  id: 1,
  at: "2026-12-19T08:00:00Z",
  actor: "sub",
  actor_name: "editor",
  actor_kind: "user",
  source: "ui",
  action: "update",
  entity: "node",
  entity_key: "prod/orders-api",
  before: {},
  after: {},
};

const edge = { type: "calls", from: "web-shop", to: "orders-api" };

describe("changeLabel", () => {
  it.each([
    { change: { ...base, action: "create" as const }, want: "Created node" },
    { change: base, want: "Updated node" },
    { change: { ...base, action: "delete" as const }, want: "Deleted node" },
    {
      change: { ...base, entity: "edge" as const, action: "create" as const, before: null, after: edge },
      want: "Created edge calls web-shop → orders-api",
    },
    {
      change: { ...base, entity: "edge" as const, action: "delete" as const, before: edge, after: null },
      want: "Deleted edge calls web-shop → orders-api",
    },
    {
      change: { ...base, entity: "edge" as const, before: edge, after: { ...edge, type: "depends_on" } },
      want: "Updated edge depends_on web-shop → orders-api",
    },
  ])("$want", ({ change, want }) => {
    expect(changeLabel(change)).toBe(want);
  });
});

describe("actorLabel", () => {
  it.each([
    { kind: "user" as const, want: "editor" },
    { kind: "service" as const, want: "editor (service)" },
  ])("$kind", ({ kind, want }) => {
    expect(actorLabel({ ...base, actor_kind: kind })).toBe(want);
  });
});
