import { Link, Outlet, useLocation } from "react-router";

import { ApiError, isAuthUnavailable, useMe } from "../api/me";
import { useAuth } from "../auth/context";
import { isCurrent, navEntries, visibleEntries } from "./nav";
import { buttonClass, SignInUnavailable, StatusMessage } from "./StatusMessage";
import { UserMenu } from "./UserMenu";

const navLinkClass =
  "rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
// The current entry is bold and underlined, not only darker.
const currentNavLinkClass = "font-semibold text-slate-900 underline decoration-2 underline-offset-4";

/** The Main navigation: the entries the user's roles show, the current one marked. */
function MainNav({ roles }: { roles: string[] }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1">
        {visibleEntries(navEntries, roles).map((entry) => {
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
  );
}

/**
 * The app shell: header with the Main navigation and the user menu from /api/v1/me, and the current
 * route in the main content.
 */
export function Shell() {
  const { signOut } = useAuth();
  const me = useMe();
  const onSignOut = () => void signOut();

  if (me.error instanceof ApiError && me.error.status === 403) {
    return (
      <StatusMessage role="alert">
        <p>You don&apos;t have access to Architecture E2E; ask an admin</p>
        <button type="button" className={buttonClass} onClick={onSignOut}>
          Sign out
        </button>
      </StatusMessage>
    );
  }

  if (isAuthUnavailable(me.error)) {
    return <SignInUnavailable onRetry={() => void me.refetch()} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 print:hidden">
        <div className="flex items-center gap-6">
          <h1 className="text-lg font-semibold">
            <Link
              to="/"
              className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Architecture E2E
            </Link>
          </h1>
          {/* While /me is pending or failed, only entries without roles show. */}
          <MainNav roles={me.data?.roles ?? []} />
        </div>
        {me.isPending ? (
          <p role="status" className="text-sm text-slate-600">
            Loading…
          </p>
        ) : me.isError ? (
          <div role="alert" className="flex items-center gap-3 text-sm">
            <p>Couldn&apos;t load your profile</p>
            <button type="button" className={buttonClass} onClick={() => void me.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <UserMenu me={me.data} onSignOut={onSignOut} />
        )}
      </header>
      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}
