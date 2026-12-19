import type { Change, useNodeHistory } from "../api/nodes";
import { formatTime } from "../changes/format";
import { buttonClass } from "../components/StatusMessage";
import { actorLabel, changeLabel, fieldChanges } from "./historyDiff";
import { formatRelative } from "./relativeTime";

type HistoryQuery = ReturnType<typeof useNodeHistory>;

const cellClass = "px-3 py-1.5 text-left align-top";

/** An update's changed fields as a Field / Before / After table, or "No field changes". */
function FieldDiff({ change }: { change: Change }) {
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

/** One entry: when (relative, absolute on hover and focus), who, what, its source and, for an update, its diff. */
function HistoryEntry({ change }: { change: Change }) {
  const absolute = formatTime(change.at);
  return (
    <li className="flex flex-col gap-2 py-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <time
          dateTime={change.at}
          title={absolute}
          tabIndex={0}
          className="rounded-sm text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {formatRelative(change.at)}
          <span className="sr-only"> ({absolute})</span>
        </time>
        <span className="font-medium">{actorLabel(change)}</span>
        <span>{changeLabel(change)}</span>
        <span className="rounded border border-slate-300 px-1.5 py-0.5 text-xs">{change.source}</span>
      </p>
      {change.action === "update" && <FieldDiff change={change} />}
    </li>
  );
}

/**
 * The History tab: the node's and its edges' change entries, newest first, 50 at a time with
 * "Load more". Values are rendered as text only [NFR-001]. [SPEC-editing-history-07]
 */
export function HistoryPanel({ history }: { history: HistoryQuery }) {
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  const failed = history.isError && (
    <div role="alert" className="flex items-center gap-3">
      <p>Couldn&apos;t load the history</p>
      <button
        type="button"
        className={buttonClass}
        onClick={() => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())}
      >
        Try again
      </button>
    </div>
  );

  if (!history.data) {
    return (
      failed || (
        <p role="status" className="text-sm text-slate-600">
          Loading history…
        </p>
      )
    );
  }
  if (items.length === 0) return <p className="text-sm text-slate-600">No changes recorded</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <ol className="w-full divide-y divide-slate-100">
        {items.map((change) => (
          <HistoryEntry key={change.id} change={change} />
        ))}
      </ol>
      {failed ||
        (history.hasNextPage && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => void history.fetchNextPage()}
            disabled={history.isFetchingNextPage}
          >
            Load more
          </button>
        ))}
    </div>
  );
}
