import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import type { GraphNode } from "../api/graph";
import { searchNodes } from "./filters";

const inputClass = "w-72 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-normal";
const popupClass =
  "absolute top-full left-0 z-10 mt-1 w-96 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white py-1 font-normal shadow-md";
const optionClass = "flex cursor-pointer justify-between gap-3 px-3 py-1.5";

/** Whether a / typed into target is text, not the shortcut. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * "Search nodes": a combobox over nodes by id or name, at most 10 results, with / to focus it from
 * anywhere on the page. Choosing a result calls onChoose and keeps q. [SPEC-landscape-view-03]
 */
export function NodeSearch({
  nodes,
  q,
  onQuery,
  onChoose,
}: {
  nodes: GraphNode[];
  q: string;
  onQuery: (q: string) => void;
  onChoose: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(-1);
  const results = searchNodes(nodes, q);
  const open = expanded && q.trim() !== "";
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const choose = (id: string) => {
    setExpanded(false);
    setActive(-1);
    onChoose(id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      // Keeps the text: a search input's own Escape would clear it.
      event.preventDefault();
      setExpanded(false);
      setActive(-1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setExpanded(true);
      if (results.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? results.length - 1 : (i + step + results.length) % results.length));
    } else if (event.key === "Enter") {
      const node = open ? results[active] : undefined;
      if (!node) return;
      event.preventDefault();
      choose(node.id);
    }
  };

  return (
    <div className="relative flex flex-col gap-1 text-sm font-medium">
      <label htmlFor={inputId}>Search nodes</label>
      <input
        ref={input}
        id={inputId}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? optionId(active) : undefined}
        placeholder="Name or id, / to focus"
        className={inputClass}
        value={q}
        onChange={(e) => {
          onQuery(e.target.value);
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
        <ul id={listId} role="listbox" aria-label="Search results" hidden={results.length === 0}>
          {results.map((n, i) => (
            <li
              key={n.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={`${optionClass} ${i === active ? "bg-slate-100" : "hover:bg-slate-50"}`}
              // Keeps focus in the box, so the click isn't lost to its blur.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(n.id)}
            >
              <span className="font-medium text-slate-900">{n.name}</span>
              <span className="text-slate-600">{n.id}</span>
            </li>
          ))}
        </ul>
        {results.length === 0 && <p role="status" className="px-3 py-1.5 text-slate-600">No nodes match {q.trim()}</p>}
      </div>
    </div>
  );
}
