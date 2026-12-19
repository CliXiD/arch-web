import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { ApiError } from "./me";
import { problemError } from "./nodes";
import type { components } from "./schema";

export type Types = components["schemas"]["Types"];
export type KindPair = components["schemas"]["KindPair"];
export type NodeTypeCreate = components["schemas"]["NodeTypeCreate"];
export type EdgeTypeCreate = components["schemas"]["EdgeTypeCreate"];
export type NodeTypePatch = components["schemas"]["NodeTypePatch"];
export type EdgeTypePatch = components["schemas"]["EdgeTypePatch"];

/** GET /api/v1/types: every node type and edge type. Shares the cache with useNodeTypes and useEdgeTypes. */
export function useTypes() {
  const api = useApi();
  return useQuery({
    queryKey: ["types"],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET("/api/v1/types", { signal });
      if (!data) throw new ApiError(response.status, typeof error?.type === "string" ? error.type : undefined);
      return data;
    },
    retry: false,
  });
}

/** POST /api/v1/admin/types/node-types; refreshes the types once settled. [SPEC-admin-01] */
export function useCreateNodeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NodeTypeCreate) => {
      const { data, error, response } = await api.POST("/api/v1/admin/types/node-types", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}

/** POST /api/v1/admin/types/edge-types; refreshes the types once settled. [SPEC-admin-01] */
export function useCreateEdgeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: EdgeTypeCreate) => {
      const { data, error, response } = await api.POST("/api/v1/admin/types/edge-types", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}

/**
 * PATCH /api/v1/admin/types/node-types/{id}: each field present replaces the stored one. A change
 * existing nodes would fail answers `409 /problems/conflict` with their count. Refreshes the types
 * once settled. [SPEC-admin-02]
 */
export function useUpdateNodeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: NodeTypePatch }) => {
      const { data, error, response } = await api.PATCH("/api/v1/admin/types/node-types/{id}", {
        params: { path: { id } },
        body,
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}

/** PATCH /api/v1/admin/types/edge-types/{id}, as useUpdateNodeType for edges. [SPEC-admin-02] */
export function useUpdateEdgeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: EdgeTypePatch }) => {
      const { data, error, response } = await api.PATCH("/api/v1/admin/types/edge-types/{id}", {
        params: { path: { id } },
        body,
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}

/**
 * DELETE /api/v1/admin/types/node-types/{id}: deletes a custom type no node uses; a `409
 * /problems/in-use` carries the count of nodes. Refreshes the types once settled. [SPEC-admin-03]
 */
export function useDeleteNodeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE("/api/v1/admin/types/node-types/{id}", { params: { path: { id } } });
      if (!response.ok) throw problemError(response, error);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}

/** DELETE /api/v1/admin/types/edge-types/{id}, as useDeleteNodeType for edges. [SPEC-admin-03] */
export function useDeleteEdgeType() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE("/api/v1/admin/types/edge-types/{id}", { params: { path: { id } } });
      if (!response.ok) throw problemError(response, error);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["types"] }),
  });
}
