import { useQuery } from "@tanstack/react-query";

import { useApi } from "./client";
import { useEnvironments } from "./impact";
import { ApiError } from "./me";
import type { components } from "./schema";

export type Graph = components["schemas"]["Graph"];
export type GraphNode = components["schemas"]["GraphNode"];
export type GraphEdge = components["schemas"]["GraphEdge"];
export type NodeType = components["schemas"]["NodeType"];
export type Team = components["schemas"]["Team"];

/**
 * GET /api/v1/graph?environment=: every node and edge of one environment. [SPEC-landscape-view-01]
 * It runs only once env is one of GET /api/v1/environments.
 */
export function useGraph(env: string) {
  const api = useApi();
  const environments = useEnvironments();
  const known = environments.data?.some((e) => e.id === env) ?? false;
  return useQuery({
    queryKey: ["graph", env],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/graph", {
        params: { query: { environment: env } },
        signal,
      });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    enabled: known,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

/** The node types of GET /api/v1/types; shares the cache with useEdgeTypes. */
export function useNodeTypes() {
  const api = useApi();
  return useQuery({
    queryKey: ["types"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/types", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    select: (types) => types.node_types,
    retry: false,
  });
}

/**
 * Every edge type of GET /api/v1/types, owned_by included, for editing edges; shares the cache with
 * useNodeTypes and useEdgeTypes.
 */
export function useAllEdgeTypes() {
  const api = useApi();
  return useQuery({
    queryKey: ["types"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/types", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    select: (types) => types.edge_types,
    retry: false,
  });
}

/** GET /api/v1/teams. */
export function useTeams() {
  const api = useApi();
  return useQuery({
    queryKey: ["teams"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/teams", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data.items;
    },
    retry: false,
  });
}
