/**
 * The focus view of node id in environment env: /nodes/<env>/<id>, each part URL-encoded.
 * [SPEC-landscape-view-05]
 */
export function focusPath(env: string, id: string): string {
  return `/nodes/${encodeURIComponent(env)}/${encodeURIComponent(id)}`;
}
