import { useId } from "react";

import { FieldMessage, inputClass, secondaryButtonClass } from "../changes/ChangeRequestForm";
import { ChipInput } from "../nodes/ChipInput";
import { optionLabel } from "../nodes/attributeFields";
import {
  type AttributeRow,
  type DataType,
  emptyRow,
  type PresetName,
  presetRow,
  presetValues,
  type RowErrors,
  withType,
} from "./attributeSchema";

const dataTypes: [DataType, string][] = [
  ["string", "String"],
  ["number", "Number"],
  ["boolean", "Boolean"],
  ["array", "List of strings"],
];

export const lockMessage = "Built-in types can't lose or rename attributes";

/** The ids of the messages that describe a control, or undefined when there are none. */
const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

/**
 * The attribute schema editor: one row per attribute (Field name, Data type, Enum values, Minimum,
 * Maximum, Required, Remove), "Add attribute" and the lifecycle and criticality presets. On a
 * built-in type the attributes it already has can't be renamed or removed. [SPEC-admin-01],
 * [SPEC-admin-03], [SPEC-model-03], [SPEC-model-11]
 */
export function SchemaEditor({
  rows,
  onRows,
  builtin,
  errors,
  serverErrors,
  messages,
}: {
  rows: AttributeRow[];
  /** Called with a change of the current rows, so changes made in a row one after another all apply. */
  onRows: (change: (rows: AttributeRow[]) => AttributeRow[]) => void;
  /** True for a built-in type: its existing attributes are locked. */
  builtin: boolean;
  /** The client checks' messages by row key, once the form was submitted. */
  errors: Record<string, RowErrors>;
  /** The API's messages by row key. */
  serverErrors: Record<string, string[]>;
  /** The API's messages about the whole schema, shown above the rows. */
  messages: string[] | undefined;
}) {
  const headingId = useId();
  const lockId = useId();
  const locked = (row: AttributeRow) => builtin && row.existing;
  const update = (key: string, change: (row: AttributeRow) => AttributeRow) =>
    onRows((current) => current.map((r) => (r.key === key ? change(r) : r)));
  const has = (name: PresetName) => rows.some((r) => r.name === name);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="font-semibold">
        Attributes
      </h4>
      {messages && (
        <p role="alert" className="text-sm text-red-800">
          {messages.join("; ")}
        </p>
      )}
      {builtin && rows.some((r) => r.existing) && (
        <p id={lockId} className="text-xs text-slate-600">
          {lockMessage}
        </p>
      )}
      {rows.length === 0 && <p className="text-sm text-slate-600">No attributes</p>}
      {rows.map((row, i) => (
        <AttributeRowFields
          key={row.key}
          index={i}
          row={row}
          locked={locked(row)}
          lockId={lockId}
          errors={errors[row.key] ?? {}}
          serverErrors={serverErrors[row.key]}
          onChange={(change) => update(row.key, change)}
          onRemove={() => onRows((current) => current.filter((r) => r.key !== row.key))}
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondaryButtonClass} onClick={() => onRows((current) => [...current, emptyRow()])}>
          Add attribute
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={has("lifecycle")}
          onClick={() => onRows((current) => [...current, presetRow("lifecycle")])}
        >
          Add lifecycle
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={has("criticality")}
          onClick={() => onRows((current) => [...current, presetRow("criticality")])}
        >
          Add criticality
        </button>
      </div>
    </section>
  );
}

/** One attribute's controls; a preset shows its fixed values as text. */
function AttributeRowFields({
  index,
  row,
  locked,
  lockId,
  errors,
  serverErrors,
  onChange,
  onRemove,
}: {
  index: number;
  row: AttributeRow;
  locked: boolean;
  lockId: string;
  errors: RowErrors;
  serverErrors: string[] | undefined;
  onChange: (change: (row: AttributeRow) => AttributeRow) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const nameId = `${id}-name`;
  const typeId = `${id}-type`;
  const valuesId = `${id}-values`;
  const minId = `${id}-min`;
  const maxId = `${id}-max`;
  const requiredId = `${id}-required`;
  const serverId = `${id}-server`;
  const nameError = errors.name ? [errors.name] : undefined;
  const enums = !row.preset && (row.type === "string" || row.type === "number");

  return (
    <fieldset className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3">
      <legend className="sr-only">Attribute {index + 1}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          {row.preset ? (
            <>
              <span className="text-sm font-medium">Field name</span>
              <span className="text-sm">{row.name}</span>
            </>
          ) : (
            <>
              <label htmlFor={nameId} className="text-sm font-medium">
                Field name
              </label>
              <input
                id={nameId}
                type="text"
                value={row.name}
                disabled={locked}
                onChange={(e) => {
                  const name = e.target.value;
                  onChange((r) => ({ ...r, name }));
                }}
                className={inputClass}
                aria-invalid={nameError || serverErrors ? true : undefined}
                aria-describedby={describedBy(locked && lockId, nameError && `${nameId}-error`, serverErrors && serverId)}
              />
            </>
          )}
        </div>
        <div className="flex flex-col gap-1">
          {row.preset ? (
            <>
              <span className="text-sm font-medium">Data type</span>
              <span className="text-sm">String</span>
            </>
          ) : (
            <>
              <label htmlFor={typeId} className="text-sm font-medium">
                Data type
              </label>
              <select
                id={typeId}
                value={row.type}
                onChange={(e) => {
                  const type = e.target.value as DataType;
                  onChange((r) => withType(r, type));
                }}
                className={inputClass}
              >
                {dataTypes.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        {!row.preset && row.type === "number" && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor={minId} className="text-sm font-medium">
                Minimum
              </label>
              <input
                id={minId}
                type="text"
                inputMode="decimal"
                value={row.minimum}
                onChange={(e) => {
                  const minimum = e.target.value;
                  onChange((r) => ({ ...r, minimum }));
                }}
                className={`${inputClass} w-28`}
                aria-invalid={errors.minimum ? true : undefined}
                aria-describedby={errors.minimum ? `${minId}-error` : undefined}
              />
              <FieldMessage id={`${minId}-error`} messages={errors.minimum ? [errors.minimum] : undefined} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={maxId} className="text-sm font-medium">
                Maximum
              </label>
              <input
                id={maxId}
                type="text"
                inputMode="decimal"
                value={row.maximum}
                onChange={(e) => {
                  const maximum = e.target.value;
                  onChange((r) => ({ ...r, maximum }));
                }}
                className={`${inputClass} w-28`}
                aria-invalid={errors.maximum ? true : undefined}
                aria-describedby={errors.maximum ? `${maxId}-error` : undefined}
              />
              <FieldMessage id={`${maxId}-error`} messages={errors.maximum ? [errors.maximum] : undefined} />
            </div>
          </>
        )}
        <div className="flex items-center gap-2 pb-2">
          <input
            id={requiredId}
            type="checkbox"
            checked={row.required}
            disabled={!!row.preset}
            onChange={(e) => {
              const required = e.target.checked;
              onChange((r) => ({ ...r, required }));
            }}
          />
          <label htmlFor={requiredId} className="text-sm">
            Required
          </label>
        </div>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={locked}
          aria-describedby={locked ? lockId : undefined}
          onClick={onRemove}
        >
          Remove {row.name || "attribute"}
        </button>
      </div>
      <FieldMessage id={`${nameId}-error`} messages={nameError} />
      {row.preset && (
        <p className="text-sm text-slate-600">
          Values: {presetValues[row.preset].map((v) => optionLabel(row.preset!, v)).join(", ")}
        </p>
      )}
      {enums && (
        <div className="flex flex-col gap-1">
          <ChipInput
            id={valuesId}
            name={row.name || `Attribute ${index + 1}`}
            label="Enum values"
            values={row.values}
            draft={row.draft}
            onValues={(values) => onChange((r) => ({ ...r, values }))}
            onDraft={(draft) => onChange((r) => ({ ...r, draft }))}
            invalid={!!errors.values}
            describedBy={errors.values ? `${valuesId}-error` : undefined}
          />
          <FieldMessage id={`${valuesId}-error`} messages={errors.values ? [errors.values] : undefined} />
        </div>
      )}
      <FieldMessage id={serverId} messages={serverErrors} />
    </fieldset>
  );
}
