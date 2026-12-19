import { describe, expect, it } from "vitest";

import { callsSchema } from "../test/admin";
import {
  type AttributeRow,
  deepEqual,
  emptyRow,
  presetRow,
  rowErrors,
  rowsFromSchema,
  schemaFromRows,
  withType,
} from "./attributeSchema";

const lifecycle = { type: "string", enum: ["planned", "active", "deprecated", "retired"] };
const criticality = { type: "string", enum: ["critical", "high", "medium", "low"] };

const row = (fields: Partial<AttributeRow>): AttributeRow => ({ ...emptyRow(), ...fields });

describe("rowsFromSchema and schemaFromRows", () => {
  it.each([
    ["no attributes", { type: "object", properties: {} }],
    ["the calls edge type (string enum, number range)", callsSchema],
    ["every data type", {
      type: "object",
      properties: {
        name: { type: "string" },
        size: { type: "number" },
        managed: { type: "boolean" },
        hosts: { type: "array", items: { type: "string" } },
      },
    }],
    ["the presets", { type: "object", properties: { lifecycle, criticality } }],
    ["a number enum and additionalProperties false", {
      type: "object",
      properties: { replicas: { type: "number", enum: [1, 3, 5] } },
      additionalProperties: false,
    }],
    ["additionalProperties true", { type: "object", properties: { a: { type: "string" } }, additionalProperties: true }],
    ["required fields", {
      type: "object",
      properties: { engine: { type: "string", enum: ["postgres"] }, lifecycle, port: { type: "number", minimum: 0 } },
      required: ["engine", "port"],
    }],
  ])("round-trips %s without loss", (_, schema) => {
    const { rows, base } = rowsFromSchema(schema);
    expect(schemaFromRows(rows, base)).toEqual(schema);
  });

  it("reads rows in property order, with presets and required", () => {
    const { rows } = rowsFromSchema({
      type: "object",
      properties: { port: { type: "number", minimum: 1, maximum: 65535 }, lifecycle, tag: { type: "string" } },
      required: ["tag"],
    });
    expect(rows.map((r) => [r.name, r.type, r.minimum, r.maximum, r.required, r.preset, r.existing])).toEqual([
      ["port", "number", "1", "65535", false, undefined, true],
      ["lifecycle", "string", "", "", false, "lifecycle", true],
      ["tag", "string", "", "", true, undefined, true],
    ]);
  });

  it("omits required when no row is required, and additionalProperties when the schema had none", () => {
    expect(schemaFromRows([row({ name: "a" })])).toEqual({ type: "object", properties: { a: { type: "string" } } });
  });

  it("writes the presets in their fixed shape, never required", () => {
    expect(schemaFromRows([presetRow("lifecycle"), { ...presetRow("criticality"), required: true }])).toEqual({
      type: "object",
      properties: { lifecycle, criticality },
    });
  });

  it("writes the message broker example", () => {
    const rows = [
      row({ name: "protocol", values: ["amqp"], draft: "kafka", required: true }),
      row({ name: "port", type: "number", minimum: "1", maximum: "65535" }),
      row({ name: "managed", type: "boolean" }),
      row({ name: "hosts", type: "array" }),
    ];
    expect(schemaFromRows(rows)).toEqual({
      type: "object",
      properties: {
        protocol: { type: "string", enum: ["amqp", "kafka"] },
        port: { type: "number", minimum: 1, maximum: 65535 },
        managed: { type: "boolean" },
        hosts: { type: "array", items: { type: "string" } },
      },
      required: ["protocol"],
    });
  });
});

describe("withType", () => {
  const number = row({ name: "port", type: "number", values: ["80"], minimum: "1", maximum: "9" });

  it.each([
    ["string", { type: "string", enum: ["80"] }],
    ["boolean", { type: "boolean" }],
    ["array", { type: "array", items: { type: "string" } }],
  ] as const)("drops the keys %s doesn't allow", (type, property) => {
    expect(schemaFromRows([withType(number, type)]).properties.port).toEqual(property);
  });

  it("keeps a number's settings when it stays a number", () => {
    expect(schemaFromRows([withType(number, "number")]).properties.port).toEqual({
      type: "number",
      enum: [80],
      minimum: 1,
      maximum: 9,
    });
  });
});

describe("rowErrors", () => {
  it.each([
    ["an empty name", [row({ name: " " })], { name: "Enter a field name" }],
    ["a name used twice", [row({ name: "a" }), row({ name: "a" })], { name: "Each field name must be unique" }],
    ["a custom lifecycle", [row({ name: "lifecycle" })], { name: "Use the lifecycle preset for this field" }],
    ["a custom criticality", [row({ name: "criticality" })], { name: "Use the criticality preset for this field" }],
    ["a number enum value that isn't a number", [row({ name: "n", type: "number", values: ["x"] })], { values: "Enter a number" }],
    ["a minimum that isn't a number", [row({ name: "n", type: "number", minimum: "a" })], { minimum: "Enter a number" }],
    ["a maximum that isn't a number", [row({ name: "n", type: "number", maximum: "b" })], { maximum: "Enter a number" }],
    ["a minimum above the maximum", [row({ name: "n", type: "number", minimum: "5", maximum: "1" })], {
      minimum: "Minimum must not be above maximum",
    }],
  ])("reports %s", (_, rows, expected) => {
    expect(rowErrors(rows)[rows[0]!.key]).toEqual(expected);
  });

  it("accepts valid rows and presets", () => {
    expect(
      rowErrors([row({ name: "n", type: "number", values: ["1"], minimum: "1", maximum: "1" }), presetRow("lifecycle")]),
    ).toEqual({});
  });
});

describe("deepEqual", () => {
  it.each([
    [{ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }, true],
    [{ a: [1, 2] }, { a: [2, 1] }, false],
    [{ a: 1 }, { a: 1, b: undefined }, false],
    [{ a: { b: "x" } }, { a: { b: "y" } }, false],
  ])("compares %j and %j", (a, b, expected) => {
    expect(deepEqual(a, b)).toBe(expected);
  });
});
