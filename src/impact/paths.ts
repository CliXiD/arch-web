/** The impact view of node id in environment env: /impact/<env>/<id>, each part URL-encoded. */
export function impactPath(env: string, id: string): string {
  return `/impact/${encodeURIComponent(env)}/${encodeURIComponent(id)}`;
}
