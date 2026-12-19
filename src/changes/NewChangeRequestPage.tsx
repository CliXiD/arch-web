import { useNavigate } from "react-router";

import { useCreateChangeRequest } from "../api/changes";
import { useMe } from "../api/me";
import { ChangeRequestForm } from "./ChangeRequestForm";
import { canCreate } from "./format";

/** /changes/new: a new draft change request; saving opens it. [SPEC-change-management-01] */
export function NewChangeRequestPage() {
  const me = useMe();
  const create = useCreateChangeRequest();
  const navigate = useNavigate();

  if (me.isPending || me.isError) return null; // the shell shows the profile's state
  if (!canCreate(me.data)) {
    return <p role="alert">You need the editor role to create a change request</p>;
  }
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">New change request</h2>
      <ChangeRequestForm
        submitLabel="Save draft"
        pending={create.isPending}
        error={create.error}
        onSave={(body) => create.mutate(body, { onSuccess: ({ cr }) => void navigate(`/changes/${cr.id}`) })}
      />
    </div>
  );
}
