import { Link, Outlet, useLocation } from "react-router";

import { useMe } from "../api/me";
import { currentNavLinkClass, isCurrent, type NavEntry, navLinkClass } from "../components/nav";
import { isAdmin } from "./access";

/** The admin pages, in order. Later admin pages add their entries here. */
const adminEntries: NavEntry[] = [
  { label: "Teams", to: "/admin/teams", match: ["/admin/teams"] },
  { label: "Environments", to: "/admin/environments", match: ["/admin/environments"] },
  { label: "Types", to: "/admin/types", match: ["/admin/types"] },
  { label: "Audit", to: "/admin/audit", match: ["/admin/audit"] },
];

/**
 * /admin/*: the admin role guard, then the Admin sub-navigation and the admin page. A user without
 * the admin role (or whose /me failed) gets "You need the admin role" on every admin path, known or
 * not. [SPEC-admin-07]
 */
export function AdminLayout() {
  const me = useMe();
  const { pathname } = useLocation();

  if (me.isPending) {
    return (
      <p role="status" className="text-sm text-slate-600">
        Loading…
      </p>
    );
  }
  if (!isAdmin(me.data)) return <p role="alert">You need the admin role</p>;

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Admin">
        <ul className="flex items-center gap-1">
          {adminEntries.map((entry) => {
            const current = isCurrent(entry, pathname);
            return (
              <li key={entry.to}>
                <Link
                  to={entry.to}
                  aria-current={current ? "page" : undefined}
                  className={current ? `${navLinkClass} ${currentNavLinkClass}` : navLinkClass}
                >
                  {entry.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
