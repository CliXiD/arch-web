import type { ReactNode } from "react";

import { FieldMessage, inputClass } from "../changes/ChangeRequestForm";
import { type AttributeField, type AttributeValue, optionLabel } from "./attributeFields";
import { ChipInput } from "./ChipInput";

/** The fixed copy of a secret-detected error, never the API's message or the value. [NFR-002] */
export const secretMessage = "This looks like a secret; secrets must not be stored in Architecture E2E";

/** A read-only text input for a value edit mode can't change. */
export function ReadOnlyField({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="text" readOnly value={value} className={`${inputClass} w-full bg-slate-100`} />
    </div>
  );
}

/** The visible * after a required field's label; the control's aria-required says it to screen readers. */
export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-red-800">
      {" "}
      *
    </span>
  );
}

export function Label({ htmlFor, required = false, children }: { htmlFor: string; required?: boolean; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children}
      {required && <RequiredMark />}
    </label>
  );
}

/** One attribute's control: a text or number input, an enum select, a checkbox or a chip input. */
export function AttributeInput({
  field,
  id,
  value,
  draft,
  onChange,
  onDraft,
  messages,
}: {
  field: AttributeField;
  id: string;
  value: AttributeValue | undefined;
  draft: string;
  onChange: (v: AttributeValue) => void;
  onDraft: (v: string) => void;
  messages: string[] | undefined;
}) {
  const errorId = `${id}-error`;
  const aria = {
    "aria-required": field.required || undefined,
    "aria-invalid": messages ? true : undefined,
    "aria-describedby": messages ? errorId : undefined,
  };
  if (field.kind === "boolean") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} {...aria} />
          <Label htmlFor={id} required={field.required}>
            {field.name}
          </Label>
        </div>
        <FieldMessage id={errorId} messages={messages} />
      </div>
    );
  }
  if (field.kind === "array") {
    return (
      <div className="flex flex-col gap-1">
        <ChipInput
          id={id}
          name={field.name}
          label={
            <>
              {field.name}
              {field.required && <RequiredMark />}
            </>
          }
          values={Array.isArray(value) ? value : []}
          draft={draft}
          onValues={onChange}
          onDraft={onDraft}
          required={field.required}
          invalid={!!messages}
          describedBy={messages ? errorId : undefined}
        />
        <FieldMessage id={errorId} messages={messages} />
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  let control: ReactNode;
  if (field.options) {
    control = (
      <select id={id} className={`${inputClass} w-fit`} value={text} onChange={(e) => onChange(e.target.value)} {...aria}>
        <option value="">Not set</option>
        {field.options.map((o) => (
          <option key={String(o)} value={String(o)}>
            {optionLabel(field.name, o)}
          </option>
        ))}
      </select>
    );
  } else if (field.kind === "number") {
    control = (
      <input
        id={id}
        type="number"
        min={field.minimum}
        max={field.maximum}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} w-40`}
        {...aria}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} w-full`}
        {...aria}
      />
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} required={field.required}>
        {field.name}
      </Label>
      {control}
      <FieldMessage id={errorId} messages={messages} />
    </div>
  );
}
