import type { AuditFilters, ChangeEntity, ChangeSource } from "../api/history";

/** The entity filter's options, in order, with their labels. [SPEC-admin-06] */
export const entityOptions: { value: ChangeEntity; label: string }[] = [
  { value: "node", label: "Node" },
  { value: "edge", label: "Edge" },
  { value: "type", label: "Type" },
  { value: "team", label: "Team" },
  { value: "environment", label: "Environment" },
  { value: "change_request", label: "Change request" },
];

/** The source filter's options, in order. */
export const sourceOptions: ChangeSource[] = ["ui", "api", "yaml", "discovery", "import"];

/** The audit page's filters as the URL holds them; "" is unset. Dates are `YYYY-MM-DD`. */
export type AuditValues = { actor: string; entity: string; source: string; from: string; to: string };

export const auditKeys = ["actor", "entity", "source", "from", "to"] as const;

/** A `YYYY-MM-DD` value as [year, month index, day], or undefined when it is not a real date. */
function dateParts(value: string): [number, number, number] | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [y, m, d] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const date = new Date(y, m, d);
  return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d ? [y, m, d] : undefined;
}

/** The filters in params. An unknown entity or source, or a malformed date, reads as unset. */
export function readAuditValues(params: URLSearchParams): AuditValues {
  const entity = params.get("entity") ?? "";
  const source = params.get("source") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return {
    actor: params.get("actor") ?? "",
    entity: entityOptions.some((o) => o.value === entity) ? entity : "",
    source: sourceOptions.some((s) => s === source) ? source : "",
    from: dateParts(from) ? from : "",
    to: dateParts(to) ? to : "",
  };
}

/** The URL parameters of values, without the unset ones. */
export function auditParams(values: AuditValues): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of auditKeys) {
    if (values[key] !== "") params.set(key, values[key]);
  }
  return params;
}

/** Whether From is a later day than To (both set). */
export function fromAfterTo(values: AuditValues): boolean {
  return values.from !== "" && values.to !== "" && values.from > values.to;
}

/** Local midnight of the day `days` after a `YYYY-MM-DD` date, as RFC 3339 UTC. */
function localMidnight(value: string, days: number): string {
  const [y, m, d] = dateParts(value) ?? [0, 0, 0];
  return new Date(y, m, d + days).toISOString();
}

/**
 * The API's filters for values: From is local midnight of its day, To local midnight of the next
 * day, so both days are included. Unset values are left out.
 */
export function auditFilters(values: AuditValues): AuditFilters {
  const filters: AuditFilters = {};
  if (values.actor !== "") filters.actor = values.actor;
  if (values.entity !== "") filters.entity = values.entity as ChangeEntity;
  if (values.source !== "") filters.source = values.source as ChangeSource;
  if (values.from !== "") filters.from = localMidnight(values.from, 0);
  if (values.to !== "") filters.to = localMidnight(values.to, 1);
  return filters;
}
