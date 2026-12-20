import { type FormEvent, useId, useState } from "react";
import { useSearchParams } from "react-router";

import { useAuditHistory } from "../api/history";
import type { Change } from "../api/nodes";
import { inputClass } from "../changes/ChangeRequestForm";
import { formatTime } from "../changes/format";
import { buttonClass } from "../components/StatusMessage";
import { FieldDiff } from "../nodes/FieldDiff";
import { actionLabel, actorLabel } from "../nodes/historyDiff";
import {
  auditFilters,
  auditParams,
  type AuditValues,
  entityOptions,
  fromAfterTo,
  readAuditValues,
  sourceOptions,
} from "./auditFilters";

const rangeMessage = "From must be on or before To";
const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";

const entityLabel = Object.fromEntries(entityOptions.map((o) => [o.value, o.label])) as Record<
  Change["entity"],
  string
>;

/**
 * /admin/audit: every change in the change log, newest first, 50 at a time, filtered by actor,
 * entity, source and date. The filters live in the URL, so a link reproduces the view and Back
 * restores the previous one. Values are rendered as text only [NFR-001]. [SPEC-admin-06]
 */
export function AuditPage() {
  const [params, setParams] = useSearchParams();
  const values = readAuditValues(params);
  const badRange = fromAfterTo(values);
  const history = useAuditHistory(auditFilters(values), !badRange);

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">Audit</h2>
      {/* Remounts when the URL changes, so the form always shows the filters in effect. */}
      <AuditForm key={params.toString()} initial={values} onApply={(v) => setParams(auditParams(v))} />
      {badRange ? (
        <p role="alert" className={`${errorClass} max-w-3xl`}>
          {rangeMessage}
        </p>
      ) : (
        <AuditList history={history} />
      )}
    </div>
  );
}

/** The filter form: Actor, Entity, Source, From and To, applied together by "Apply". */
function AuditForm({ initial, onApply }: { initial: AuditValues; onApply: (values: AuditValues) => void }) {
  const [values, setValues] = useState(initial);
  const [badRange, setBadRange] = useState(false);
  const errorId = useId();
  const set = (key: keyof AuditValues) => (e: { target: { value: string } }) => {
    setBadRange(false);
    setValues((v) => ({ ...v, [key]: e.target.value }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = { ...values, actor: values.actor.trim() };
    if (fromAfterTo(trimmed)) {
      setBadRange(true);
      return;
    }
    onApply(trimmed);
  };

  const dateAria = {
    "aria-invalid": badRange ? true : undefined,
    "aria-describedby": badRange ? errorId : undefined,
  };
  return (
    <form aria-label="Filters" onSubmit={submit} noValidate className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Actor
          <input type="text" className={inputClass} value={values.actor} onChange={set("actor")} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Entity
          <select className={inputClass} value={values.entity} onChange={set("entity")}>
            <option value="">Any</option>
            {entityOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Source
          <select className={inputClass} value={values.source} onChange={set("source")}>
            <option value="">Any</option>
            {sourceOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          From
          <input type="date" className={inputClass} value={values.from} onChange={set("from")} {...dateAria} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          To
          <input type="date" className={inputClass} value={values.to} onChange={set("to")} {...dateAria} />
        </label>
        <button type="submit" className={buttonClass}>
          Apply
        </button>
      </div>
      {badRange && (
        <p id={errorId} role="alert" className={`${errorClass} max-w-3xl`}>
          {rangeMessage}
        </p>
      )}
    </form>
  );
}

/** The changes with their loading, error and empty states, and "Load more". */
function AuditList({ history }: { history: ReturnType<typeof useAuditHistory> }) {
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  const failed = history.isError && (
    <div role="alert" className="flex items-center gap-3">
      <p>Couldn&apos;t load the changes</p>
      <button
        type="button"
        className={buttonClass}
        onClick={() => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())}
      >
        Try again
      </button>
    </div>
  );

  if (!history.data) {
    return (
      failed || (
        <p role="status" className="text-sm text-slate-600">
          Loading changes…
        </p>
      )
    );
  }
  if (items.length === 0) return <p className="text-sm text-slate-600">No changes match these filters</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <ol aria-label="Changes" className="w-full max-w-5xl divide-y divide-slate-100">
        {items.map((change) => (
          <AuditEntry key={change.id} change={change} />
        ))}
      </ol>
      {failed ||
        (history.hasNextPage && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => void history.fetchNextPage()}
            disabled={history.isFetchingNextPage}
          >
            Load more
          </button>
        ))}
    </div>
  );
}

/** One change: when, who, the entity and its key, the action and the source, and its field diff on demand. */
function AuditEntry({ change }: { change: Change }) {
  const [open, setOpen] = useState(false);
  const diffId = useId();
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <time dateTime={change.at} className="text-slate-600">
          {formatTime(change.at)}
        </time>
        <span className="font-medium">{actorLabel(change)}</span>
        <span>{actionLabel[change.action]}</span>
        <span>
          {entityLabel[change.entity]} <span className="break-all font-mono text-xs">{change.entity_key}</span>
        </span>
        <span className="rounded border border-slate-300 px-1.5 py-0.5 text-xs">{change.source}</span>
        <button
          type="button"
          className="rounded-sm text-sm underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          aria-expanded={open}
          aria-controls={diffId}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Hide changes" : "Show changes"}
        </button>
      </div>
      <div id={diffId} hidden={!open}>
        {open && <FieldDiff change={change} />}
      </div>
    </li>
  );
}
