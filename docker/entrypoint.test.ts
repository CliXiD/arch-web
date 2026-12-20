import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "entrypoint.d", "40-arch-config.sh");

const valid = {
  API_BASE_URL: "http://localhost:8080",
  OIDC_AUTHORITY: "http://localhost:8180/realms/arch",
  OIDC_CLIENT_ID: "arch-web",
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "arch-web-runtime-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

// Runs the container's config script with only PATH, the output dir and the given variables.
function run(vars: Partial<Record<keyof typeof valid, string>>) {
  const res = spawnSync("sh", [script], {
    env: { PATH: process.env.PATH, ARCH_WEB_RUNTIME_DIR: dir, ...vars },
    encoding: "utf8",
  });
  return { status: res.status, stderr: res.stderr };
}

const configJson = () => readFileSync(join(dir, "config.json"), "utf8");
const headers = () => readFileSync(join(dir, "security-headers.conf"), "utf8");

describe("40-arch-config.sh", () => {
  it("writes config.json with the three keys", () => {
    expect(run(valid).status).toBe(0);
    expect(configJson()).toBe(
      '{"apiBaseUrl":"http://localhost:8080","oidcAuthority":"http://localhost:8180/realms/arch","oidcClientId":"arch-web"}',
    );
  });

  it("JSON-encodes quotes, backslashes and control characters", () => {
    const apiBaseUrl = 'http://x/"a\\b';
    const oidcClientId = "web\tid\nnext";
    expect(run({ ...valid, API_BASE_URL: apiBaseUrl, OIDC_CLIENT_ID: oidcClientId }).status).toBe(0);
    expect(JSON.parse(configJson())).toEqual({ apiBaseUrl, oidcAuthority: valid.OIDC_AUTHORITY, oidcClientId });
  });

  it("writes the CSP with the API and OIDC origins, without the realm path", () => {
    expect(run(valid).status).toBe(0);
    const conf = headers();
    expect(conf).toContain(
      `add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' http://localhost:8080 http://localhost:8180; frame-src 'self' http://localhost:8180; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' http://localhost:8180; frame-ancestors 'self'" always;`,
    );
    expect(conf).toContain('add_header X-Content-Type-Options "nosniff" always;');
    expect(conf).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;');
    expect(conf).not.toContain("/realms/arch");
  });

  it("drops the query and fragment from an origin", () => {
    expect(run({ ...valid, API_BASE_URL: "https://api.example:8443?x=1", OIDC_AUTHORITY: "https://sso.example#a" }).status).toBe(0);
    expect(headers()).toContain("connect-src 'self' https://api.example:8443 https://sso.example;");
  });

  it.each(Object.keys(valid) as (keyof typeof valid)[])("stops naming %s when it is missing or empty", (name) => {
    for (const value of [undefined, ""]) {
      const res = run({ ...valid, [name]: value });
      expect(res.status).not.toBe(0);
      expect(res.stderr).toBe(`config: ${name} is required\n`);
      expect(existsSync(join(dir, "config.json"))).toBe(false);
      expect(existsSync(join(dir, "security-headers.conf"))).toBe(false);
    }
  });

  it("lists every missing variable without printing a value", () => {
    const res = run({ API_BASE_URL: valid.API_BASE_URL });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toBe("config: OIDC_AUTHORITY is required\nconfig: OIDC_CLIENT_ID is required\n");
  });

  it.each([
    ["API_BASE_URL", "localhost:8080"],
    ["OIDC_AUTHORITY", "ftp://localhost:8180/realms/arch"],
    ["API_BASE_URL", 'http://evil" always;/x'],
    ["OIDC_AUTHORITY", "http:///realms/arch"],
  ] as const)("stops when %s is not an http(s) URL (%s)", (name, value) => {
    const res = run({ ...valid, [name]: value });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toBe(`config: ${name} is invalid\n`);
    expect(res.stderr).not.toContain(value);
    expect(existsSync(join(dir, "config.json"))).toBe(false);
  });
});
