import type { Criticality } from "../api/impact";
import { CriticalityBadge, RetiredLabel } from "../impact/criticality";

const criticalities: string[] = ["critical", "high", "medium", "low"];

/** A value as text: a string as is, anything else as JSON. Rendered as a text child only [NFR-001]. */
function text(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** One attribute's value: criticality as its badge, lifecycle with Retired when retired. [SPEC-model-11] */
function AttributeValue({ name, value }: { name: string; value: unknown }) {
  if (name === "criticality" && typeof value === "string" && criticalities.includes(value)) {
    return <CriticalityBadge criticality={value as Criticality} />;
  }
  if (name === "lifecycle" && value === "retired") {
    return (
      <span className="flex items-center gap-1.5">
        {text(value)} <RetiredLabel />
      </span>
    );
  }
  return <>{text(value)}</>;
}

/** The attributes of a node or an edge as a definition list, sorted by key; empty shows `empty`. */
export function Attributes({ attributes, empty }: { attributes: Record<string, unknown>; empty: string }) {
  const entries = Object.entries(attributes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      {entries.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="font-medium">{name}</dt>
          <dd className="break-words">
            <AttributeValue name={name} value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
