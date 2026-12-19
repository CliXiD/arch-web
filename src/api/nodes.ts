import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import type { components } from "./schema";

export type Node = components["schemas"]["Node"];
export type Edge = components["schemas"]["Edge"];
/** One change_log entry of a node or one of its edges. [SPEC-editing-history-07] */
export type Change = components["schemas"]["Change"];
export type NodeCreate = components["schemas"]["NodeCreate"];
export type NodePatch = components["schemas"]["NodePatch"];
/** A node and the nodes and edges within 1 to 3 hops of it. [SPEC-app-focus-view-01] */
export type Neighbourhood = components["schemas"]["Neighbourhood"];
export type NeighbourhoodNode = components["schemas"]["NeighbourhoodNode"];

/** The ApiError of a failed response: its status and problem type, never the body. */
function apiError(response: Response, error: unknown): ApiError {
  const problemType = (error as { type?: unknown } | undefined)?.type;
  return new ApiError(response.status, typeof problemType === "string" ? problemType : undefined);
}

type Problem =
  | { type?: unknown; detail?: unknown; count?: unknown; errors?: components["schemas"]["ErrorDetail"][] | null }
  | undefined;

/**
 * The ApiError of a failed write: its status, problem type, detail, an in-use problem's count, and
 * each error's location and message. An error's value is dropped, so it can never be shown or
 * logged. [NFR-001]
 */
export function problemError(response: Response, error: unknown): ApiError {
  const problem = error as Problem;
  return new ApiError(
    response.status,
    typeof problem?.type === "string" ? problem.type : undefined,
    Array.isArray(problem?.errors) ? problem.errors.map(({ location, message }) => ({ location, message })) : [],
    typeof problem?.detail === "string" ? problem.detail : undefined,
    typeof problem?.count === "number" ? problem.count : undefined,
  );
}

/** The If-Match of a node's version: quoted, as arch-api writes the ETag. [SPEC-editing-history-05] */
const ifMatch = (version: number) => `"${version}"`;

/** True for a write's 412: someone else changed the node since its version was loaded. [SPEC-editing-history-05] */
export function isStale(error: unknown): boolean {
  return error instanceof ApiError && error.status === 412;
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
 * GET /api/v1/nodes/{environment}/{id}/neighbourhood: the node, every node within depth hops of it
 * in either direction and the edges among them, for the focus graph. [SPEC-app-focus-view-01]
 */
export function useNeighbourhood(env: string, id: string, depth: number, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: ["nodes", "neighbourhood", env, id, depth],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/nodes/{environment}/{id}/neighbourhood", {
        params: { path: { environment: env, id }, query: { depth } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data;
    },
    enabled,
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

/**
 * PATCH /api/v1/nodes/{environment}/{id} with If-Match of the version the edit started from. On
 * success it fills the node's detail cache and refreshes its environment's graph and its history.
 * [SPEC-editing-history-02], [SPEC-editing-history-05]
 */
export function useUpdateNode() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ env, id, version, body }: { env: string; id: string; version: number; body: NodePatch }) => {
      const { data, error, response } = await api.PATCH("/api/v1/nodes/{environment}/{id}", {
        params: { path: { environment: env, id }, header: { "If-Match": ifMatch(version) } },
        body,
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSuccess: (node, { env, id }) => {
      queryClient.setQueryData(["nodes", "detail", env, id], node);
      void queryClient.invalidateQueries({ queryKey: ["graph", env] });
      void queryClient.invalidateQueries({ queryKey: ["history", env, id] });
    },
  });
}

/**
 * DELETE /api/v1/nodes/{environment}/{id} with If-Match of the version shown. On success it drops
 * the node's detail and refreshes its environment's graph and edges and its history.
 * [SPEC-editing-history-04], [SPEC-editing-history-05]
 */
export function useDeleteNode() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ env, id, version }: { env: string; id: string; version: number }) => {
      const { error, response } = await api.DELETE("/api/v1/nodes/{environment}/{id}", {
        params: { path: { environment: env, id }, header: { "If-Match": ifMatch(version) } },
      });
      if (!response.ok) throw problemError(response, error);
    },
    onSuccess: (_, { env, id }) => {
      queryClient.removeQueries({ queryKey: ["nodes", "detail", env, id], exact: true });
      void queryClient.invalidateQueries({ queryKey: ["graph", env] });
      void queryClient.invalidateQueries({ queryKey: ["edges", env] });
      void queryClient.invalidateQueries({ queryKey: ["history", env, id] });
    },
  });
}
