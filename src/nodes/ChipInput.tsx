import type { KeyboardEvent, ReactNode } from "react";

import { inputClass } from "../changes/ChangeRequestForm";

/** The chips with the input's text added: trimmed, non-empty and not yet present. */
export function withDraft(values: string[], draft: string): string[] {
  const v = draft.trim();
  return v === "" || values.includes(v) ? values : [...values, v];
}

/**
 * A text input whose Enter adds its text as a chip (never submitting the form), and the chips as a
 * list, each with a Remove button. The parent keeps the text too, to add it on save.
 */
export function ChipInput({
  id,
  name,
  label,
  values,
  draft,
  onValues,
  onDraft,
  required = false,
  invalid = false,
  describedBy,
}: {
  id: string;
  /** The field's name, for the list's and the Remove buttons' names. */
  name: string;
  label: ReactNode;
  values: string[];
  draft: string;
  onValues: (values: string[]) => void;
  onDraft: (draft: string) => void;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    onValues(withDraft(values, draft));
    onDraft("");
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={onKeyDown}
        className={`${inputClass} w-full`}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
      {values.length > 0 && (
        <ul aria-label={`${name} values`} className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v} className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
              <span>{v}</span>
              <button
                type="button"
                className="text-slate-600 underline hover:text-slate-900"
                aria-label={`Remove ${v}`}
                onClick={() => onValues(values.filter((x) => x !== v))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
