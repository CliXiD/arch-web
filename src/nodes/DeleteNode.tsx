import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { ApiError } from "../api/me";
import { isStale, type Node, useDeleteNode, useNodeEdges } from "../api/nodes";
import { secondaryButtonClass } from "../changes/ChangeRequestForm";
import { buttonClass } from "../components/StatusMessage";

const dangerButtonClass =
  "rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50";

const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";

/**
 * Delete and its in-page confirmation, which states how many edges go with the node (distinct edge
 * uids, in and out) and deletes with If-Match of the version shown. On success it opens the
 * landscape of the node's environment with `{ deleted: <name> }` as router state; a 412 closes the
 * confirmation and calls onStale. The header it sits in must be `relative`: below sm the
 * confirmation spans that header. [SPEC-editing-history-04], [SPEC-editing-history-05]
 */
export function DeleteNode({ node, onStale }: { node: Node; onStale: () => void }) {
  const { environment: env, id } = node;
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const questionId = useId();
  const outgoing = useNodeEdges(env, id, "from", open);
  const incoming = useNodeEdges(env, id, "to", open);
  const remove = useDeleteNode();
  const navigate = useNavigate();

  useEffect(() => {
    if (open) cancel.current?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    remove.reset();
    opener.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };

  const onConfirm = () =>
    remove.mutate(
      { env, id, version: node.version },
      {
        onSuccess: () => void navigate(`/?env=${encodeURIComponent(env)}`, { state: { deleted: node.name } }),
        onError: (error) => {
          if (!isStale(error)) return;
          close();
          onStale();
        },
      },
    );

  const failed = outgoing.isError || incoming.isError;
  const count =
    outgoing.data && incoming.data ? new Set([...outgoing.data, ...incoming.data].map((e) => e.uid)).size : undefined;
  const forbidden = remove.error instanceof ApiError && remove.error.status === 403 ? remove.error : undefined;

  return (
    // Below sm the confirmation spans the nearest positioned ancestor (the page header), so it
    // stays on screen wherever the button wraps; from sm up it hangs under the button's right edge.
    <div className="sm:relative">
      <button ref={opener} type="button" className={dangerButtonClass} onClick={() => setOpen(true)}>
        Delete
      </button>
      {open && (
        <div
          role="alertdialog"
          aria-labelledby={questionId}
          className="absolute inset-x-0 top-full z-10 mt-2 flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-md sm:left-auto sm:w-80"
          onKeyDown={onKeyDown}
        >
          <p id={questionId} className="font-medium">
            Delete {node.name}?
            {count !== undefined && ` This also removes ${count} ${count === 1 ? "edge" : "edges"}.`}
          </p>
          {failed ? (
            <div role="alert" className="flex items-center gap-3">
              <p>Couldn&apos;t count the edges</p>
              <button
                type="button"
                className={buttonClass}
                onClick={() => {
                  if (outgoing.isError) void outgoing.refetch();
                  if (incoming.isError) void incoming.refetch();
                }}
              >
                Try again
              </button>
            </div>
          ) : (
            count === undefined && (
              <p role="status" className="text-slate-600">
                Counting edges…
              </p>
            )
          )}
          {forbidden && <p role="alert" className={errorClass}>{forbidden.detail ?? "You can't delete this node"}</p>}
          {remove.isError && !forbidden && !isStale(remove.error) && (
            <p role="alert" className={errorClass}>
              Couldn&apos;t delete the node
            </p>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              className={dangerButtonClass}
              disabled={count === undefined || failed || remove.isPending}
              onClick={onConfirm}
            >
              Delete
            </button>
            <button ref={cancel} type="button" className={secondaryButtonClass} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
