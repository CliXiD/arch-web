import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";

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
/** The network path of one of the node's outgoing calls edges. [SPEC-app-focus-view-02] */
export type NeighbourhoodPath = components["schemas"]["NeighbourhoodPath"];
export type EdgeCreate = components["schemas"]["EdgeCreate"];
export type EdgePatch = components["schemas"]["EdgePatch"];

/** The ApiError of a failed response: its status and problem type, never the body. */
export function apiError(response: Response, error: unknown): ApiError {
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

/** The If-Match of a node's or an edge's version: quoted, as arch-api writes the ETag. [SPEC-editing-history-05] */
const ifMatch = (version: number) => `"${version}"`;

/** True for a write's 412: someone else changed the node or edge since its version was loaded. [SPEC-editing-history-05] */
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

/** The edge search's merged results: at most 20 nodes of the kinds, by name then id. */
export type EdgeTargetSearch = { data: Node[] | undefined; isPending: boolean; isError: boolean };

function mergeTargets(results: UseQueryResult<Node[]>[]): EdgeTargetSearch {
  if (results.some((r) => r.isError)) return { data: undefined, isPending: false, isError: true };
  if (results.some((r) => r.isPending)) return { data: undefined, isPending: true, isError: false };
  const byId = new Map<string, Node>();
  for (const r of results) for (const n of r.data ?? []) if (!byId.has(n.id)) byId.set(n.id, n);
  const data = [...byId.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, 20);
  return { data, isPending: false, isError: false };
}

/**
 * GET /api/v1/nodes?environment=&kind=&q=&limit=20 once per kind: the nodes an edge of the
 * environment may point to, merged, without duplicates or other kinds. It runs only for a non-empty
 * q and kinds. [SPEC-model-04], [SPEC-model-07]
 */
export function useEdgeTargetSearch(environment: string, kinds: Node["kind"][], q: string): EdgeTargetSearch {
  const api = useApi();
  const enabled = q.trim() !== "" && kinds.length > 0;
  return useQueries({
    queries: kinds.map((kind) => ({
      queryKey: ["nodes", "search", environment, kind, q],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { data, error, response } = await api.GET("/api/v1/nodes", {
          params: { query: { environment, kind, q, limit: 20 } },
          signal,
        });
        if (!data) throw apiError(response, error);
        return data.items.filter((n) => n.environment === environment && kinds.includes(n.kind));
      },
      enabled,
      retry: false,
    })),
    combine: mergeTargets,
  });
}

/**
 * Refreshes what an edge write in env changes: both edge lists of either end, the landscape graph,
 * the focus graphs and the History tabs.
 */
function invalidateEdgeWrite(queryClient: QueryClient, env: string) {
  void queryClient.invalidateQueries({ queryKey: ["edges", env] });
  void queryClient.invalidateQueries({ queryKey: ["graph", env] });
  void queryClient.invalidateQueries({ queryKey: ["nodes", "neighbourhood", env] });
  void queryClient.invalidateQueries({ queryKey: ["history", env] });
}

/** POST /api/v1/edges: creates an edge. [SPEC-editing-history-03] */
export function useCreateEdge() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: EdgeCreate) => {
      const { data, error, response } = await api.POST("/api/v1/edges", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSuccess: (edge) => invalidateEdgeWrite(queryClient, edge.environment),
  });
}

/**
 * PATCH /api/v1/edges/{uid} with If-Match of the version the edit started from; the body's
 * attributes replace every attribute. [SPEC-editing-history-03], [SPEC-editing-history-05]
 */
export function useUpdateEdge() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ uid, version, body }: { env: string; uid: string; version: number; body: EdgePatch }) => {
      const { data, error, response } = await api.PATCH("/api/v1/edges/{uid}", {
        params: { path: { uid }, header: { "If-Match": ifMatch(version) } },
        body,
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSuccess: (_, { env }) => invalidateEdgeWrite(queryClient, env),
  });
}

/** DELETE /api/v1/edges/{uid} with If-Match of the version shown. [SPEC-editing-history-03], -05 */
export function useDeleteEdge() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ uid, version }: { env: string; uid: string; version: number }) => {
      const { error, response } = await api.DELETE("/api/v1/edges/{uid}", {
        params: { path: { uid }, header: { "If-Match": ifMatch(version) } },
      });
      if (!response.ok) throw problemError(response, error);
    },
    onSuccess: (_, { env }) => invalidateEdgeWrite(queryClient, env),
  });
}
