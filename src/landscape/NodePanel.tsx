import { type KeyboardEvent, useEffect, useRef } from "react";
import { Link } from "react-router";

import type { GraphNode } from "../api/graph";
import { useMe } from "../api/me";
import { impactPath } from "../impact/paths";
import { canEditNode } from "../nodes/access";
import { editNodePath } from "../nodes/paths";
import type { Labels } from "./labels";
import { focusPath } from "./paths";

/** A text link with ImpactList's focus-visible outline. */
export const linkClass =
  "rounded-sm font-medium text-slate-900 underline underline-offset-2 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

const closeClass =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

/**
 * A landscape node's details beside the canvas or the list: a non-modal dialog named by the node,
 * with Focus and Impact links, then Edit for admins and editors of the owner team (display only, the
 * API is the access control) or "Owned by <team>" for everyone else. Focus moves to Close when it
 * opens or shows another node; Close, or Escape inside it, calls onClose. [SPEC-landscape-view-05], [SPEC-identity-access-05]
 */
export function NodePanel({
  node,
  env,
  labels,
  onClose,
}: {
  node: GraphNode;
  env: string;
  labels: Labels;
  onClose: () => void;
}) {
  const me = useMe();
  const close = useRef<HTMLButtonElement>(null);
  const headingId = "landscape-node-panel";

  useEffect(() => {
    close.current?.focus();
  }, [node.id]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
  };

  const fields: [string, string][] = [
    ["Id", node.id],
    ["Kind", node.kind],
    ["Type", labels.type(node.type)],
    ["Owner", labels.team(node.owner)],
    ["Tags", node.tags.length > 0 ? node.tags.join(", ") : "None"],
  ];

  return (
    <aside
      role="dialog"
      aria-labelledby={headingId}
      className="flex w-80 shrink-0 flex-col gap-4 self-start rounded-md border border-slate-200 bg-white p-4 text-slate-900"
      onKeyDown={onKeyDown}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold break-words">
          {node.name}
        </h3>
        <button ref={close} type="button" aria-label="Close details" className={closeClass} onClick={onClose}>
          Close
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {fields.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-slate-600">{term}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-4 text-sm">
        <Link to={focusPath(env, node.id)} aria-label={`Focus ${node.name}`} className={linkClass}>
          Focus
        </Link>
        <Link to={impactPath(env, node.id)} aria-label={`Impact ${node.name}`} className={linkClass}>
          Impact
        </Link>
        {canEditNode(me.data, node.owner) ? (
          <Link to={editNodePath(env, node.id)} aria-label={`Edit ${node.name}`} className={linkClass}>
            Edit
          </Link>
        ) : (
          <p className="text-slate-600">Owned by {labels.team(node.owner)}</p>
        )}
      </div>
    </aside>
  );
}
