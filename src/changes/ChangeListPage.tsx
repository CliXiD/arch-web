import { useState } from "react";
import { Link } from "react-router";

import {
  type ChangeRequest,
  type ChangeRequestFilters,
  crStatuses,
  type CRStatus,
  useChangeRequests,
  useTeams,
} from "../api/changes";
import { useEnvironments } from "../api/impact";
import { useMe } from "../api/me";
import { buttonClass } from "../components/StatusMessage";
import { inputClass } from "./ChangeRequestForm";
import { canCreate, formatTime, statusLabel } from "./format";

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <select className={inputClass} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}>
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const cellClass = "px-3 py-2 text-left";

/** A page of change requests, as /changes and /approvals list them, with "Load more". */
export function ChangeTable({
  items,
  list,
}: {
  items: ChangeRequest[];
  list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => Promise<unknown> };
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <table className="w-full max-w-5xl border-collapse rounded-md border border-slate-200 bg-white text-sm">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            <th scope="col" className={cellClass}>
              CR
            </th>
            <th scope="col" className={cellClass}>
              Title
            </th>
            <th scope="col" className={cellClass}>
              Status
            </th>
            <th scope="col" className={cellClass}>
              Environment
            </th>
            <th scope="col" className={cellClass}>
              Planned start
            </th>
            <th scope="col" className={cellClass}>
              Requester
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((cr) => (
            <tr key={cr.id}>
              <td className={cellClass}>
                <Link to={`/changes/${cr.id}`} className="underline">
                  {cr.display_id}
                </Link>
              </td>
              <td className={cellClass}>{cr.title}</td>
              <td className={cellClass}>{statusLabel[cr.status]}</td>
              <td className={cellClass}>{cr.environment}</td>
              <td className={cellClass}>{formatTime(cr.planned_start)}</td>
              <td className={cellClass}>{cr.requester_name}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.hasNextPage && (
        <button
          type="button"
          className={buttonClass}
          onClick={() => void list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
        >
          Load more
        </button>
      )}
    </div>
  );
}

/** /changes: every change request, newest planned start first, with filters. [SPEC-change-management-11] */
export function ChangeListPage() {
  const [filters, setFilters] = useState<ChangeRequestFilters>({ status: null, environment: null, team: null });
  const me = useMe();
  const environments = useEnvironments();
  const teams = useTeams();
  const list = useChangeRequests(filters);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Change requests</h2>
        {canCreate(me.data) && (
          <Link to="/changes/new" className={buttonClass}>
            New change request
          </Link>
        )}
      </div>
      <div className="flex flex-wrap gap-6">
        <Filter
          label="Status"
          value={filters.status}
          options={crStatuses.map((s) => ({ value: s, label: statusLabel[s] }))}
          onChange={(status) => setFilters((f) => ({ ...f, status: status as CRStatus | null }))}
        />
        <Filter
          label="Environment"
          value={filters.environment}
          options={(environments.data ?? []).map((e) => ({ value: e.id, label: e.name }))}
          onChange={(environment) => setFilters((f) => ({ ...f, environment }))}
        />
        <Filter
          label="Team"
          value={filters.team}
          options={(teams.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          onChange={(team) => setFilters((f) => ({ ...f, team }))}
        />
      </div>
      {list.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading change requests…
        </p>
      ) : list.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load change requests</p>
          <button type="button" className={buttonClass} onClick={() => void list.refetch()}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-600">No change requests yet</p>
      ) : (
        <ChangeTable items={items} list={list} />
      )}
    </div>
  );
}
