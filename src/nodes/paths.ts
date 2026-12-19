/** The page of node id in environment env: /nodes/<env>/<id>, each part URL-encoded. */
export function nodePath(env: string, id: string): string {
  return `/nodes/${encodeURIComponent(env)}/${encodeURIComponent(id)}`;
}
