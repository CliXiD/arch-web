import { type FormEvent, useId, useState } from "react";

import {
  type ChangeRequestDecision,
  type ChangeRequestDetail,
  type CRStatus,
  type Decision,
  type RequiredApproval,
  useDecideChangeRequest,
} from "../api/changes";
import { ApiError, useMe } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { inputClass, secondaryButtonClass } from "./ChangeRequestForm";
import { approvalStatusLabel, approverName, canDecide, formatTime } from "./format";

export const onlyCabMessage = "No other team is impacted; only CAB approval is needed";
export const closedMessage = "The CAB has already decided, or this change request is no longer submitted";

type Field = "conditions" | "reason" | "team";

/** The teams still pending and the teams that rejected, by id. */
function openTeams(approvals: RequiredApproval[]) {
  const teams = approvals.filter((a) => a.as === "team");
  return {
    pending: teams.filter((a) => a.status === "pending").map(approverName),
    objected: teams.filter((a) => a.status === "reject").map(approverName),
  };
}

/** The 422 messages per field: `body.conditions`, `body.conditions[<i>]`, `body.reason`, `body.team`. */
function fieldErrors(error: unknown): Partial<Record<Field, string[]>> {
  if (!(error instanceof ApiError) || error.status !== 422) return {};
  const out: Partial<Record<Field, string[]>> = {};
  for (const e of error.errors) {
    const match = /^body\.(conditions|reason|team)(?:\[\d+\])?$/.exec(e.location ?? "");
    if (!match) continue;
    const field = match[1] as Field;
    out[field] = [...(out[field] ?? []), e.message ?? ""];
  }
  return out;
}

function FieldMessage({ id, messages }: { id: string; messages: string[] | undefined }) {
  if (!messages) return null;
  return (
    <p id={id} className="text-sm text-red-800">
      {messages.join("; ")}
    </p>
  );
}

const decisionLabel: Record<Decision, string> = {
  approve: "Approve",
  approve_with_conditions: "Approve with conditions",
  reject: "Reject",
};

/**
 * The inline form of one decision for approval. Missing conditions or reason are caught before
 * sending; the API's 422, 403 and 409 are shown in place. [SPEC-change-management-08]
 */
