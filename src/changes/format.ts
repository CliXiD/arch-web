import type { ApprovalStatus, ChangeRequest, CRStatus, RequiredApproval } from "../api/changes";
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

export const approvalStatusLabel: Record<ApprovalStatus, string> = {
  pending: "Pending",
  approve: "Approved",
  approve_with_conditions: "Approved with conditions",
  reject: "Rejected",
};

/** An approver's name: "CAB", or the team id. */
export function approverName(approval: RequiredApproval): string {
  return approval.as === "cab" ? "CAB" : (approval.team ?? "");
}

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
 * Whether the user may edit, submit, withdraw, cancel, mark implemented or failed cr: an admin, or
 * an editor who is the requester or in the current owner team of a target (owners).
 * [SPEC-change-management-03]
 */
export function canChange(me: Me | undefined, cr: ChangeRequest, owners: string[]): boolean {
  if (!me) return false;
  if (me.roles.includes("admin")) return true;
  return me.roles.includes("editor") && (me.subject === cr.requester || owners.some((o) => me.teams.includes(o)));
}

/**
 * Whether the user may close cr, as the API checks it: whoever may change it, or a user (not a
 * service account) with the cab role. [SPEC-change-management-03]
 */
export function canClose(me: Me | undefined, cr: ChangeRequest, owners: string[]): boolean {
  return canChange(me, cr, owners) || (!!me && me.actor_kind === "user" && me.roles.includes("cab"));
}

/**
 * Whether the user may decide for approval on cr, as the API checks it: a user (not a service
 * account) who is not the requester, on a submitted CR; for the CAB with the cab role, for a team
 * as an editor of it. A team may change its decision, so a decided team still qualifies.
 * [SPEC-change-management-08]
 */
export function canDecide(me: Me | undefined, cr: ChangeRequest, approval: RequiredApproval): boolean {
  if (!me || me.actor_kind !== "user" || me.subject === cr.requester || cr.status !== "submitted") return false;
  if (approval.as === "cab") return me.roles.includes("cab");
  return me.roles.includes("editor") && approval.team !== undefined && me.teams.includes(approval.team);
}
