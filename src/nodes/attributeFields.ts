import type { NodeType } from "../api/graph";
import { criticalityLabel } from "../impact/criticality";

/** One attribute field of a type's schema, in the subset the form renders. [SPEC-model-03] */
export type AttributeField =
  | { name: string; required: boolean; kind: "string"; options?: string[] }
  | { name: string; required: boolean; kind: "number"; options?: number[]; minimum?: number; maximum?: number }
  | { name: string; required: boolean; kind: "boolean" }
  | { name: string; required: boolean; kind: "array" };

/** An attribute's value in the form: the input's text, a checkbox's state, or an array's chips. */
export type AttributeValue = string | boolean | string[];

const lifecycleLabel: Record<string, string> = {
  planned: "Planned",
  active: "Active",
  deprecated: "Deprecated",
  retired: "Retired",
};

/** The text of an enum option: lifecycle and criticality by label, others raw. [SPEC-model-11] */
export function optionLabel(name: string, value: string | number): string {
  const v = String(value);
  if (name === "lifecycle") return lifecycleLabel[v] ?? v;
  if (name === "criticality" && v !== "none") return criticalityLabel[v as keyof typeof criticalityLabel] ?? v;
  return v;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const numberOrUndefined = (v: unknown) => (typeof v === "number" ? v : undefined);

/**
 * The fields of a node or edge type's attributes_schema, sorted by property name; other shapes are
 * left out.
 */
export function attributeFields(type: Pick<NodeType, "attributes_schema"> | undefined): AttributeField[] {
  const schema = type?.attributes_schema ?? {};
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  const fields: AttributeField[] = [];
  for (const name of Object.keys(properties).sort()) {
    const p = properties[name];
    if (!isRecord(p)) continue;
    const base = { name, required: required.includes(name) };
    const values = Array.isArray(p.enum) ? p.enum : undefined;
    if (p.type === "string") {
      fields.push({ ...base, kind: "string", options: values?.filter((v): v is string => typeof v === "string") });
    } else if (p.type === "number") {
      fields.push({
        ...base,
        kind: "number",
        options: values?.filter((v): v is number => typeof v === "number"),
        minimum: numberOrUndefined(p.minimum),
        maximum: numberOrUndefined(p.maximum),
      });
    } else if (p.type === "boolean") {
      fields.push({ ...base, kind: "boolean" });
    } else if (p.type === "array" && isRecord(p.items) && p.items.type === "string") {
      fields.push({ ...base, kind: "array" });
    }
  }
  return fields;
}

/**
 * The body's attributes: only the fields' set values. Strings and enums when non-empty, numbers
 * parsed when the input isn't empty, arrays when non-empty, booleans always. A value of another
 * field's shape (kept from a previous type) counts as unset.
 */
export function attributesBody(fields: AttributeField[], values: Record<string, AttributeValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (f.kind === "boolean") out[f.name] = v === true;
    else if (f.kind === "array") {
      if (Array.isArray(v) && v.length > 0) out[f.name] = v;
    } else if (typeof v === "string" && v !== "") {
      out[f.name] = f.kind === "number" ? Number(v) : v;
    }
  }
  return out;
}

/** True when an attribute's value has its field's shape, so the field can show and send it. */
export function fits(field: AttributeField, value: unknown): boolean {
  switch (field.kind) {
    case "string":
      return typeof value === "string" && (!field.options || field.options.includes(value));
    case "number":
      return typeof value === "number" && (!field.options || field.options.includes(value));
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value) && value.every((v) => typeof v === "string");
  }
}

/** The form values of a node's or an edge's attributes that fit their fields; numbers as their text. */
export function attributeValues(fields: AttributeField[], attributes: Record<string, unknown>): Record<string, AttributeValue> {
  const out: Record<string, AttributeValue> = {};
  for (const f of fields) {
    const v = attributes[f.name];
    if (fits(f, v)) out[f.name] = typeof v === "number" ? String(v) : (v as AttributeValue);
  }
  return out;
}

/** A node's or an edge's attributes the form doesn't render: no field, or a value that doesn't fit it. */
export function unrenderedAttributes(fields: AttributeField[], attributes: Record<string, unknown>): Record<string, unknown> {
  const byName = new Map(fields.map((f) => [f.name, f]));
  return Object.fromEntries(
    Object.entries(attributes).filter(([name, v]) => {
      const f = byName.get(name);
      return !f || !fits(f, v);
    }),
  );
}
