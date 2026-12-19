/**
 * The impact view of node id in environment env: /impact/<env>/<id>, each part URL-encoded, with
 * ?cr=<cr> when a CR reference is given, so it is kept from one impact to the next.
 */
export function impactPath(env: string, id: string, cr?: string): string {
  const path = `/impact/${encodeURIComponent(env)}/${encodeURIComponent(id)}`;
  return cr ? `${path}?cr=${encodeURIComponent(cr)}` : path;
}
