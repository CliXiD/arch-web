import type { Change } from "../api/nodes";
import { text } from "./text";

/** One changed field of an update: its name and both values as text, "None" when missing. */
export type FieldChange = { field: string; before: string; after: string };

type Entity = Record<string, unknown>;

/** Bookkeeping fields that change on every write and are never listed. */
const ignored = new Set(["version", "updated_at", "created_at"]);

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const shown = (value: unknown) => (value === undefined ? "None" : text(value));

/** The keys of both sides, sorted by name. */
function keysOf(before: Entity, after: Entity): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort(byName);
}

function attributesOf(entity: Entity): Entity {
  const attributes = entity.attributes;
  return attributes && typeof attributes === "object" ? (attributes as Entity) : {};
}

/**
 * The fields whose value differs between before and after: top-level fields compared as whole
 * values (tags included) sorted by name, then attributes key by key as `attributes.<key>`, sorted
 * by key. version, updated_at and created_at are never listed. [SPEC-editing-history-07]
 */
export function fieldChanges(before: Entity | null, after: Entity | null): FieldChange[] {
  const b = before ?? {};
  const a = after ?? {};
  const changes: FieldChange[] = [];
  for (const field of keysOf(b, a)) {
    if (field === "attributes" || ignored.has(field) || same(b[field], a[field])) continue;
    changes.push({ field, before: shown(b[field]), after: shown(a[field]) });
  }
  const ba = attributesOf(b);
  const aa = attributesOf(a);
  for (const key of keysOf(ba, aa)) {
    if (same(ba[key], aa[key])) continue;
    changes.push({ field: `attributes.${key}`, before: shown(ba[key]), after: shown(aa[key]) });
  }
  return changes;
}

/** An action as a past-tense verb: Created, Updated or Deleted. */
export const actionLabel: Record<Change["action"], string> = {
  create: "Created",
  update: "Updated",
  delete: "Deleted",
};

/**
 * What an entry changed: "Updated node", or for an edge "Created edge <type> <from> → <to>" read
 * from after, or from before when deleted.
 */
export function changeLabel(change: Change): string {
  const label = `${actionLabel[change.action]} ${change.entity}`;
  if (change.entity !== "edge") return label;
  const edge = change.after ?? change.before ?? {};
  return `${label} ${text(edge.type)} ${text(edge.from)} → ${text(edge.to)}`;
}

/** Who made an entry: the actor's name, with " (service)" for a service account. */
export function actorLabel(change: Change): string {
  return change.actor_kind === "service" ? `${change.actor_name} (service)` : change.actor_name;
}
