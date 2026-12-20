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

/**
 * GET /api/v1/history for the audit page, first page: an editor's node update with a diff, a
 * service account's edge create and an admin's team delete, with a next_cursor.
 */
export const auditPage1 = {
  items: [
    {
      id: 812,
      at: "2026-12-19T10:04:05.123Z",
      actor: "8d0c6d4e-user",
      actor_name: "editor",
      actor_kind: "user",
      source: "ui",
      entity: "node",
      entity_key: "prod/payments-api",
      action: "update",
      before: { environment: "prod", id: "payments-api", name: "Payments", description: "", version: 1 },
      after: { environment: "prod", id: "payments-api", name: "Payments API", description: "", version: 2 },
    },
    {
      id: 811,
      at: "2026-12-19T09:00:00Z",
      actor: "arch-ci-platform",
      actor_name: "arch-ci-platform",
      actor_kind: "service",
      source: "api",
      entity: "edge",
      entity_key: "0b0f8c4e-5a0f-4a37-9d35-9b2f1f6f0c11",
      action: "create",
      before: null,
      after: {
        uid: "0b0f8c4e-5a0f-4a37-9d35-9b2f1f6f0c11",
        environment: "prod",
        type: "calls",
        from: "payments-api",
        to: "ledger",
      },
    },
    {
      id: 810,
      at: "2026-12-18T16:30:00Z",
      actor: "1a2b3c4d-admin",
      actor_name: "admin",
      actor_kind: "user",
      source: "ui",
      entity: "team",
      entity_key: "core",
      action: "delete",
      before: { id: "core", name: "Core banking" },
      after: null,
    },
  ],
  next_cursor: "cursor-2",
};

/** The second and last page after auditPage1: a CR created by the editor. */
export const auditPage2 = {
  items: [
    {
      id: 700,
      at: "2026-12-10T08:00:00Z",
      actor: "8d0c6d4e-user",
      actor_name: "editor",
      actor_kind: "user",
      source: "ui",
      entity: "change_request",
      entity_key: "7",
      action: "create",
      before: null,
      after: { id: 7, title: "Upgrade the ledger" },
    },
  ],
  next_cursor: null,
};
