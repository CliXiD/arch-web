import { type FormEvent, useId, useState } from "react";

import type { ChangeRequestCreate, ChangeRequestDetail } from "../api/changes";
import { useNodeSearch } from "../api/changes";
import { useEnvironments } from "../api/impact";
import { ApiError } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { fromLocalInput, toLocalInput } from "./format";

export const inputClass =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm disabled:bg-slate-100 disabled:text-slate-500 aria-invalid:border-red-700";
export const secondaryButtonClass =
  "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50";

type Values = {
  title: string;
  description: string;
  environment: string;
  targets: string[];
  plannedStart: string;
  plannedEnd: string;
  implementationPlan: string;
  rollbackPlan: string;
  externalRef: string;
};

type Field = "title" | "description" | "environment" | "targets" | "planned_start" | "planned_end" | "implementation_plan" | "rollback_plan" | "external_ref";

function valuesOf(cr: ChangeRequestDetail | undefined): Values {
  return {
    title: cr?.title ?? "",
    description: cr?.description ?? "",
    environment: cr?.environment ?? "",
    targets: cr?.targets ?? [],
    plannedStart: cr ? toLocalInput(cr.planned_start) : "",
    plannedEnd: cr ? toLocalInput(cr.planned_end) : "",
    implementationPlan: cr?.implementation_plan ?? "",
    rollbackPlan: cr?.rollback_plan ?? "",
    externalRef: cr?.external_ref ?? "",
  };
}

/** The API body for the values; an empty external reference is null. */
function bodyOf(v: Values): ChangeRequestCreate {
  return {
    title: v.title,
    description: v.description,
    environment: v.environment,
    targets: v.targets,
    planned_start: fromLocalInput(v.plannedStart),
    planned_end: fromLocalInput(v.plannedEnd),
    implementation_plan: v.implementationPlan,
    rollback_plan: v.rollbackPlan,
    external_ref: v.externalRef === "" ? null : v.externalRef,
  };
}

/** The 422 messages per field: `body.<field>` and `body.targets[<i>]`, the latter naming the target. */
function fieldErrors(error: unknown, targets: string[]): Partial<Record<Field, string[]>> {
  if (!(error instanceof ApiError) || error.status !== 422) return {};
  const out: Partial<Record<Field, string[]>> = {};
  for (const e of error.errors) {
    const match = /^body\.([a-z_]+)(?:\[(\d+)\])?/.exec(e.location ?? "");
    if (!match) continue;
    const field = match[1] as Field;
    const target = match[2] === undefined ? undefined : targets[Number(match[2])];
    const message = target ? `${target}: ${e.message ?? ""}` : (e.message ?? "");
    out[field] = [...(out[field] ?? []), message];
  }
  return out;
}

export function FieldMessage({ id, messages }: { id: string; messages: string[] | undefined }) {
  if (!messages) return null;
  return (
    <p id={id} className="text-sm text-red-800">
      {messages.join("; ")}
    </p>
  );
}

/** A labelled text input or textarea with its error message. */
function TextField({
  label,
  field,
  value,
  onChange,
  errors,
  multiline = false,
  type = "text",
}: {
  label: string;
  field: Field;
  value: string;
  onChange: (v: string) => void;
  errors: Partial<Record<Field, string[]>>;
  multiline?: boolean;
  type?: "text" | "datetime-local";
}) {
  const id = useId();
  const messages = errors[field];
  const props = {
    id,
    value,
    className: `${inputClass} w-full`,
    "aria-invalid": messages ? true : undefined,
    "aria-describedby": messages ? `${id}-error` : undefined,
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea {...props} rows={4} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...props} type={type} onChange={(e) => onChange(e.target.value)} />
      )}
      <FieldMessage id={`${id}-error`} messages={messages} />
    </div>
  );
}

