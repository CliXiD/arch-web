import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Link, useParams } from "react-router";

import {
  type ChangeRequestDetail,
  type ChangeRequestState,
  type CRSnapshot,
  type CRTimelineEntry,
  type CRTransition,
  useChangeRequest,
  useTargetNodes,
  useTransitionChangeRequest,
  useUpdateChangeRequest,
} from "../api/changes";
import { ApiError, useMe } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { CriticalityBadge, criticalityLabel } from "../impact/criticality";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { ChangeRequestForm, inputClass, secondaryButtonClass } from "./ChangeRequestForm";
import { canChange, canClose, formatTime, statusLabel } from "./format";
import { SnapshotList } from "./SnapshotList";

export const driftMessage =
  "The model has changed since this CR was submitted. Withdraw and resubmit to refresh the impact.";

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-slate-600">{term}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function TextSection({ id, heading, text }: { id: string; heading: string; text: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h3 id={id} className="text-base font-semibold">
        {heading}
      </h3>
      <p className="text-sm whitespace-pre-wrap">{text}</p>
    </section>
  );
}

/** The snapshot's summary: one count per criticality of the upstream nodes, and the highest. */
function Summary({ snapshot }: { snapshot: CRSnapshot }) {
  const counts = snapshot.criticality_counts;
  const rows: [string, number][] = [
    [criticalityLabel.critical, counts.critical],
    [criticalityLabel.high, counts.high],
    [criticalityLabel.medium, counts.medium],
    [criticalityLabel.low, counts.low],
    [criticalityLabel.none, counts.not_set],
  ];
  return (
    <section aria-labelledby="cr-summary" className="flex flex-col gap-2">
      <h4 id="cr-summary" className="text-base font-semibold">
        Upstream nodes by criticality
      </h4>
      <dl className="flex flex-wrap gap-4">
        {rows.map(([label, count]) => (
          <div key={label} className="flex flex-col items-center rounded-md border border-slate-200 bg-white px-3 py-1">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="text-lg font-semibold">{count}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-center gap-2 text-sm">
        Highest criticality impacted <CriticalityBadge criticality={snapshot.highest_criticality} />
      </p>
    </section>
  );
}

/** The messages of a failed transition, by status. */
function TransitionError({ error, onReload }: { error: unknown; onReload: () => void }) {
  if (!(error instanceof ApiError)) return null;
  const reload = (
    <button type="button" className={buttonClass} onClick={onReload}>
      Reload
    </button>
  );
  let body: ReactNode;
  if (error.status === 412) {
    body = (
      <>
        <p>Someone else changed this change request.</p>
        {reload}
      </>
    );
  } else if (error.status === 409) {
    body = (
      <>
        <p>This action isn&apos;t possible in the change request&apos;s current status</p>
        {reload}
      </>
    );
  } else if (error.status === 422) {
    body = <p>Couldn&apos;t change the status: {error.errors.map((e) => e.message).join("; ")}</p>;
  } else {
    body = <p>Couldn&apos;t change the status</p>;
  }
  return (
    <div role="alert" className="flex items-center gap-3 rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">
      {body}
    </div>
  );
}

/** The 422 messages of a failed transition at location. */
function fieldMessages(error: unknown, location: string): string[] | undefined {
  if (!(error instanceof ApiError) || error.status !== 422) return undefined;
  const messages = error.errors.filter((e) => e.location === location).map((e) => e.message ?? "");
  return messages.length > 0 ? messages : undefined;
}

const fixFieldsAlert = (
  <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
    Fix the highlighted fields
  </p>
);

const formClass = "flex max-w-2xl flex-col gap-3 rounded-md border border-slate-200 bg-slate-50 p-3";

/**
 * Marks an approved CR implemented: every condition must be confirmed met before anything is sent.
 * [SPEC-change-management-12]
 */
function ImplementForm({
  cr,
  pending,
  onSubmit,
  onBack,
}: {
  cr: ChangeRequestDetail;
  pending: boolean;
  onSubmit: (acknowledged: string[]) => void;
  onBack: () => void;
}) {
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [missing, setMissing] = useState(false);
  const errorId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const all = cr.conditions.every((c) => confirmed.includes(c.id));
    setMissing(!all);
    if (all) onSubmit(cr.conditions.map((c) => c.id));
  };

  return (
    <form onSubmit={submit} aria-label="Mark as implemented" className={formClass} noValidate>
      {missing && fixFieldsAlert}
      {cr.conditions.length === 0 ? (
        <p className="text-sm">Mark this change request as implemented?</p>
      ) : (
        <fieldset
          className="flex flex-col gap-2"
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? errorId : undefined}
        >
          <legend className="text-sm font-medium">Conditions</legend>
          {cr.conditions.map((c) => (
            <label key={c.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={confirmed.includes(c.id)}
                onChange={(e) =>
                  setConfirmed((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id)))
                }
              />
              <span>I confirm this condition was met: {c.text}</span>
            </label>
          ))}
          {missing && (
            <p id={errorId} className="text-sm text-red-800">
              Confirm every condition
            </p>
          )}
        </fieldset>
      )}
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={pending}>
          Mark as implemented
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onBack}>
          Back
        </button>
      </div>
    </form>
  );
}

