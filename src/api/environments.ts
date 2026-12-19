import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { problemError } from "./nodes";
import type { components } from "./schema";

export type EnvironmentCreate = components["schemas"]["EnvironmentCreate"];

/**
 * POST /api/v1/environments: creates an environment; refreshes the environments list (the one
 * useEnvironments reads) once settled. [SPEC-admin-05]
 */
export function useCreateEnvironment() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: EnvironmentCreate) => {
      const { data, error, response } = await api.POST("/api/v1/environments", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["environments"] }),
  });
}

/**
 * PATCH /api/v1/environments/{id}: renames an environment, sending only its name; refreshes the
 * environments list once settled. [SPEC-admin-05]
 */
export function useRenameEnvironment() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error, response } = await api.PATCH("/api/v1/environments/{id}", {
        params: { path: { id } },
        body: { name },
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["environments"] }),
  });
}

/**
 * DELETE /api/v1/environments/{id}: deletes an environment that holds no node; a
 * `409 /problems/in-use` carries the count of nodes it still holds. Refreshes the environments list
 * once settled. [SPEC-admin-05]
 */
export function useDeleteEnvironment() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE("/api/v1/environments/{id}", { params: { path: { id } } });
      if (!response.ok) throw problemError(response, error);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["environments"] }),
  });
}
