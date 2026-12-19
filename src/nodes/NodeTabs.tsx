import { type KeyboardEvent, type ReactNode, useRef } from "react";

export type TabId = "overview" | "edges" | "history";

export const tabs: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "edges", label: "Edges" },
  { id: "history", label: "History" },
];

/** The tab of a `tab` search parameter: Overview when it is missing or unknown. */
export function tabOf(param: string | null): TabId {
  return tabs.find((t) => t.id === param)?.id ?? "overview";
}

const tabId = (id: TabId) => `node-tab-${id}`;
const panelId = (id: TabId) => `node-panel-${id}`;

/**
 * The node page's sections as a WAI-ARIA tablist with automatic activation: arrow keys move to
 * the previous or next tab (wrapping), Home and End to the first and last, and select it. Only the
 * active panel renders its content. [SPEC-app-focus-view-04]
 */
export function NodeTabs({
  active,
  onSelect,
  children,
}: {
  active: TabId;
  onSelect: (tab: TabId) => void;
  children: ReactNode;
}) {
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const select = (tab: TabId) => {
    onSelect(tab);
    refs.current[tab]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((t) => t.id === active);
    const next: Record<string, number> = {
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = tabs[next[event.key] ?? -1];
    if (!target) return;
    event.preventDefault();
    select(target.id);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Node sections" className="flex gap-1 border-b border-slate-200" onKeyDown={onKeyDown}>
        {tabs.map((t) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={tabId(t.id)}
              aria-selected={selected}
              aria-controls={panelId(t.id)}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(t.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                selected ? "border-slate-900 text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={panelId(t.id)}
          aria-labelledby={tabId(t.id)}
          hidden={t.id !== active}
          tabIndex={0}
        >
          {t.id === active && children}
        </div>
      ))}
    </div>
  );
}
