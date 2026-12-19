import { useState } from "react";
import { useNavigate, useParams } from "react-router";

import { useNodeTypes, useTeams } from "../api/graph";
import { useEnvironments } from "../api/impact";
import { ApiError, useMe } from "../api/me";
import { isStale, type Node, useNode, useUpdateNode } from "../api/nodes";
import { buttonClass } from "../components/StatusMessage";
import { canEditNode } from "./access";
import { DeleteNode } from "./DeleteNode";
import { NodeForm } from "./NodeForm";
import { NodeNotFound } from "./NodeNotFound";
import { nodePath } from "./paths";
import { StaleAlert } from "./StaleAlert";

/** The node the form was loaded from, and how many times Reload reset it (part of the form's key). */
type Loaded = { node: Node; resets: number };

/**
 * /nodes/:env/:id/edit: the node's edit form, saved with PATCH and If-Match of the version it was
 * loaded from, with Delete. Only admins and editors of the owner team get the form; the API is the
 * access control. A 412 on Save or Delete offers Reload, which loads the newer node and resets the
 * form to it. [SPEC-editing-history-02], -04, -05, [SPEC-identity-access-05]
 */
export function EditNodePage() {
  const { env = "", id = "" } = useParams();
  const me = useMe();
  const node = useNode(env, id);
  const environments = useEnvironments();
  const types = useNodeTypes();
  const teams = useTeams();
  const update = useUpdateNode();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>();
  const [deleteStale, setDeleteStale] = useState(false);

  // The form keeps the node it was loaded from: a background refetch doesn't reset it, Reload does.
  const current = loaded && loaded.node.environment === env && loaded.node.id === id ? loaded : undefined;
  if (node.data && !current) setLoaded({ node: node.data, resets: 0 });

  if (me.isPending || me.isError) return null; // the shell shows the profile's state
  if (node.error instanceof ApiError && node.error.status === 404) return <NodeNotFound env={env} id={id} />;

  let body;
  if (node.isError || environments.isError || types.isError) {
    body = (
      <div
        role="alert"
        className="flex items-center gap-3 rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900"
      >
        <p>Couldn&apos;t load the form</p>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            if (node.isError) void node.refetch();
            if (environments.isError) void environments.refetch();
            if (types.isError) void types.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  } else if (!current || environments.isPending || types.isPending) {
    body = (
      <p role="status" className="text-sm text-slate-600">
        Loading the form…
      </p>
    );
  } else if (!canEditNode(me.data, current.node.owner)) {
    const owner = current.node.owner;
    return (
      <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
        You can&apos;t edit this node. Owned by {teams.data?.find((t) => t.id === owner)?.name ?? owner}
      </p>
    );
  } else {
    const shown = current.node;
    const onReload = async () => {
      const { data } = await node.refetch();
      if (data) setLoaded((l) => ({ node: data, resets: (l?.resets ?? 0) + 1 }));
      update.reset();
      setDeleteStale(false);
    };
    return (
      <div className="flex flex-col gap-6">
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Edit {shown.name}</h2>
          <DeleteNode node={shown} onStale={() => setDeleteStale(true)} />
        </div>
        {(isStale(update.error) || deleteStale) && <StaleAlert onReload={() => void onReload()} />}
        <NodeForm
          key={`${shown.version}-${current.resets}`}
          me={me.data}
          environments={environments.data}
          types={types.data}
          teams={teams.data ?? []}
          initialEnvironment={shown.environment}
          pending={update.isPending}
          error={update.error}
          node={shown}
          onSave={(patch) =>
            update.mutate(
              { env, id, version: shown.version, body: patch },
              { onSuccess: () => void navigate(nodePath(env, id)) },
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">Edit node</h2>
      {body}
    </div>
  );
}
