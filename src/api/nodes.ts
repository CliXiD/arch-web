import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import type { components } from "./schema";

export type Node = components["schemas"]["Node"];
export type Edge = components["schemas"]["Edge"];
/** One change_log entry of a node or one of its edges. [SPEC-editing-history-07] */
export type Change = components["schemas"]["Change"];
export type NodeCreate = components["schemas"]["NodeCreate"];

/** The ApiError of a failed response: its status and problem type, never the body. */
function apiError(response: Response, error: unknown): ApiError {
  const problemType = (error as { type?: unknown } | undefined)?.type;
  return new ApiError(response.status, typeof problemType === "string" ? problemType : undefined);
}

type Problem = { type?: unknown; detail?: unknown; errors?: components["schemas"]["ErrorDetail"][] | null } | undefined;

/**
 * The ApiError of a failed write: its status, problem type, detail, and each error's location and
 * message. An error's value is dropped, so it can never be shown or logged. [NFR-001]
 */
function problemError(response: Response, error: unknown): ApiError {
  const problem = error as Problem;
  return new ApiError(
    response.status,
    typeof problem?.type === "string" ? problem.type : undefined,
    Array.isArray(problem?.errors) ? problem.errors.map(({ location, message }) => ({ location, message })) : [],
    typeof problem?.detail === "string" ? problem.detail : undefined,
  );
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

/**
 * GET /api/v1/history?entity=node: pages of 50 change entries of the node and its edges, newest
 * first, following next_cursor. [SPEC-editing-history-07]
 */
export function useNodeHistory(env: string, id: string, enabled: boolean) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: ["history", env, id],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error, response } = await api.GET("/api/v1/history", {
        params: { query: { entity: "node", environment: env, id, limit: 50, cursor: pageParam } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    retry: false,
  });
}

/**
 * POST /api/v1/nodes: creates a node. On success it fills the node's detail cache and refreshes its
 * environment's graph. [SPEC-editing-history-01]
 */
export function useCreateNode() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NodeCreate) => {
      const { data, error, response } = await api.POST("/api/v1/nodes", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSuccess: (node) => {
      queryClient.setQueryData(["nodes", "detail", node.environment, node.id], node);
      void queryClient.invalidateQueries({ queryKey: ["graph", node.environment] });
    },
  });
}
