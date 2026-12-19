#!/bin/sh
# Writes the runtime config for one environment before nginx starts. [SPEC-operations-05] [SPEC-operations-06]
# - config.json: API_BASE_URL, OIDC_AUTHORITY, OIDC_CLIENT_ID as JSON (read by src/config.ts)
# - security-headers.conf: the Content-Security-Policy with the API and OIDC origins, included by nginx
# A missing or invalid variable stops the container naming it; values are never printed.
# The nginx image's docker-entrypoint.sh runs this from /docker-entrypoint.d/; POSIX sh, no jq.
set -eu

dir=${ARCH_WEB_RUNTIME_DIR:-/tmp/arch-web}

# Prints scheme://host[:port] of an http(s) URL (path, query and fragment dropped), or fails.
origin() {
  case $1 in
    http://* | https://*) ;;
    *) return 1 ;;
  esac
  scheme=${1%%://*}
  rest=${1#*://}
  host=${rest%%[/?#]*}
  # Only host and port characters, so the origin is safe inside the nginx header string.
  case $host in
    '' | *[!]A-Za-z0-9.:[-]*) return 1 ;;
  esac
  printf '%s://%s' "$scheme" "$host"
}

failed=0
for name in API_BASE_URL OIDC_AUTHORITY OIDC_CLIENT_ID; do
  eval "value=\${$name:-}"
  if [ -z "$value" ]; then
    echo "config: $name is required" >&2
    failed=1
  elif [ "$name" != OIDC_CLIENT_ID ] && ! origin "$value" >/dev/null; then
    echo "config: $name is invalid" >&2
    failed=1
  fi
done
[ "$failed" -eq 0 ] || exit 1

api_origin=$(origin "$API_BASE_URL")
oidc_origin=$(origin "$OIDC_AUTHORITY")

mkdir -p "$dir"

# JSON-encodes each value: quotes, backslashes and control characters escaped.
awk 'function enc(s,   out, i, c) {
  out = ""
  for (i = 1; i <= length(s); i++) {
    c = substr(s, i, 1)
    out = out ((c in esc) ? esc[c] : c)
  }
  return "\"" out "\""
}
BEGIN {
  for (i = 1; i < 32; i++) esc[sprintf("%c", i)] = sprintf("\\u%04x", i)
  esc["\""] = "\\\""
  esc["\\"] = "\\\\"
  printf "{\"apiBaseUrl\":%s,\"oidcAuthority\":%s,\"oidcClientId\":%s}", \
    enc(ENVIRON["API_BASE_URL"]), enc(ENVIRON["OIDC_AUTHORITY"]), enc(ENVIRON["OIDC_CLIENT_ID"])
}' >"$dir/config.json.tmp"
mv "$dir/config.json.tmp" "$dir/config.json"

csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'"
csp="$csp; connect-src 'self' $api_origin $oidc_origin; frame-src 'self' $oidc_origin; worker-src 'self'"
csp="$csp; object-src 'none'; base-uri 'self'; form-action 'self' $oidc_origin; frame-ancestors 'self'"

cat >"$dir/security-headers.conf.tmp" <<CONF
add_header Content-Security-Policy "$csp" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
CONF
mv "$dir/security-headers.conf.tmp" "$dir/security-headers.conf"
