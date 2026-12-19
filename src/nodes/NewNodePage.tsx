import { useNavigate, useSearchParams } from "react-router";

import { useNodeTypes, useTeams } from "../api/graph";
import { useEnvironments } from "../api/impact";
import { useMe } from "../api/me";
import { useCreateNode } from "../api/nodes";
import { buttonClass } from "../components/StatusMessage";
import { canAddNode } from "./access";
import { NodeForm } from "./NodeForm";
import { nodePath } from "./paths";

/**
 * /nodes/new?env=: the Add node form, with the environment preselected when env is a known one;
 * saving opens the new node's page. [SPEC-editing-history-01]
 */
export function NewNodePage() {
  const me = useMe();
  const [params] = useSearchParams();
  const environments = useEnvironments();
  const types = useNodeTypes();
  const teams = useTeams();
  const create = useCreateNode();
  const navigate = useNavigate();

  if (me.isPending || me.isError) return null; // the shell shows the profile's state
  if (!canAddNode(me.data)) {
    return <p role="alert">You need the editor role to add a node</p>;
  }

  let body;
  if (environments.isError || types.isError) {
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
            if (environments.isError) void environments.refetch();
            if (types.isError) void types.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  } else if (environments.isPending || types.isPending) {
    body = (
      <p role="status" className="text-sm text-slate-600">
        Loading the form…
      </p>
    );
  } else {
    const env = params.get("env") ?? "";
    body = (
      <NodeForm
        me={me.data}
        environments={environments.data}
        types={types.data}
        teams={teams.data ?? []}
        initialEnvironment={environments.data.some((e) => e.id === env) ? env : ""}
        pending={create.isPending}
        error={create.error}
        submitted={create.variables}
        onSave={(node) => create.mutate(node, { onSuccess: (n) => void navigate(nodePath(n.environment, n.id)) })}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">Add node</h2>
      {body}
    </div>
  );
}