function DecisionForm({
  cr,
  approval,
  decision,
  onClose,
  onReload,
}: {
  cr: ChangeRequestDetail;
  approval: RequiredApproval;
  decision: Decision;
  onClose: () => void;
  onReload: () => void;
}) {
  const decide = useDecideChangeRequest(cr.id);
  const [conditions, setConditions] = useState("");
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState<Partial<Record<Field, string[]>>>({});
  const conditionsId = useId();
  const reasonId = useId();
  const teamId = useId();
  const name = approverName(approval);

  const open = openTeams(cr.required_approvals);
  const cabOverride = approval.as === "cab" && decision !== "reject" && (open.pending.length > 0 || open.objected.length > 0);
  const reasonRequired = decision === "reject" || cabOverride;
  const withConditions = decision === "approve_with_conditions";

  const errors = Object.keys(missing).length > 0 ? missing : fieldErrors(decide.error);
  const status = decide.error instanceof ApiError ? decide.error.status : undefined;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const lines = conditions
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const check: Partial<Record<Field, string[]>> = {};
    if (withConditions && lines.length === 0) check.conditions = ["Add at least one condition"];
    if (reasonRequired && reason.trim() === "") check.reason = ["Give a reason"];
    setMissing(check);
    if (Object.keys(check).length > 0) {
      decide.reset();
      return;
    }
    const body: ChangeRequestDecision = { as: approval.as, decision };
    if (approval.team !== undefined) body.team = approval.team;
    if (withConditions) body.conditions = lines;
    if (reason.trim() !== "") body.reason = reason;
    decide.mutate(body, { onSuccess: onClose });
  };

  const reload = () => {
    decide.reset();
    onClose();
    onReload();
  };

  return (
    <form
      onSubmit={onSubmit}
      aria-label={`${decisionLabel[decision]}: ${name}`}
      className="flex max-w-2xl flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3"
      noValidate
    >
      {Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          Fix the highlighted fields
        </p>
      )}
      {status === 403 && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          You can&apos;t decide for this approver
        </p>
      )}
      {status === 409 && (
        <div role="alert" className="flex items-center gap-3 rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">
          <p>{closedMessage}</p>
          <button type="button" className={buttonClass} onClick={reload}>
            Reload
          </button>
        </div>
      )}
      {decide.isError && status !== 403 && status !== 409 && Object.keys(errors).length === 0 && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          Couldn&apos;t record the decision
        </p>
      )}
      <FieldMessage id={teamId} messages={errors.team} />
      {cabOverride && (
        <p className="text-sm">
          {open.pending.length > 0 && <>Pending teams: {open.pending.join(", ")}. </>}
          {open.objected.length > 0 && <>Teams that objected: {open.objected.join(", ")}. </>}
          Approving now needs a reason.
        </p>
      )}
      {withConditions && (
        <div className="flex flex-col gap-1">
          <label htmlFor={conditionsId} className="text-sm font-medium">
            Conditions
          </label>
          <p id={`${conditionsId}-hint`} className="text-sm text-slate-600">
            One condition per line
          </p>
          <textarea
            id={conditionsId}
            rows={3}
            value={conditions}
            onChange={(e) => setConditions(e.target.value)}
            className={`${inputClass} w-full`}
            aria-invalid={errors.conditions ? true : undefined}
            aria-describedby={errors.conditions ? `${conditionsId}-hint ${conditionsId}-error` : `${conditionsId}-hint`}
          />
          <FieldMessage id={`${conditionsId}-error`} messages={errors.conditions} />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={reasonId} className="text-sm font-medium">
          {reasonRequired ? "Reason" : "Reason (optional)"}
        </label>
        <textarea
          id={reasonId}
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={`${inputClass} w-full`}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? `${reasonId}-error` : undefined}
        />
        <FieldMessage id={`${reasonId}-error`} messages={errors.reason} />
      </div>
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={decide.isPending}>
          Record decision
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** One approver: its decision, and the decision buttons or form when the user may decide. */
function ApproverRow({
  cr,
  approval,
  mayDecide,
  onReload,
}: {
  cr: ChangeRequestDetail;
  approval: RequiredApproval;
  mayDecide: boolean;
  onReload: () => void;
}) {
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const name = approverName(approval);
  const decided = approval.status !== "pending";

  return (
    <li aria-label={name} className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">{name}</span>
        <span>{approvalStatusLabel[approval.status]}</span>
        {decided && approval.decided_by_name && <span className="text-slate-600">by {approval.decided_by_name}</span>}
        {decided && approval.decided_at && <span className="text-slate-600">{formatTime(approval.decided_at)}</span>}
      </div>
      {approval.conditions.length > 0 && (
        <ul aria-label={`Conditions of ${name}`} className="list-disc pl-5 text-sm">
          {approval.conditions.map((c) => (
            <li key={c.id}>{c.text}</li>
          ))}
        </ul>
      )}
      {approval.reason && <p className="text-sm whitespace-pre-wrap">{approval.reason}</p>}
      {mayDecide &&
        (deciding ? (
          <DecisionForm cr={cr} approval={approval} decision={deciding} onClose={() => setDeciding(null)} onReload={onReload} />
        ) : (
          <div className="flex flex-wrap gap-3">
            {(Object.keys(decisionLabel) as Decision[]).map((d) => (
              <button key={d} type="button" className={secondaryButtonClass} onClick={() => setDeciding(d)}>
                {decisionLabel[d]}
              </button>
            ))}
          </div>
        ))}
    </li>
  );
}

/** The statuses whose CR lists its conditions: approved, and the outcomes after it. */
const conditionStatuses: CRStatus[] = ["approved", "implemented", "failed", "closed"];

/**
 * The approvals of a submitted CR: one row per approver, the CAB first, with the decision forms
 * the user may use; on an approved CR the teams the CAB overrode; and from approval on every
 * condition, with who acknowledged it once implemented. [SPEC-change-management-07] to -12
 */
export function ApprovalsPanel({ cr, onReload }: { cr: ChangeRequestDetail; onReload: () => void }) {
  const me = useMe();
  if (cr.required_approvals.length === 0) return null;
  const hasTeams = cr.required_approvals.some((a) => a.as === "team");
  const approved = cr.status === "approved";
  const showConditions = conditionStatuses.includes(cr.status) && cr.conditions.length > 0;
  const open = openTeams(cr.required_approvals);

  return (
    <section aria-labelledby="cr-approvals" className="flex flex-col gap-3">
      <h3 id="cr-approvals" className="text-lg font-semibold">
        Approvals
      </h3>
      {!hasTeams && <p className="text-sm text-slate-600">{onlyCabMessage}</p>}
      {approved && open.pending.length > 0 && (
        <p className="text-sm">Approved by the CAB while these teams were pending: {open.pending.join(", ")}</p>
      )}
      {approved && open.objected.length > 0 && (
        <p className="text-sm">Approved by the CAB while these teams objected: {open.objected.join(", ")}</p>
      )}
      <ul aria-label="Approvers" className="flex max-w-3xl flex-col gap-2">
        {cr.required_approvals.map((a) => (
          <ApproverRow
            key={a.as === "cab" ? "cab" : `team-${a.team}`}
            cr={cr}
            approval={a}
            mayDecide={canDecide(me.data, cr, a)}
            onReload={onReload}
          />
        ))}
      </ul>
      {showConditions && (
        <section aria-labelledby="cr-conditions" className="flex flex-col gap-1">
          <h4 id="cr-conditions" className="text-base font-semibold">
            Conditions
          </h4>
          <ul className="flex flex-col gap-1 text-sm">
            {cr.conditions.map((c) => (
              <li key={c.id}>
                {c.text}{" "}
                <span className="text-slate-600">
                  set by {c.set_by} {c.as === "cab" ? "(CAB)" : `(team ${c.team ?? ""})`}
                </span>
                {c.acknowledged_by_name && c.acknowledged_at && (
                  <span className="text-slate-600">
                    {" "}
                    · acknowledged by {c.acknowledged_by_name}, {formatTime(c.acknowledged_at)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
