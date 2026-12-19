import path from "node:path";

export type User = "viewer" | "editor";

/** The saved sign-in state of a user. It holds Keycloak cookies: e2e/.auth/ is git-ignored. */
export const authFile = (user: User) => path.join(import.meta.dirname, ".auth", `${user}.json`);
