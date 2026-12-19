import { useQuery } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import type { components } from "./schema";

export type Impact = components["schemas"]["Impact"];
export type ImpactEntry = components["schemas"]["ImpactEntry"];
export type ImpactEdge = components["schemas"]["ImpactEdge"];
export type ImpactNode = components["schemas"]["ImpactNode"];
/** A node's criticality; null when unset or not one of the fixed values. [SPEC-model-11] */
export type Criticality = ImpactNode["criticality"];
/** A node's lifecycle; null when unset or not one of the fixed values. [SPEC-model-11] */
export type Lifecycle = ImpactNode["lifecycle"];
export type Environment = components["schemas"]["Environment"];
export type EdgeType = components["schemas"]["EdgeType"];

/** The edge type an impact never follows, so it is never offered as a filter. */
const ownedBy = "owned_by";

export type ImpactFilters = {
  /** null is unlimited. */
  maxDepth: number | null;
  /** The edge types to follow; null when every type is selected, so the parameter is left out. */
  edgeTypes: string[] | null;
};

/**
 * GET /api/v1/impact/{environment}/{id}: the nodes that reach the node (upstream) and that it
 * reaches (downstream), both directions. [SPEC-impact-analysis-01]
 */
export function useImpact(env: string, id: string, { maxDepth, edgeTypes }: ImpactFilters) {
  const api = useApi();
  return useQuery({
    queryKey: ["impact", env, id, maxDepth, edgeTypes],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/impact/{environment}/{id}", {
        params: {
          path: { environment: env, id },
          query: { max_depth: maxDepth ?? undefined, edge_types: edgeTypes ?? undefined },
        },
        // One comma-joined edge_types parameter, as the API reads it.
        querySerializer: { array: { style: "form", explode: false } },
        signal,
      });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    retry: false,
  });
}

/** GET /api/v1/environments, ordered by sort. */
export function useEnvironments() {
  const api = useApi();
  return useQuery({
    queryKey: ["environments"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/environments", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data.items;
    },
    retry: false,
  });
}

/** The edge types of GET /api/v1/types an impact can follow: every one but owned_by, ordered by id. */
export function useEdgeTypes() {
  const api = useApi();
  return useQuery({
    queryKey: ["types"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/types", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    select: (types) => types.edge_types.filter((t) => t.id !== ownedBy),
    retry: false,
  });
}
