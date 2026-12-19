import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import type { components } from "./schema";

export type ChangeRequest = components["schemas"]["ChangeRequest"];
export type ChangeRequestDetail = components["schemas"]["ChangeRequestDetail"];
export type ChangeRequestCreate = components["schemas"]["ChangeRequestCreate"];
export type ChangeRequestPatch = components["schemas"]["ChangeRequestPatch"];
export type CRSnapshot = components["schemas"]["CRSnapshot"];
export type SnapshotEntry = components["schemas"]["SnapshotEntry"];
export type CRStatus = ChangeRequest["status"];
/** The body of POST /change-requests/{id}/transitions. [SPEC-change-management-02] */
export type ChangeRequestTransition = components["schemas"]["ChangeRequestTransition"];
/** The moves it accepts: submit, withdraw, cancel, mark implemented or failed, and close. */
export type CRTransition = ChangeRequestTransition["to"];
/** One status change of a CR, oldest first in its timeline. [SPEC-change-management-10] */
export type CRTimelineEntry = components["schemas"]["CRTimelineEntry"];
export type Node = components["schemas"]["Node"];
/** A required approver of a submitted CR with its current decision. [SPEC-change-management-07] */
export type RequiredApproval = components["schemas"]["RequiredApproval"];
export type ApprovalStatus = RequiredApproval["status"];
/** A condition of a current decision, with who set it. [SPEC-change-management-10] */
export type CRCondition = components["schemas"]["CRCondition"];
/** The body of POST /change-requests/{id}/decisions. [SPEC-change-management-08] */
export type ChangeRequestDecision = components["schemas"]["ChangeRequestDecision"];
export type Decision = ChangeRequestDecision["decision"];

/** Every status, in the order of [SPEC-change-management-02]. */
export const crStatuses: CRStatus[] = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "implemented",
  "failed",
  "closed",
  "cancelled",
];

type Problem = { type?: string; errors?: components["schemas"]["ErrorDetail"][] | null } | undefined;

/** The ApiError of a failed response, with the problem's type and errors[]. */
function apiError(response: Response, error: unknown): ApiError {
  const problem = error as Problem;
  return new ApiError(
    response.status,
    typeof problem?.type === "string" ? problem.type : undefined,
    Array.isArray(problem?.errors) ? problem.errors : [],
  );
}

/** A change request with the ETag of the response that returned it, sent back as If-Match. */
export type ChangeRequestState = { cr: ChangeRequestDetail; etag: string };

export type ChangeRequestFilters = {
  status: CRStatus | null;
  environment: string | null;
  team: string | null;
};

const crKey = ["change-requests"] as const;
const detailKey = (id: number) => [...crKey, "detail", id] as const;

/**
 * GET /api/v1/change-requests: pages of change requests, newest planned start first, following
 * next_cursor. [SPEC-change-management-11]
 */
export function useChangeRequests(filters: ChangeRequestFilters) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...crKey, "list", filters],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error, response } = await api.GET("/api/v1/change-requests", {
        params: {
          query: {
            status: filters.status ?? undefined,
            environment: filters.environment ?? undefined,
            team: filters.team ?? undefined,
            cursor: pageParam,
          },
        },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    retry: false,
  });
}

/**
 * GET /api/v1/change-requests/{id}: one change request with its latest snapshot, and its ETag.
 * enabled is false for an id that can't exist.
 */
export function useChangeRequest(id: number, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: detailKey(id),
    queryFn: async ({ signal }): Promise<ChangeRequestState> => {
      const { data, error, response } = await api.GET("/api/v1/change-requests/{id}", {
        params: { path: { id } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return { cr: data, etag: response.headers.get("ETag") ?? "" };
    },
    enabled,
    retry: false,
  });
}

/**
 * GET /api/v1/change-requests?awaiting=me: pages of the submitted CRs waiting for the user's
 * decision, as the CAB or as one of their teams. Under the list key, so every write refreshes it.
 * [SPEC-change-management-11]
 */
export function useAwaitingChangeRequests() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...crKey, "list", { awaiting: "me" }],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error, response } = await api.GET("/api/v1/change-requests", {
        params: { query: { awaiting: "me", cursor: pageParam } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    retry: false,
  });
}

