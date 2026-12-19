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
];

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
