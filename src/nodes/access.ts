import type { Me } from "../api/me";

/**
 * Editors and admins may add nodes. This hides the Add node actions and nothing more: it is not
 * access control, the API checks the role and the owner team. [SPEC-identity-access-05]
 */
export function canAddNode(me: Me | undefined): boolean {
  return !!me && (me.roles.includes("admin") || me.roles.includes("editor"));
}

/**
 * Admins, and editors whose teams include the node's owner, may edit and delete it; false while
 * /me is unknown. This only hides the Edit and Delete actions: the API is the access control, it
 * checks the role and the owner team. [SPEC-identity-access-05]
 */
export function canEditNode(me: Me | undefined, owner: string): boolean {
  return !!me && (me.roles.includes("admin") || (me.roles.includes("editor") && me.teams.includes(owner)));
}
