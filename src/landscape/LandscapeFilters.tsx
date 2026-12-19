import { buttonClass } from "../components/StatusMessage";
import { type FilterKey, filterKeys, type FilterOption, type Filters, hasFilters } from "./filters";

const legends: Record<FilterKey, string> = { kind: "Kind", type: "Type", owner: "Owner team", tag: "Tag" };

/**
 * A checkbox group per filter, as the impact view's Edge types, and Clear filters. A value is
 * checked when it is in filters; a group with no options says None. [SPEC-landscape-view-04]
 */
export function LandscapeFilters({
  options,
  filters,
  onToggle,
  onClear,
}: {
  options: Record<FilterKey, FilterOption[]>;
  filters: Filters;
  onToggle: (key: FilterKey, value: string) => void;
  onClear: () => void;
}) {
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-end gap-x-6 gap-y-3">
      {filterKeys.map((key) => (
        <fieldset key={key} className="flex flex-col gap-1 text-sm">
          <legend className="font-medium">{legends[key]}</legend>
          {options[key].length === 0 ? (
            <p className="text-slate-600">None</p>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {options[key].map((o) => (
                <label key={o.value} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={filters[key].includes(o.value)}
                    onChange={() => onToggle(key, o.value)}
                  />
                  {o.label}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      ))}
      <button type="button" className={buttonClass} disabled={!hasFilters(filters)} onClick={onClear}>
        Clear filters
      </button>
    </div>
  );
}
