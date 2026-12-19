import { type KeyboardEvent, useEffect, useId, useRef } from "react";

import { ApiError } from "../api/me";
import { type Edge, isStale, useDeleteEdge } from "../api/nodes";
import { secondaryButtonClass } from "../changes/ChangeRequestForm";
import { dangerButtonClass } from "./DeleteNode";

const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";

/**
 * The in-page confirmation of an edge's Delete, named by its question, which deletes with If-Match
 * of the version shown. Focus starts on Cancel; Cancel or Escape calls onClose. A 412 calls onStale.
 * [SPEC-editing-history-03], [SPEC-editing-history-05]
 */
export function DeleteEdge({
  edge,
  question,
  onClose,
  onDeleted,
  onStale,
}: {
  edge: Edge;
  question: string;
  onClose: () => void;
  onDeleted: () => void;
  onStale: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const questionId = useId();
  const remove = useDeleteEdge();

  useEffect(() => {
    cancel.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
  };

  const onConfirm = () =>
    remove.mutate(
      { env: edge.environment, uid: edge.uid, version: edge.version },
      { onSuccess: onDeleted, onError: (error) => isStale(error) && onStale() },
    );

  const forbidden = remove.error instanceof ApiError && remove.error.status === 403 ? remove.error : undefined;

  return (
    <div
      role="alertdialog"
      aria-labelledby={questionId}
      className="flex max-w-md flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-md"
      onKeyDown={onKeyDown}
    >
      <p id={questionId} className="font-medium">
        {question}
      </p>
      {forbidden && <p role="alert" className={errorClass}>{forbidden.detail ?? "You can't delete this edge"}</p>}
      {remove.isError && !forbidden && !isStale(remove.error) && (
        <p role="alert" className={errorClass}>
          Couldn&apos;t delete the edge
        </p>
      )}
      <div className="flex gap-3">
        <button type="button" className={dangerButtonClass} disabled={remove.isPending} onClick={onConfirm}>
          Delete
        </button>
        <button ref={cancel} type="button" className={secondaryButtonClass} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
