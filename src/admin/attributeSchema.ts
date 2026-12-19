import { withDraft } from "../nodes/ChipInput";

/** The data types of an attribute in the schema subset. [SPEC-model-03] */
export type DataType = "string" | "number" | "boolean" | "array";

/** The well-known attributes with a fixed shape. [SPEC-model-11] */
export type PresetName = "lifecycle" | "criticality";

/** The fixed values of each preset, in the order they are written. [SPEC-model-11] */
export const presetValues: Record<PresetName, string[]> = {
  lifecycle: ["planned", "active", "deprecated", "retired"],
  criticality: ["critical", "high", "medium", "low"],
};

export const isPresetName = (name: string): name is PresetName => name === "lifecycle" || name === "criticality";

/** One attribute in the schema editor. Number settings are kept as the inputs' text. */
export type AttributeRow = {
  /** A stable key for the row, unrelated to its name. */
  key: string;
  name: string;
  type: DataType;
  /** Enum values (string or number types), as text. */
  values: string[];
  /** The enum input's text, added to the values when the schema is built. */
  draft: string;
  minimum: string;
  maximum: string;
  required: boolean;
  /** Set for a lifecycle or criticality row, written in its fixed shape. */
  preset?: PresetName;
  /** True for a row read from the loaded schema. */
  existing: boolean;
};

/** What a loaded schema keeps besides its properties: its additionalProperties, when present. */
export type SchemaBase = { additionalProperties?: boolean };

/** A schema in the subset: what schemaFromRows writes. [SPEC-model-03] */
export type AttributeSchema = {
  type: "object";
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
};

let nextKey = 0;
const newKey = () => `attribute-${++nextKey}`;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const numberText = (v: unknown) => (typeof v === "number" ? String(v) : "");

/** A new, empty String row. */
export function emptyRow(): AttributeRow {
  return { key: newKey(), name: "", type: "string", values: [], draft: "", minimum: "", maximum: "", required: false, existing: false };
}

/** A new lifecycle or criticality row. */
export function presetRow(preset: PresetName): AttributeRow {
  return { ...emptyRow(), name: preset, preset };
}

/** The row with another data type, without the settings that type doesn't allow. */
export function withType(row: AttributeRow, type: DataType): AttributeRow {
  const enums = type === "string" || type === "number";
  return {
    ...row,
    type,
    values: enums ? row.values : [],
    draft: enums ? row.draft : "",
    minimum: type === "number" ? row.minimum : "",
    maximum: type === "number" ? row.maximum : "",
  };
}

/**
 * The editor rows of a type's attributes_schema, in property order, and its additionalProperties to
 * write back. lifecycle and criticality become preset rows; shapes outside the subset are left out.
 */
export function rowsFromSchema(schema: Record<string, unknown> | undefined): { rows: AttributeRow[]; base: SchemaBase } {
  const properties = isRecord(schema?.properties) ? schema.properties : {};
  const required = Array.isArray(schema?.required) ? schema.required : [];
  const rows: AttributeRow[] = [];
  for (const [name, p] of Object.entries(properties)) {
    if (!isRecord(p)) continue;
    const row = { ...emptyRow(), name, existing: true, required: required.includes(name) };
    if (isPresetName(name)) {
      rows.push({ ...row, preset: name, required: false });
      continue;
    }
    const values = Array.isArray(p.enum) ? p.enum.map(String) : [];
    if (p.type === "string") rows.push({ ...row, values });
    else if (p.type === "number") {
      rows.push({ ...row, type: "number", values, minimum: numberText(p.minimum), maximum: numberText(p.maximum) });
    } else if (p.type === "boolean") rows.push({ ...row, type: "boolean" });
    else if (p.type === "array") rows.push({ ...row, type: "array" });
  }
  const base: SchemaBase = typeof schema?.additionalProperties === "boolean" ? { additionalProperties: schema.additionalProperties } : {};
  return { rows, base };
}

/** The row's enum values with its draft added. */
const rowValues = (row: AttributeRow) => withDraft(row.values, row.draft);

/** The property a row writes: only the keys its type allows. [SPEC-model-03], [SPEC-model-11] */
function property(row: AttributeRow): Record<string, unknown> {
  if (row.preset) return { type: "string", enum: [...presetValues[row.preset]] };
  const values = rowValues(row);
  switch (row.type) {
    case "string":
      return values.length > 0 ? { type: "string", enum: values } : { type: "string" };
    case "number": {
      const p: Record<string, unknown> = { type: "number" };
      if (values.length > 0) p.enum = values.map(Number);
      if (row.minimum.trim() !== "") p.minimum = Number(row.minimum);
      if (row.maximum.trim() !== "") p.maximum = Number(row.maximum);
      return p;
    }
    case "boolean":
      return { type: "boolean" };
    case "array":
      return { type: "array", items: { type: "string" } };
  }
}

/**
 * The attributes_schema of the rows: `required` only when a row is required (in row order), and
 * `additionalProperties` only when the loaded schema had it. [SPEC-model-03]
 */
export function schemaFromRows(rows: AttributeRow[], base: SchemaBase = {}): AttributeSchema {
  const schema: AttributeSchema = { type: "object", properties: {} };
  for (const row of rows) schema.properties[row.name] = property(row);
  const required = rows.filter((r) => r.required && !r.preset).map((r) => r.name);
  if (required.length > 0) schema.required = required;
  if (base.additionalProperties !== undefined) schema.additionalProperties = base.additionalProperties;
  return schema;
}

/** The client checks' messages of one row, by field. */
export type RowErrors = { name?: string; values?: string; minimum?: string; maximum?: string };

const isNumber = (text: string) => text.trim() !== "" && Number.isFinite(Number(text));

/** The client checks of every row, by row key; rows without errors are left out. */
export function rowErrors(rows: AttributeRow[]): Record<string, RowErrors> {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);
  const out: Record<string, RowErrors> = {};
  for (const row of rows) {
    const e: RowErrors = {};
    if (row.name.trim() === "") e.name = "Enter a field name";
    else if ((counts.get(row.name) ?? 0) > 1) e.name = "Each field name must be unique";
    else if (!row.preset && isPresetName(row.name)) e.name = `Use the ${row.name} preset for this field`;
    if (!row.preset && row.type === "number") {
      if (!rowValues(row).every(isNumber)) e.values = "Enter a number";
      const min = row.minimum.trim();
      const max = row.maximum.trim();
      if (min !== "" && !isNumber(min)) e.minimum = "Enter a number";
      if (max !== "" && !isNumber(max)) e.maximum = "Enter a number";
      if (!e.minimum && !e.maximum && min !== "" && max !== "" && Number(min) > Number(max)) {
        e.minimum = "Minimum must not be above maximum";
      }
    }
    if (Object.keys(e).length > 0) out[row.key] = e;
  }
  return out;
}

/** Deep equality of JSON values; object key order doesn't matter, array order does. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
}