/** Searches the environment's nodes and keeps the chosen ones as removable items. */
function TargetPicker({
  environment,
  targets,
  names,
  onAdd,
  onRemove,
  errors,
}: {
  environment: string;
  targets: string[];
  names: Map<string, string>;
  onAdd: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  errors: string[] | undefined;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const search = useNodeSearch(environment, q);
  const results = (search.data ?? []).filter((n) => !targets.includes(n.id));
  const disabled = environment === "";

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        Targets
      </label>
      <p id={`${id}-hint`} className="text-sm text-slate-600">
        {disabled ? "Choose an environment first." : "Search nodes of the environment by id or name."}
      </p>
      <input
        id={id}
        type="search"
        value={q}
        disabled={disabled}
        onChange={(e) => setQ(e.target.value)}
        className={`${inputClass} w-full`}
        aria-invalid={errors ? true : undefined}
        aria-describedby={errors ? `${id}-hint ${id}-error` : `${id}-hint`}
      />
      {q.trim() !== "" && !disabled && (
        <ul aria-label="Matching nodes" className="flex flex-col gap-1">
          {search.isPending ? (
            <li className="text-sm text-slate-600">Searching…</li>
          ) : search.isError ? (
            <li className="text-sm text-slate-600">Couldn&apos;t search nodes</li>
          ) : results.length === 0 ? (
            <li className="text-sm text-slate-600">No matching nodes</li>
          ) : (
            results.map((n) => (
              <li key={n.id}>
                <button type="button" className={secondaryButtonClass} onClick={() => onAdd(n.id, n.name)}>
                  Add {n.name} ({n.id})
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      {targets.length > 0 && (
        <ul aria-label="Selected targets" className="flex flex-wrap gap-2">
          {targets.map((t) => (
            <li key={t} className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
              <span>{names.get(t) ? `${names.get(t)} (${t})` : t}</span>
              <button
                type="button"
                className="text-slate-600 underline hover:text-slate-900"
                aria-label={`Remove ${t}`}
                onClick={() => onRemove(t)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <FieldMessage id={`${id}-error`} messages={errors} />
    </div>
  );
}

/**
 * The change request form, for a new CR and for editing a draft ([SPEC-change-management-01]).
 * onSave gets the API body; error is the last save's failure. A 422 shows each message by its
 * field; a 412 offers onReload, which the parent answers with fresher initial values (a new key).
 */
export function ChangeRequestForm({
  initial,
  submitLabel,
  pending,
  error,
  onSave,
  onCancel,
  onReload,
}: {
  initial?: ChangeRequestDetail;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSave: (body: ChangeRequestCreate) => void;
  onCancel?: () => void;
  onReload?: () => void;
}) {
  const [values, setValues] = useState(() => valuesOf(initial));
  const [names, setNames] = useState(() => new Map<string, string>());
  const environments = useEnvironments();
  const errors = fieldErrors(error, values.targets);
  const set = <K extends keyof Values>(key: K) => (v: Values[K]) => setValues((cur) => ({ ...cur, [key]: v }));
  const envId = useId();
  const stale = error instanceof ApiError && error.status === 412;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(bodyOf(values));
  };

  return (
    <form onSubmit={onSubmit} className="flex max-w-3xl flex-col gap-4" noValidate>
      {Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          Fix the highlighted fields
        </p>
      )}
      {stale && (
        <div role="alert" className="flex items-center gap-3 rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">
          <p>Someone else changed this change request.</p>
          {onReload && (
            <button type="button" className={buttonClass} onClick={onReload}>
              Reload
            </button>
          )}
        </div>
      )}
      {error !== null && error !== undefined && Object.keys(errors).length === 0 && !stale && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          Couldn&apos;t save the change request
        </p>
      )}
      <TextField label="Title" field="title" value={values.title} onChange={set("title")} errors={errors} />
      <TextField
        label="Description"
        field="description"
        value={values.description}
        onChange={set("description")}
        errors={errors}
        multiline
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={envId} className="text-sm font-medium">
          Environment
        </label>
        <select
          id={envId}
          className={`${inputClass} w-fit`}
          value={values.environment}
          onChange={(e) => setValues((cur) => ({ ...cur, environment: e.target.value, targets: [] }))}
          aria-invalid={errors.environment ? true : undefined}
          aria-describedby={errors.environment ? `${envId}-error` : undefined}
        >
          <option value="">Choose an environment</option>
          {(environments.data ?? []).map((env) => (
            <option key={env.id} value={env.id}>
              {env.name}
            </option>
          ))}
        </select>
        <FieldMessage id={`${envId}-error`} messages={errors.environment} />
      </div>
      <TargetPicker
        environment={values.environment}
        targets={values.targets}
        names={names}
        onAdd={(id, name) => {
          setNames((m) => new Map(m).set(id, name));
          setValues((cur) => ({ ...cur, targets: [...cur.targets, id] }));
        }}
        onRemove={(id) => setValues((cur) => ({ ...cur, targets: cur.targets.filter((t) => t !== id) }))}
        errors={errors.targets}
      />
      <div className="flex flex-wrap gap-4">
        <TextField
          label="Planned start"
          field="planned_start"
          type="datetime-local"
          value={values.plannedStart}
          onChange={set("plannedStart")}
          errors={errors}
        />
        <TextField
          label="Planned end"
          field="planned_end"
          type="datetime-local"
          value={values.plannedEnd}
          onChange={set("plannedEnd")}
          errors={errors}
        />
      </div>
      <TextField
        label="Implementation plan"
        field="implementation_plan"
        value={values.implementationPlan}
        onChange={set("implementationPlan")}
        errors={errors}
        multiline
      />
      <TextField
        label="Rollback plan"
        field="rollback_plan"
        value={values.rollbackPlan}
        onChange={set("rollbackPlan")}
        errors={errors}
        multiline
      />
      <TextField
        label="External reference (optional)"
        field="external_ref"
        value={values.externalRef}
        onChange={set("externalRef")}
        errors={errors}
      />
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className={secondaryButtonClass} onClick={onCancel}>
            Discard changes
          </button>
        )}
      </div>
    </form>
  );
}
