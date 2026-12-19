import { buttonClass } from "../components/StatusMessage";

/** A save or delete answered 412: Reload loads the newer node, or edge with its message. [SPEC-editing-history-05] */
export function StaleAlert({
  message = "Someone else changed this node since you opened it.",
  onReload,
}: {
  message?: string;
  onReload: () => void;
}) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">
      <p>{message}</p>
      <button type="button" className={buttonClass} onClick={onReload}>
        Reload
      </button>
    </div>
  );
}
