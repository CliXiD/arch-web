/** GET /api/v1/teams for the admin pages: core owns no node, platform owns 12. */
export const adminTeams = {
  items: [
    { id: "core", name: "Core banking", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
    { id: "platform", name: "Platform", created_at: "2026-01-01T00:00:00Z", node_count: 12 },
  ],
};
