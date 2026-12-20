import type { Change } from "../api/nodes";
import { fieldChanges } from "./historyDiff";

const cellClass = "px-3 py-1.5 text-left align-top";

/**
 * A change's fields that differ between before and after as a Field / Before / After table, or "No
 * field changes". Values are rendered as text only. [NFR-001] [SPEC-editing-history-07]
 */
export function FieldDiff({ change }: { change: Change }) {
  const rows = fieldChanges(change.before, change.after);
  if (rows.length === 0) return <p className="text-sm text-slate-600">No field changes</p>;
  return (
    <div className="w-full max-w-3xl overflow-x-auto rounded-md border border-slate-200 bg-white">
      <table className="w-full border-collapse text-sm">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            <th scope="col" className={cellClass}>
              Field
            </th>
            <th scope="col" className={cellClass}>
              Before
            </th>
            <th scope="col" className={cellClass}>
              After
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.field}>
              <td className={`${cellClass} break-all font-medium`}>{row.field}</td>
              <td className={`${cellClass} break-all`}>{row.before}</td>
              <td className={`${cellClass} break-all`}>{row.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
