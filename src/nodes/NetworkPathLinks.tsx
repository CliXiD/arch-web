import { Link } from "react-router";

import type { PathElement } from "./networkPath";
import { nodePath } from "./paths";

/**
 * A calls edge's network path as an ordered list of links to each node's page, separated by "→",
 * named "Network path to <target name>"; "No network path modelled" without one.
 * [SPEC-app-focus-view-02]
 */
export function NetworkPathLinks({ env, path }: { env: string; path: PathElement[] | undefined }) {
  if (!path) return <p className="text-xs text-slate-600">No network path modelled</p>;
  return (
    <ol aria-label={`Network path to ${path[path.length - 1]?.name ?? ""}`} className="text-xs text-slate-600">
      {path.map((element, i) => (
        <li key={element.id} className="inline">
          {i > 0 && <span aria-hidden="true"> → </span>}
          <Link to={nodePath(env, element.id)} className="break-words underline hover:text-slate-900">
            {element.name}
          </Link>
        </li>
      ))}
    </ol>
  );
}
