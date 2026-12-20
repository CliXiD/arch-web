import { useInfiniteQuery } from "@tanstack/react-query";

import { useApi } from "./client";
import { apiError } from "./nodes";
import type { operations } from "./schema";

type HistoryParams = NonNullable<operations["get-history"]["parameters"]["query"]>;

/** The entities the change log records. */
export type ChangeEntity = NonNullable<HistoryParams["entity"]>;
/** Where a change came from. */
export type ChangeSource = NonNullable<HistoryParams["source"]>;

/** The global audit query's filters; an unset one does not filter. `from` and `to` are RFC 3339. */
export type AuditFilters = {
  actor?: string;
  entity?: ChangeEntity;
  source?: ChangeSource;
  from?: string;
  to?: string;
};

/**
 * GET /api/v1/history with the set filters: pages of 50 changes of the whole model, newest first,
 * following next_cursor. [SPEC-admin-06]
 */
export function useAuditHistory(filters: AuditFilters, enabled = true) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: ["history", "audit", filters],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error, response } = await api.GET("/api/v1/history", {
        params: { query: { ...filters, limit: 50, cursor: pageParam } },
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