/** GET /api/v1/teams, ordered by id. */
export function useTeams() {
  const api = useApi();
  return useQuery({
    queryKey: ["teams"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/teams", { signal });
      if (!data) throw apiError(response, error);
      return data.items;
    },
    retry: false,
  });
}

/** The target picker's search: up to 20 nodes of the environment whose id or name holds q. */
export function useNodeSearch(environment: string, q: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["nodes", "search", environment, q],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/nodes", {
        params: { query: { environment, q, limit: 20 } },
        signal,
      });
      if (!data) throw apiError(response, error);
      return data.items;
    },
    enabled: environment !== "" && q.trim() !== "",
    retry: false,
  });
}

/**
 * GET /api/v1/nodes/{environment}/{id} for each target: its current name and owner. A 404 means
 * the target was deleted (node null).
 */
export function useTargetNodes(environment: string, ids: string[]) {
  const api = useApi();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ["nodes", "one", environment, id],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Node | null> => {
        const { data, error, response } = await api.GET("/api/v1/nodes/{environment}/{id}", {
          params: { path: { environment, id } },
          signal,
        });
        if (response.status === 404) return null;
        if (!data) throw apiError(response, error);
        return data;
      },
      retry: false,
    })),
  });
}

/** Stores a write's answer as the detail and refreshes every list. */
function useStoreChangeRequest() {
  const queryClient = useQueryClient();
  return (state: ChangeRequestState) => {
    queryClient.setQueryData(detailKey(state.cr.id), state);
    void queryClient.invalidateQueries({ queryKey: [...crKey, "list"] });
  };
}

/** POST /api/v1/change-requests: creates a draft. */
export function useCreateChangeRequest() {
  const api = useApi();
  const store = useStoreChangeRequest();
  return useMutation({
    mutationFn: async (body: ChangeRequestCreate): Promise<ChangeRequestState> => {
      const { data, error, response } = await api.POST("/api/v1/change-requests", { body });
      if (!data) throw apiError(response, error);
      return { cr: data, etag: response.headers.get("ETag") ?? "" };
    },
    onSuccess: store,
  });
}

/** PATCH /api/v1/change-requests/{id} with If-Match: edits a draft. */
export function useUpdateChangeRequest(id: number) {
  const api = useApi();
  const store = useStoreChangeRequest();
  return useMutation({
    mutationFn: async ({ etag, body }: { etag: string; body: ChangeRequestPatch }): Promise<ChangeRequestState> => {
      const { data, error, response } = await api.PATCH("/api/v1/change-requests/{id}", {
        params: { path: { id }, header: { "If-Match": etag } },
        body,
      });
      if (!data) throw apiError(response, error);
      return { cr: data, etag: response.headers.get("ETag") ?? "" };
    },
    onSuccess: store,
  });
}

/**
 * POST /api/v1/change-requests/{id}/transitions with If-Match: submit, withdraw, cancel, mark
 * implemented (with the acknowledged conditions) or failed (with a note), or close.
 */
export function useTransitionChangeRequest(id: number) {
  const api = useApi();
  const store = useStoreChangeRequest();
  return useMutation({
    mutationFn: async ({
      etag,
      to,
      acknowledged_conditions,
      note,
    }: { etag: string } & ChangeRequestTransition): Promise<ChangeRequestState> => {
      const body: ChangeRequestTransition = { to };
      if (acknowledged_conditions !== undefined) body.acknowledged_conditions = acknowledged_conditions;
      if (note !== undefined) body.note = note;
      const { data, error, response } = await api.POST("/api/v1/change-requests/{id}/transitions", {
        params: { path: { id }, header: { "If-Match": etag } },
        body,
      });
      if (!data) throw apiError(response, error);
      return { cr: data, etag: response.headers.get("ETag") ?? "" };
    },
    onSuccess: store,
  });
}

/** POST /api/v1/change-requests/{id}/decisions: a decision for the CAB or a team (no If-Match). */
export function useDecideChangeRequest(id: number) {
  const api = useApi();
  const store = useStoreChangeRequest();
  return useMutation({
    mutationFn: async (body: ChangeRequestDecision): Promise<ChangeRequestState> => {
      const { data, error, response } = await api.POST("/api/v1/change-requests/{id}/decisions", {
        params: { path: { id } },
        body,
      });
      if (!data) throw apiError(response, error);
      return { cr: data, etag: response.headers.get("ETag") ?? "" };
    },
    onSuccess: store,
  });
}
