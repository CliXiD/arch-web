import { useAwaitingChangeRequests } from "../api/changes";
import { buttonClass } from "../components/StatusMessage";
import { ChangeTable } from "./ChangeListPage";

/** /approvals: the submitted change requests waiting for the user's decision. [SPEC-change-management-11] */
export function ApprovalsPage() {
  const list = useAwaitingChangeRequests();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">My approvals</h2>
      {list.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading approvals…
        </p>
      ) : list.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load approvals</p>
          <button type="button" className={buttonClass} onClick={() => void list.refetch()}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-600">Nothing waiting for your decision</p>
      ) : (
        <ChangeTable items={items} list={list} />
      )}
    </div>
  );
}
