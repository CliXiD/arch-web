/** GET /api/v1/teams for the admin pages: core owns no node, platform owns 12. */
export const adminTeams = {
  items: [
    { id: "core", name: "Core banking", created_at: "2026-01-01T00:00:00Z", node_count: 0 },
    { id: "platform", name: "Platform", created_at: "2026-01-01T00:00:00Z", node_count: 12 },
  ],
};

const lifecycle = { type: "string", enum: ["planned", "active", "deprecated", "retired"] };
const criticality = { type: "string", enum: ["critical", "high", "medium", "low"] };

/** The built-in calls edge type's schema: a string enum and a number range. */
export const callsSchema = {
  type: "object",
  properties: {
    protocol: { type: "string", enum: ["http", "https", "grpc", "tcp", "amqp", "kafka", "postgres", "otlp", "other"] },
    port: { type: "number", minimum: 1, maximum: 65535 },
    path: { type: "string" },
  },
};

/**
 * GET /api/v1/types for the admin pages: built-in service, database and vpc, custom cache (no
 * attributes); built-in calls and custom mirrors_to.
 */
export const adminTypes = {
  node_types: [
    {
      id: "service",
      kind: "application",
      name: "Service",
      builtin: true,
      attributes_schema: { type: "object", properties: { lifecycle, criticality } },
    },
    {
      id: "database",
      kind: "infrastructure",
      name: "Database",
      builtin: true,
      attributes_schema: { type: "object", properties: { lifecycle, engine: { type: "string" } }, required: ["engine"] },
    },
    { id: "cache", kind: "infrastructure", name: "Cache", builtin: false, attributes_schema: { type: "object", properties: {} } },
    { id: "vpc", kind: "network", name: "VPC", builtin: true, attributes_schema: { type: "object", properties: {} } },
  ],
  edge_types: [
    {
      id: "mirrors_to",
      name: "Mirrors to",
      builtin: false,
      attributes_schema: { type: "object", properties: {} },
      allowed: [{ from: "infrastructure", to: "infrastructure" }],
    },
    {
      id: "calls",
      name: "Calls",
      builtin: true,
      attributes_schema: callsSchema,
      allowed: [
        { from: "application", to: "application" },
        { from: "application", to: "external" },
      ],
    },
  ],
};
