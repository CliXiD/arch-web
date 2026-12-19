import { useQuery } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import type { components } from "./schema";

export type Node = components["schemas"]["Node"];
export type Edge = components["schemas"]["Edge"];

/** The ApiError of a failed response: its status and problem type, never the body. */
function apiError(response: Response, error: unknown): ApiError {
  const problemType = (error as { type?: unknown } | undefined)?.type;
  return new ApiError(response.status, typeof problemType === "string" ? problemType : undefined);
}

/** GET /api/v1/nodes/{environment}/{id}: one node with its attributes. [SPEC-app-focus-view-01] */
export function useNode(env: string, id: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["nodes", "detail", env, id],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/nodes/{environment}/{id}", {
        params: { path: { environment: env, id } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data;
    },
    retry: false,
  });
}

/**
 * GET /api/v1/edges: every edge of env whose `direction` end is the node id, following
 * next_cursor until the last page. [SPEC-app-focus-view-04]
 */
export function useNodeEdges(env: string, id: string, direction: "from" | "to", enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ["edges", env, direction, id],
    queryFn: async ({ signal }) => {
      const edges: Edge[] = [];
      let cursor: string | undefined;
      do {
        const { data, error, response } = await api.GET("/api/v1/edges", {
          params: {
            query: {
              environment: env,
              from: direction === "from" ? id : undefined,
              to: direction === "to" ? id : undefined,
              limit: 500,
              cursor,
            },
          },
          signal,
        });
        if (!data) throw apiError(response, error);
        edges.push(...data.items);
        cursor = data.next_cursor ?? undefined;
      } while (cursor);
      return edges;
    },
    enabled,
    retry: false,
  });
}
