import type { Me } from "../api/me";

/**
 * Editors and admins may add nodes. This hides the Add node actions and nothing more: it is not
 * access control, the API checks the role and the owner team. [SPEC-identity-access-05]
 */
export function canAddNode(me: Me | undefined): boolean {
  return !!me && (me.roles.includes("admin") || me.roles.includes("editor"));
}