/** Marks an approved CR failed with a note on what happened. [SPEC-change-management-02] */
function FailForm({
  pending,
  error,
  onSubmit,
  onBack,
}: {
  pending: boolean;
  error: unknown;
  onSubmit: (note: string) => void;
  onBack: () => void;
}) {
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  const noteId = useId();
  const messages = missing ? ["Describe what happened"] : fieldMessages(error, "body.note");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const blank = note.trim() === "";
    setMissing(blank);
    if (!blank) onSubmit(note);
  };

  return (
    <form onSubmit={submit} aria-label="Mark as failed" className={formClass} noValidate>
      {messages && fixFieldsAlert}
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="text-sm font-medium">
          What happened? Was it rolled back?
        </label>
        <textarea
          id={noteId}
          rows={3}
          required
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={`${inputClass} w-full`}
          aria-invalid={messages ? true : undefined}
          aria-describedby={messages ? `${noteId}-error` : undefined}
        />
        {messages && (
          <p id={`${noteId}-error`} className="text-sm text-red-800">
            {messages.join("; ")}
          </p>
        )}
      </div>
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={pending}>
          Mark as failed
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onBack}>
          Back
        </button>
      </div>
    </form>
  );
}

/** Every status change of the CR, oldest first. [SPEC-change-management-10] */
function Timeline({ entries }: { entries: CRTimelineEntry[] }) {
  return (
    <section aria-labelledby="cr-timeline" className="flex flex-col gap-1">
      <h3 id="cr-timeline" className="text-base font-semibold">
        Timeline
      </h3>
      <ol aria-label="Timeline" className="flex flex-col gap-1 text-sm">
        {entries.map((e, i) => (
          <li key={i}>
            <span className="font-medium">{statusLabel[e.status]}</span>{" "}
            <span className="text-slate-600">
              by {e.by_name}, {formatTime(e.at)}
            </span>
            {e.note && <p className="whitespace-pre-wrap">{e.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The inline step of an action: a confirmation or a form. */
type Step = "cancel" | "implement" | "fail" | "close" | null;

function ChangeRequestView({ state, onReload }: { state: ChangeRequestState; onReload: () => void }) {
  const { cr, etag } = state;
  const me = useMe();
  const targets = useTargetNodes(cr.environment, cr.targets);
  const transition = useTransitionChangeRequest(cr.id);
  const update = useUpdateChangeRequest(cr.id);
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState<Step>(null);

  const owners = targets.flatMap((t) => (t.data ? [t.data.owner] : []));
  const may = canChange(me.data, cr, owners);
  const mayClose = canClose(me.data, cr, owners);
  const move = (to: CRTransition) => {
    setStep(null);
    transition.mutate({ etag, to });
  };
  const open = (next: Step) => {
    transition.reset();
    setStep(next);
  };
  const reload = () => {
    transition.reset();
    update.reset();
    onReload();
  };

  if (editing) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="text-xl font-semibold">
          Edit {cr.display_id}: {cr.title}
        </h2>
        <ChangeRequestForm
          key={etag}
          initial={cr}
          submitLabel="Save changes"
          pending={update.isPending}
          error={update.error}
          onSave={(body) => update.mutate({ etag, body }, { onSuccess: () => setEditing(false) })}
          onCancel={() => {
            update.reset();
            setEditing(false);
          }}
          onReload={reload}
        />
      </div>
    );
  }

  const isDraft = cr.status === "draft";
  const isApproved = cr.status === "approved";
  const canWithdraw = cr.status === "submitted" || cr.status === "rejected";
  const canCancel = isDraft || cr.status === "submitted" || isApproved;
  const closable = mayClose && (cr.status === "implemented" || cr.status === "failed");
  const noteHandled = step === "fail" && fieldMessages(transition.error, "body.note") !== undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">
          {cr.display_id}: {cr.title}
        </h2>
        <Link to="/changes" className="text-sm text-slate-600 underline">
          All change requests
        </Link>
      </div>

      <dl className="grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3">
        <Detail term="Status">{statusLabel[cr.status]}</Detail>
        <Detail term="Environment">{cr.environment}</Detail>
        <Detail term="Requester">{cr.requester_name}</Detail>
        <Detail term="Planned start">{formatTime(cr.planned_start)}</Detail>
        <Detail term="Planned end">{formatTime(cr.planned_end)}</Detail>
        <Detail term="External reference">{cr.external_ref ?? "None"}</Detail>
      </dl>

      {(may || closable) && (
        <div className="flex flex-col gap-3">
          {step === "cancel" ? (
            <div role="group" aria-label="Confirm cancel" className="flex flex-wrap items-center gap-3 text-sm">
              <p>Cancel this change request? This can&apos;t be undone.</p>
              <button type="button" className={buttonClass} onClick={() => move("cancelled")} disabled={transition.isPending}>
                Cancel change request
              </button>
              <button type="button" className={secondaryButtonClass} onClick={() => setStep(null)}>
                Keep it
              </button>
            </div>
          ) : step === "close" ? (
            <div role="group" aria-label="Confirm close" className="flex flex-wrap items-center gap-3 text-sm">
              <p>Close this change request? Nothing about it can change afterwards.</p>
              <button type="button" className={buttonClass} onClick={() => move("closed")} disabled={transition.isPending}>
                Close change request
              </button>
              <button type="button" className={secondaryButtonClass} onClick={() => setStep(null)}>
                Keep it open
              </button>
            </div>
          ) : step === "implement" ? (
            <ImplementForm
              cr={cr}
              pending={transition.isPending}
              onSubmit={(acknowledged) =>
                transition.mutate(
                  { etag, to: "implemented", acknowledged_conditions: acknowledged },
                  { onSuccess: () => setStep(null) },
                )
              }
              onBack={() => open(null)}
            />
          ) : step === "fail" ? (
            <FailForm
              pending={transition.isPending}
              error={transition.error}
              onSubmit={(note) => transition.mutate({ etag, to: "failed", note }, { onSuccess: () => setStep(null) })}
              onBack={() => open(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-3">
              {may && isDraft && (
                <button type="button" className={secondaryButtonClass} onClick={() => setEditing(true)}>
                  Edit
                </button>
              )}
              {may && isDraft && (
                <button type="button" className={buttonClass} onClick={() => move("submitted")} disabled={transition.isPending}>
                  Submit
                </button>
              )}
              {may && canWithdraw && (
                <button type="button" className={secondaryButtonClass} onClick={() => move("draft")} disabled={transition.isPending}>
                  Withdraw
                </button>
              )}
              {may && isApproved && (
                <button type="button" className={buttonClass} onClick={() => open("implement")}>
                  Mark as implemented
                </button>
              )}
              {may && isApproved && (
                <button type="button" className={secondaryButtonClass} onClick={() => open("fail")}>
                  Mark as failed
                </button>
              )}
              {may && canCancel && (
                <button type="button" className={secondaryButtonClass} onClick={() => setStep("cancel")}>
                  Cancel change request
                </button>
              )}
              {closable && (
                <button type="button" className={buttonClass} onClick={() => setStep("close")}>
                  Close
                </button>
              )}
            </div>
          )}
          {!noteHandled && <TransitionError error={transition.error} onReload={reload} />}
        </div>
      )}

      <ApprovalsPanel cr={cr} onReload={reload} />

      <Timeline entries={cr.timeline} />

      <section aria-labelledby="cr-targets" className="flex flex-col gap-1">
        <h3 id="cr-targets" className="text-base font-semibold">
          Targets
        </h3>
        <ul className="flex flex-col gap-1 text-sm">
          {cr.targets.map((id, i) => {
            const node = targets[i]?.data;
            return (
              <li key={id}>
                <Link
                  to={`/impact/${encodeURIComponent(cr.environment)}/${encodeURIComponent(id)}`}
                  className="underline"
                >
                  {node ? `${node.name} (${id})` : id}
                </Link>
                {node === null && <span className="text-slate-600"> (deleted)</span>}
              </li>
            );
          })}
        </ul>
      </section>

      <TextSection id="cr-description" heading="Description" text={cr.description} />
      <TextSection id="cr-implementation" heading="Implementation plan" text={cr.implementation_plan} />
      <TextSection id="cr-rollback" heading="Rollback plan" text={cr.rollback_plan} />

      <section aria-labelledby="cr-impact" className="flex flex-col gap-4">
        <h3 id="cr-impact" className="text-lg font-semibold">
          Impact
        </h3>
        {isDraft && <p className="text-sm text-slate-600">The impact is taken when the change request is submitted.</p>}
        {cr.snapshot && (
          <>
            {cr.snapshot.model_changed_since && (
              <p role="status" className="rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">
                {driftMessage}
              </p>
            )}
            <p className="text-sm text-slate-600">Taken {formatTime(cr.snapshot.taken_at)}</p>
            <Summary snapshot={cr.snapshot} />
            <SnapshotList snapshot={cr.snapshot} />
          </>
        )}
      </section>
    </div>
  );
}

/**
 * /changes/:id: a change request, its approvals, its timeline, its targets, its frozen impact and
 * the actions the user may take ([SPEC-change-management-04] to -12).
 */
export function ChangeRequestPage() {
  const { id = "" } = useParams();
  const crId = Number(id);
  const valid = Number.isSafeInteger(crId) && crId > 0;
  const query = useChangeRequest(crId, valid);

  if (!valid || (query.error instanceof ApiError && query.error.status === 404)) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Change request not found</p>
        <Link to="/changes" className={buttonClass}>
          Back to change requests
        </Link>
      </div>
    );
  }
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-slate-600">
        Loading change request…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex items-center gap-3">
        <p>Couldn&apos;t load change requests</p>
        <button type="button" className={buttonClass} onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  return <ChangeRequestView state={query.data} onReload={() => void query.refetch()} />;
}
