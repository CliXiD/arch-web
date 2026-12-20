import { useRef, useState } from "react";

import { useAllEdgeTypes, useGraph, useTeams } from "../api/graph";
import { type Edge, type Node, useNeighbourhood, useNodeEdges } from "../api/nodes";
import { buttonClass } from "../components/StatusMessage";
import { EdgeForm } from "./EdgeForm";
import { type EdgeActions, EdgeTable } from "./EdgeTable";
import { NetworkPathLinks } from "./NetworkPathLinks";
import { networkPath } from "./networkPath";
import { StaleAlert } from "./StaleAlert";

type EdgesQuery = ReturnType<typeof useNodeEdges>;

/** The open edge form: Add edge, or Edit of an edge as it was when the form opened. */
type OpenForm = { mode: "add" } | { mode: "edit"; edge: Edge };

const staleMessage = "Someone else changed this edge since you opened it.";

/**
 * The node page's Edges tab: its outgoing and incoming edges, the list alternative to the focus
 * graph ([SPEC-app-focus-view-04], [NFR-006]). When canEdit, Add edge opens the edge form above
 * Outgoing and each outgoing edge has Edit and Delete (display only, the API is the access
 * control); incoming edges belong to their source's owner, so they only say who manages them.
 * A 412 shows the stale alert, whose Reload refetches the edges and reopens an edit with the newer
 * edge. Outgoing calls edges show their network path from the node's neighbourhood.
 * [SPEC-app-focus-view-02], [SPEC-editing-history-03], -05, [SPEC-identity-access-05]
 */
export function EdgesPanel({
  env,
  node,
  canEdit,
  outgoing,
  incoming,
  neighbourhood,
}: {
  env: string;
  node: Node;
  canEdit: boolean;
  outgoing: EdgesQuery;
  incoming: EdgesQuery;
  neighbourhood: ReturnType<typeof useNeighbourhood>;
}) {
  const graph = useGraph(env);
  const teams = useTeams();
  const types = useAllEdgeTypes();
  const [form, setForm] = useState<OpenForm | null>(null);
  // The uid of a stale edit, to reopen after Reload; null for a stale delete.
  const [stale, setStale] = useState<{ uid: string | null } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  if (outgoing.isError || incoming.isError) {
    return (
      <div role="alert" className="flex items-center gap-3">
        <p>Couldn&apos;t load the edges</p>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            void outgoing.refetch();
            void incoming.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!outgoing.data || !incoming.data) {
    return (
      <p role="status" className="text-sm text-slate-600">
        Loading edges…
      </p>
    );
  }

  const graphNodes = new Map(graph.data?.nodes.map((n) => [n.id, n]));
  const nodeName = (id: string) => graphNodes.get(id)?.name ?? id;
  const typeName = (id: string) => types.data?.find((t) => t.id === id)?.name ?? id;
  const describe = (edge: Edge) => `${typeName(edge.type)} edge to ${nodeName(edge.to)}`;
  const managedBy = (edge: Edge) => {
    const owner = graphNodes.get(edge.from)?.owner;
    if (!owner) return `Managed by the owner of ${edge.from}`;
    return `Managed by ${teams.data?.find((t) => t.id === owner)?.name ?? owner}`;
  };

  const pathCell = (edge: Edge) => {
    if (edge.type !== "calls") return null;
    if (neighbourhood.isError) return <p className="text-xs text-slate-600">Couldn&apos;t load the network path</p>;
    if (!neighbourhood.data) return <p className="text-xs text-slate-600">Loading…</p>;
    return <NetworkPathLinks env={env} path={networkPath(neighbourhood.data, edge)} />;
  };

  const open = (next: OpenForm, from: HTMLButtonElement | null) => {
    opener.current = from;
    setForm(next);
  };
  const closeForm = () => {
    setForm(null);
    opener.current?.focus();
  };

  const actions: EdgeActions = {
    describe,
    onEdit: (edge, from) => open({ mode: "edit", edge }, from),
    onDeleted: () => addButton.current?.focus(),
    onStale: () => setStale({ uid: null }),
  };

  const onReload = () => {
    const uid = stale?.uid;
    void Promise.all([outgoing.refetch(), incoming.refetch()]).then(([out]) => {
      setStale(null);
      const fresh = uid ? out.data?.find((e) => e.uid === uid) : undefined;
      if (fresh) setForm({ mode: "edit", edge: fresh });
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {canEdit && (
        <div>
          <button
            ref={addButton}
            type="button"
            className={buttonClass}
            onClick={(e) => open({ mode: "add" }, e.currentTarget)}
          >
            Add edge
          </button>
        </div>
      )}
      {stale && <StaleAlert message={staleMessage} onReload={onReload} />}
      {canEdit && form && (
        <EdgeForm
          key={form.mode === "edit" ? `${form.edge.uid}-${form.edge.version}` : "add"}
          env={env}
          node={node}
          edge={form.mode === "edit" ? form.edge : undefined}
          title={form.mode === "edit" ? `Edit ${describe(form.edge)}` : "Add edge"}
          nodeName={nodeName}
          onDone={closeForm}
          onCancel={closeForm}
          onStale={() => {
            if (form.mode === "edit") setStale({ uid: form.edge.uid });
            closeForm();
          }}
        />
      )}
      <EdgeTable
        env={env}
        edges={outgoing.data}
        direction="outgoing"
        pathCell={pathCell}
        actions={canEdit ? actions : undefined}
      />
      <EdgeTable env={env} edges={incoming.data} direction="incoming" managedBy={managedBy} />
    </div>
  );
}
