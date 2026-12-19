import { User } from "oidc-client-ts";
import { vi } from "vitest";

import type { AuthClient } from "../auth/userManager";

type Listener<T extends unknown[]> = (...args: T) => void;

/** A fake UserManager: every method is a vi.fn, and events can be emitted by the test. */
export function fakeAuthClient(initialUser: User | null = null) {
  const loaded = new Set<Listener<[User]>>();
  const renewErrors = new Set<Listener<[Error]>>();
  let current = initialUser;

  const client = {
    getUser: vi.fn(async () => current),
    signinRedirect: vi.fn(() => new Promise<void>(() => {})), // the browser leaves for Keycloak
    signinRedirectCallback: vi.fn(async () => {
      current = testUser({ returnTo: "/" });
      return current;
    }),
    signoutRedirect: vi.fn(() => new Promise<void>(() => {})),
    removeUser: vi.fn(async () => {
      current = null;
    }),
    events: {
      addUserLoaded: vi.fn((cb: Listener<[User]>) => {
        loaded.add(cb);
        return () => loaded.delete(cb);
      }),
      removeUserLoaded: vi.fn((cb: Listener<[User]>) => void loaded.delete(cb)),
      addSilentRenewError: vi.fn((cb: Listener<[Error]>) => {
        renewErrors.add(cb);
        return () => renewErrors.delete(cb);
      }),
      removeSilentRenewError: vi.fn((cb: Listener<[Error]>) => void renewErrors.delete(cb)),
    },
  };

  return {
    client: client as unknown as AuthClient & typeof client,
    emitSilentRenewError: () => renewErrors.forEach((cb) => cb(new Error("refresh failed"))),
  };
}

export function testUser(state?: unknown): User {
  return new User({
    access_token: "test-access-token",
    id_token: "test-id-token",
    refresh_token: "test-refresh-token",
    token_type: "Bearer",
    scope: "openid profile email",
    profile: { sub: "user-sub", iss: "http://localhost:8180/realms/arch", aud: "arch-web", exp: 0, iat: 0 },
    expires_at: Math.floor(Date.now() / 1000) + 300,
    userState: state,
  });
}

export const editorMe = {
  subject: "user-sub",
  name: "Editor Local",
  email: "editor@local",
  roles: ["viewer", "editor"],
  teams: ["platform"],
  actor_kind: "user",
};

export const testConfig = {
  apiBaseUrl: "http://api.test",
  oidcAuthority: "http://keycloak.test/realms/arch",
  oidcClientId: "arch-web",
};

/** A stubbed API answer: status (default 200), JSON body (none for a 204) and extra headers (e.g. ETag). */
export type Reply = { status?: number; body: unknown; headers?: Record<string, string> };

/**
 * Stubs fetch for the API: routes maps a path (`/api/v1/me`) to its reply, or to a function of the
 * request URL returning one (or a promise of one). Any other URL answers 404. Returns the mock.
 */
export function stubApi(routes: Record<string, Reply | ((url: URL, request: Request) => Reply | Promise<Reply>)>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const request = input instanceof Request ? input : new Request(String(input));
    const url = new URL(request.url);
    const route = url.origin === testConfig.apiBaseUrl ? routes[url.pathname] : undefined;
    if (!route) return new Response("not found", { status: 404 });
    const { status = 200, body, headers } = typeof route === "function" ? await route(url, request) : route;
    // A 204 has no body.
    return new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": status >= 400 ? "application/problem+json" : "application/json", ...headers },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The URLs of every request the stubbed fetch received. */
export function requestedUrls(fetchMock: ReturnType<typeof stubApi>): URL[] {
  return fetchMock.mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : String(input)));
}

/** Stubs fetch so GET /api/v1/me answers with status and body; returns the mock. */
export function stubMe(status: number, body: unknown) {
  return stubApi({ "/api/v1/me": { status, body } });
}
