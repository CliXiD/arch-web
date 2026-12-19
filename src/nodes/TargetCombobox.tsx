import { type KeyboardEvent, useId, useState } from "react";

import { type Node, useEdgeTargetSearch } from "../api/nodes";
import { inputClass } from "../changes/ChangeRequestForm";
import { Label } from "./AttributeInput";

const popupClass =
  "absolute top-full left-0 z-10 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white py-1 text-sm shadow-md";
const optionClass = "flex cursor-pointer justify-between gap-3 px-3 py-1.5";

/** The chosen target of an edge: enough to show it and to keep it across edge type changes. */
export type Target = Pick<Node, "id" | "name" | "kind">;

/**
 * "Target node": a combobox over the environment's nodes of kinds, searched by id or name with one
 * request per kind, in the keyboard pattern of NodeSearch. A chosen target shows as "<name> (<id>)";
 * typing again clears it. Disabled with "Choose an edge type first" while kinds is empty.
 * [SPEC-model-04], [SPEC-model-07]
 */
export function TargetCombobox({
  id,
  env,
  kinds,
  target,
  onTarget,
  invalid,
  errorId,
}: {
  id: string;
  env: string;
  kinds: Node["kind"][];
  target: Target | null;
  onTarget: (target: Target | null) => void;
  invalid: boolean;
  errorId: string;
}) {
  const listId = useId();
  const hintId = `${id}-hint`;
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(-1);
  const disabled = kinds.length === 0;
  const search = useEdgeTargetSearch(env, kinds, target ? "" : q);
  const results = search.data ?? [];
  const open = expanded && !target && q.trim() !== "" && !disabled;
  const optionId = (i: number) => `${listId}-${i}`;

  const choose = (node: Node) => {
    setExpanded(false);
    setActive(-1);
    setQ("");
    onTarget({ id: node.id, name: node.name, kind: node.kind });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      if (!open) return;
      // Closes the list only, not a surrounding dialog or form.
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
      setActive(-1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setExpanded(true);
      if (results.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? results.length - 1 : (i + step + results.length) % results.length));
    } else if (event.key === "Enter") {
      // Enter never submits the form from here.
      event.preventDefault();
      const node = open ? results[active] : undefined;
      if (node) choose(node);
    }
  };

  const describedBy = [disabled ? hintId : undefined, invalid ? errorId : undefined].filter(Boolean).join(" ");

  return (
    <div className="relative flex flex-col gap-1">
      <Label htmlFor={id} required>
        Target node
      </Label>
      {disabled && (
        <p id={hintId} className="text-sm text-slate-600">
          Choose an edge type first
        </p>
      )}
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? optionId(active) : undefined}
        aria-required="true"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy || undefined}
        autoComplete="off"
        placeholder="Name or id"
        disabled={disabled}
        className={`${inputClass} w-full`}
        value={target ? `${target.name} (${target.id})` : q}
        onChange={(e) => {
          if (target) onTarget(null);
          setQ(e.target.value);
          setExpanded(true);
          setActive(-1);
        }}
        onFocus={() => setExpanded(true)}
        onBlur={() => {
          setExpanded(false);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
      />
      <div className={popupClass} hidden={!open}>
        <ul id={listId} role="listbox" aria-label="Target nodes" hidden={results.length === 0}>
          {results.map((n, i) => (
            <li
              key={n.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={`${optionClass} ${i === active ? "bg-slate-100" : "hover:bg-slate-50"}`}
              // Keeps focus in the box, so the click isn't lost to its blur.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(n)}
            >
              <span className="font-medium text-slate-900">{n.name}</span>
              <span className="text-slate-600">
                {n.id} · {n.type}
              </span>
            </li>
          ))}
        </ul>
        {search.isPending ? (
          <p role="status" className="px-3 py-1.5 text-slate-600">
            Searching…
          </p>
        ) : search.isError ? (
          <p role="alert" className="px-3 py-1.5 text-red-800">
            Couldn&apos;t search nodes
          </p>
        ) : (
          results.length === 0 && (
            <p role="status" className="px-3 py-1.5 text-slate-600">
              No matching nodes
            </p>
          )
        )}
      </div>
    </div>
  );
}
