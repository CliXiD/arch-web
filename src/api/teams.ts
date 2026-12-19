import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useApi } from "./client";
import { problemError } from "./nodes";
import type { components } from "./schema";

export type TeamCreate = components["schemas"]["TeamCreate"];

/** POST /api/v1/teams: creates a team; refreshes the teams list once settled. [SPEC-admin-04] */
export function useCreateTeam() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: TeamCreate) => {
      const { data, error, response } = await api.POST("/api/v1/teams", { body });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["teams"] }),
  });
}

/** PATCH /api/v1/teams/{id}: renames a team; refreshes the teams list once settled. [SPEC-admin-04] */
export function useRenameTeam() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error, response } = await api.PATCH("/api/v1/teams/{id}", {
        params: { path: { id } },
        body: { name },
      });
      if (!data) throw problemError(response, error);
      return data;
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["teams"] }),
  });
}

/**
 * DELETE /api/v1/teams/{id}: deletes a team that owns no node; a `409 /problems/in-use` carries
 * the count of nodes it still owns. Refreshes the teams list once settled. [SPEC-admin-04]
 */
export function useDeleteTeam() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE("/api/v1/teams/{id}", { params: { path: { id } } });
      if (!response.ok) throw problemError(response, error);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["teams"] }),
  });
}
