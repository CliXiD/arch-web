/** The page of node id in environment env: /nodes/<env>/<id>, each part URL-encoded. */
export function nodePath(env: string, id: string): string {
  return `/nodes/${encodeURIComponent(env)}/${encodeURIComponent(id)}`;
}

/** The edit form of node id in environment env: /nodes/<env>/<id>/edit, each part URL-encoded. */
export function editNodePath(env: string, id: string): string {
  return `${nodePath(env, id)}/edit`;
}
