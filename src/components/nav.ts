/** One link of the header's Main navigation. */
export type NavEntry = {
  label: string;
  to: string;
  /** The paths that make the entry current: exact paths, or prefixes written as `/path/*`. */
  match: string[];
  /** Shown only to users with at least one of these roles; every user sees an entry without roles. */
  roles?: string[];
};

/** The Main navigation, in order. Later features add their entries here. */
export const navEntries: NavEntry[] = [
  { label: "Landscape", to: "/", match: ["/", "/landscape"] },
  { label: "Change requests", to: "/changes", match: ["/changes/*"] },
  // Editors (admins included) and cab members decide on change requests. [SPEC-change-management-11]
  { label: "Approvals", to: "/approvals", match: ["/approvals"], roles: ["editor", "cab"] },
  { label: "Admin", to: "/admin/teams", match: ["/admin/*"], roles: ["admin"] },
];

export const navLinkClass =
  "rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";
// The current entry is bold and underlined, not only darker.
export const currentNavLinkClass = "font-semibold text-slate-900 underline decoration-2 underline-offset-4";

/**
 * The entries a user with these roles sees. This hides links and nothing more: it is not access
 * control.
 */
export function visibleEntries(entries: NavEntry[], roles: string[]): NavEntry[] {
  return entries.filter((e) => !e.roles || e.roles.some((r) => roles.includes(r)));
}

/** Whether the entry is the current page at pathname. */
export function isCurrent(entry: NavEntry, pathname: string): boolean {
  return entry.match.some((m) =>
    m.endsWith("/*") ? pathname === m.slice(0, -2) || pathname.startsWith(m.slice(0, -1)) : pathname === m,
  );
}
