import type { Me } from "../api/me";

/**
 * Admins see the admin pages; false while /me is unknown. This hides the pages and the Admin link
 * and nothing more: it is not access control, the API checks the role on every admin write.
 * [SPEC-admin-07], [SPEC-identity-access-05]
 */
export function isAdmin(me: Me | undefined): boolean {
  return !!me && me.roles.includes("admin");
}
