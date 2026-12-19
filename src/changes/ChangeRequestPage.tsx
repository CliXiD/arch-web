import { type ReactNode, useState } from "react";
import { Link, useParams } from "react-router";

import {
  type ChangeRequestState,
  type CRSnapshot,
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
import { ChangeRequestForm, secondaryButtonClass } from "./ChangeRequestForm";
import { canChange, formatTime, statusLabel } from "./format";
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

function ChangeRequestView({ state, onReload }: { state: ChangeRequestState; onReload: () => void }) {
  const { cr, etag } = state;
  const me = useMe();
  const targets = useTargetNodes(cr.environment, cr.targets);
  const transition = useTransitionChangeRequest(cr.id);
  const update = useUpdateChangeRequest(cr.id);
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const owners = targets.flatMap((t) => (t.data ? [t.data.owner] : []));
  const may = canChange(me.data, cr, owners);
  const move = (to: CRTransition) => {
    setConfirmCancel(false);
    transition.mutate({ etag, to });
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
  const canWithdraw = cr.status === "submitted" || cr.status === "rejected";
  const canCancel = isDraft || cr.status === "submitted" || cr.status === "approved";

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

      {may && (
        <div className="flex flex-col gap-3">
          {confirmCancel ? (
            <div role="group" aria-label="Confirm cancel" className="flex flex-wrap items-center gap-3 text-sm">
              <p>Cancel this change request? This can&apos;t be undone.</p>
              <button type="button" className={buttonClass} onClick={() => move("cancelled")} disabled={transition.isPending}>
                Cancel change request
              </button>
              <button type="button" className={secondaryButtonClass} onClick={() => setConfirmCancel(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {isDraft && (
                <button type="button" className={secondaryButtonClass} onClick={() => setEditing(true)}>
                  Edit
                </button>
              )}
              {isDraft && (
                <button type="button" className={buttonClass} onClick={() => move("submitted")} disabled={transition.isPending}>
                  Submit
                </button>
              )}
              {canWithdraw && (
                <button type="button" className={secondaryButtonClass} onClick={() => move("draft")} disabled={transition.isPending}>
                  Withdraw
                </button>
              )}
              {canCancel && (
                <button type="button" className={secondaryButtonClass} onClick={() => setConfirmCancel(true)}>
                  Cancel change request
                </button>
              )}
            </div>
          )}
          <TransitionError error={transition.error} onReload={reload} />
        </div>
      )}

      <ApprovalsPanel cr={cr} onReload={reload} />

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
 * /changes/:id: a change request, its approvals, its targets, its frozen impact and the actions the
 * user may take ([SPEC-change-management-04] to -09).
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
