import type { ChangeRequest, CRStatus } from "../api/changes";
import type { Me } from "../api/me";

export const statusLabel: Record<CRStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
  implemented: "Implemented",
  failed: "Failed",
  closed: "Closed",
  cancelled: "Cancelled",
};

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** An RFC 3339 time in the browser's locale and time zone. */
export function formatTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An RFC 3339 time as a `datetime-local` value (local time, minutes). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A `datetime-local` value as RFC 3339 UTC; "" stays "" for the API to reject. */
export function fromLocalInput(value: string): string {
  return value === "" ? "" : new Date(value).toISOString();
}

/** Editors and admins may create change requests. [SPEC-change-management-03] */
export function canCreate(me: Me | undefined): boolean {
  return !!me && (me.roles.includes("admin") || me.roles.includes("editor"));
}

/**
 * Whether the user may edit, submit, withdraw or cancel cr: an admin, or an editor who is the
 * requester or in the current owner team of a target (owners). [SPEC-change-management-03]
 */
export function canChange(me: Me | undefined, cr: ChangeRequest, owners: string[]): boolean {
  if (!me) return false;
  if (me.roles.includes("admin")) return true;
  return me.roles.includes("editor") && (me.subject === cr.requester || owners.some((o) => me.teams.includes(o)));
}
