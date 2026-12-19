import type { Criticality } from "../api/impact";

/** The text of each criticality value; a node without one is "Not set". [SPEC-model-11] */
export const criticalityLabel: Record<NonNullable<Criticality> | "none", string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "Not set",
};

export function labelOf(criticality: Criticality): string {
  return criticalityLabel[criticality ?? "none"];
}

const badgeClass: Record<NonNullable<Criticality> | "none", string> = {
  critical: "border-red-700 bg-red-700 text-white",
  high: "border-orange-600 bg-orange-100 text-orange-900",
  medium: "border-yellow-600 bg-yellow-50 text-yellow-900",
  low: "border-slate-400 bg-slate-50 text-slate-700",
  none: "border-dashed border-slate-300 bg-white text-slate-500",
};

const pillClass = "inline-flex w-fit items-center rounded border px-1.5 py-0.5 text-xs leading-none font-medium";

/** The node's criticality as text, read as "Criticality: <label>"; colour only repeats it. */
export function CriticalityBadge({ criticality }: { criticality: Criticality }) {
  return (
    <span className={`${pillClass} ${badgeClass[criticality ?? "none"]}`}>
      <span className="sr-only">Criticality: </span>
      {labelOf(criticality)}
    </span>
  );
}

/** Marks a node whose lifecycle is retired. */
export function RetiredLabel() {
  return <span className={`${pillClass} border-slate-500 bg-slate-200 text-slate-800`}>Retired</span>;
}

/**
 * Marks a retired node in the canvas and the lists with a dashed border. The canvas also draws it
 * on a muted surface (retiredSideClass in flow.ts). No opacity: dimmed text would fall below AA
 * contrast, and the Retired label carries the meaning.
 */
export const retiredClass = "border-dashed";
