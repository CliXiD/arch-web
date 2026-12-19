import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import { type Team, useTeams } from "../api/graph";
import { ApiError } from "../api/me";
import { useCreateTeam, useDeleteTeam, useRenameTeam } from "../api/teams";
import { FieldMessage, inputClass, secondaryButtonClass } from "../changes/ChangeRequestForm";
import { idMessage, idPattern } from "../components/slug";
import { buttonClass } from "../components/StatusMessage";

const cellClass = "px-3 py-2 text-left";
const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";
const nameMessage = "Enter a name";

/** The messages of a 422's errors[] at location (e.g. `body.name`), or undefined when it has none. */
function fieldErrors(error: unknown, location: string): string[] | undefined {
  if (!(error instanceof ApiError) || error.status !== 422) return undefined;
  const messages = error.errors.flatMap((e) => (e.location === location && e.message ? [e.message] : []));
  return messages.length > 0 ? messages : undefined;
}

/** The aria attributes of a field whose message, if any, has the id `${id}-error`. */
const aria = (id: string, messages: string[] | undefined) => ({
  "aria-invalid": messages ? true : undefined,
  "aria-describedby": messages ? `${id}-error` : undefined,
});

/**
 * /admin/teams: every team with its node count, and the forms to create, rename and delete one. A
 * team can be deleted only while it owns no node. [SPEC-admin-04]
 */
export function TeamsPage() {
  const teams = useTeams();
  // The outcome of a row's rename or delete that the row itself can't show (it may be gone).
  const [notice, setNotice] = useState<string>();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Teams</h2>
        <p className="text-sm text-slate-600">
          Team ids must match the Keycloak group names; a user&apos;s <code>teams</code> claim only grants rights on
          teams that exist here.
        </p>
      </div>
      {notice && (
        <p role="alert" className={`${errorClass} max-w-3xl`}>
          {notice}
        </p>
      )}
      {teams.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading teams…
        </p>
      ) : teams.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load teams</p>
          <button type="button" className={buttonClass} onClick={() => void teams.refetch()}>
            Try again
          </button>
        </div>
      ) : teams.data.length === 0 ? (
        <p className="text-sm text-slate-600">No teams yet</p>
      ) : (
        // The wrapper scrolls the table sideways on narrow screens instead of the page.
        <div className="w-full max-w-3xl overflow-x-auto rounded-md border border-slate-200 bg-white">
          <table className="w-full border-collapse text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className={cellClass}>
                  Id
                </th>
                <th scope="col" className={cellClass}>
                  Name
                </th>
                <th scope="col" className={`${cellClass} text-right`}>
                  Node count
                </th>
                <th scope="col" className={cellClass}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teams.data.map((team) => (
                <TeamRow key={team.id} team={team} onNotice={setNotice} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!teams.isPending && !teams.isError && <AddTeamForm />}
    </div>
  );
}

/** One team: its id, its name (or the rename editor), its node count, Rename and Delete. */
function TeamRow({ team, onNotice }: { team: Team; onNotice: (message: string | undefined) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [emptyName, setEmptyName] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const ownsId = useId();
  const questionId = useId();
  const rename = useRenameTeam();
  const remove = useDeleteTeam();

  useEffect(() => {
    if (confirming) keep.current?.focus();
  }, [confirming]);

  const openEditor = () => {
    onNotice(undefined);
    rename.reset();
    setDraft(team.name);
    setEmptyName(false);
    setEditing(true);
  };

  const closeEditor = () => {
    setEditing(false);
    renameButton.current?.focus();
  };

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim() === "") {
      setEmptyName(true);
      return;
    }
    if (draft === team.name) {
      closeEditor();
      return;
    }
    rename.mutate(
      { id: team.id, name: draft },
      {
        onSuccess: closeEditor,
        onError: (error) => {
          if (error instanceof ApiError && error.status === 404) {
            onNotice(`Team ${team.id} no longer exists`);
            setEditing(false);
          }
        },
      },
    );
  };

  const onEditorKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    closeEditor();
  };

  const closeConfirm = () => {
    setConfirming(false);
    deleteButton.current?.focus();
  };

  const onDelete = () =>
    remove.mutate(team.id, {
      onError: (error) => {
        setConfirming(false);
        const status = error instanceof ApiError ? error.status : undefined;
        const count = error instanceof ApiError && error.problemType === "/problems/in-use" ? error.count : undefined;
        if (status === 404) return; // the refreshed list no longer has it
        if (status === 409 && count !== undefined) {
          onNotice(`${team.name} still owns ${count} ${count === 1 ? "node" : "nodes"}`);
        } else {
          onNotice("Couldn't delete the team");
        }
      },
    });

  const nameMessages = emptyName ? [nameMessage] : fieldErrors(rename.error, "body.name");
  const renameFailed =
    rename.isError && !(rename.error instanceof ApiError && rename.error.status === 404) && !nameMessages;
  const owned = team.node_count > 0;

  return (
    <tr>
      <td className={cellClass}>{team.id}</td>
      <td className={cellClass}>
        {editing ? (
          <form onSubmit={onSave} onKeyDown={onEditorKeyDown} className="flex flex-col gap-1" noValidate>
            <div className="flex items-center gap-2">
              <input
                id={inputId}
                type="text"
                aria-label={`Name of ${team.id}`}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setEmptyName(false);
                  rename.reset();
                }}
                className={inputClass}
                autoFocus
                {...aria(inputId, nameMessages)}
              />
              <button type="submit" className={buttonClass} disabled={rename.isPending}>
                Save
              </button>
              <button type="button" className={secondaryButtonClass} onClick={closeEditor}>
                Cancel
              </button>
            </div>
            <FieldMessage id={`${inputId}-error`} messages={nameMessages} />
            {renameFailed && (
              <p role="alert" className={errorClass}>
                Couldn&apos;t rename the team
              </p>
            )}
          </form>
        ) : (
          team.name
        )}
      </td>
      <td className={`${cellClass} text-right tabular-nums`}>{team.node_count}</td>
      <td className={cellClass}>
        <div className="flex flex-col items-end gap-2">
          <div className="flex justify-end gap-2">
            {!editing && (
              <button ref={renameButton} type="button" className={secondaryButtonClass} onClick={openEditor}>
                Rename {team.name}
              </button>
            )}
            <button
              ref={deleteButton}
              type="button"
              className={secondaryButtonClass}
              disabled={owned}
              aria-describedby={owned ? ownsId : undefined}
              onClick={() => {
                onNotice(undefined);
                remove.reset();
                setConfirming(true);
              }}
            >
              Delete {team.name}
            </button>
          </div>
          {owned && (
            <p id={ownsId} className="text-xs text-slate-600">
              The team still owns nodes
            </p>
          )}
          {/*
           * In the flow of the row, not a popover like DeleteNode's: an absolute popover would be
           * clipped by the table's overflow-x-auto wrapper, which keeps the table within narrow
           * screens.
           */}
          {confirming && (
            <div
              role="alertdialog"
              aria-labelledby={questionId}
              className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 text-slate-900 shadow-md"
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.stopPropagation();
                closeConfirm();
              }}
            >
              <p id={questionId} className="font-medium">
                Delete team {team.name}?
              </p>
              <div className="flex gap-3">
                <button type="button" className={buttonClass} disabled={remove.isPending} onClick={onDelete}>
                  Delete team
                </button>
                <button ref={keep} type="button" className={secondaryButtonClass} onClick={closeConfirm}>
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}

/** "Add a team": Id (checked as typed) and Name, then POST /api/v1/teams. [SPEC-admin-04] */
function AddTeamForm() {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  // Set by Create team, so empty fields show their messages too.
  const [checked, setChecked] = useState(false);
  // The id sent, for the conflict message.
  const [sentId, setSentId] = useState("");
  const idInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const create = useCreateTeam();
  const headingId = useId();
  const idFieldId = useId();
  const nameFieldId = useId();

  const conflict = create.error instanceof ApiError && create.error.status === 409 && create.error.problemType === "/problems/conflict";
  const idMessages =
    (id !== "" || checked) && !idPattern.test(id)
      ? [idMessage]
      : conflict
        ? [`A team with id ${sentId} already exists`]
        : fieldErrors(create.error, "body.id");
  const nameMessages = checked && name.trim() === "" ? [nameMessage] : fieldErrors(create.error, "body.name");
  const failed =
    create.isError && !conflict && !fieldErrors(create.error, "body.id") && !fieldErrors(create.error, "body.name");

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (!idPattern.test(id)) {
      idInput.current?.focus();
      return;
    }
    if (name.trim() === "") {
      nameInput.current?.focus();
      return;
    }
    setSentId(id);
    create.mutate(
      { id, name },
      {
        onSuccess: () => {
          setId("");
          setName("");
          setChecked(false);
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} aria-labelledby={headingId} className="flex max-w-3xl flex-col gap-4" noValidate>
      <h3 id={headingId} className="text-lg font-semibold">
        Add a team
      </h3>
      {failed && (
        <p role="alert" className={errorClass}>
          Couldn&apos;t create the team
        </p>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={idFieldId} className="text-sm font-medium">
          Id
        </label>
        <input
          ref={idInput}
          id={idFieldId}
          type="text"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            create.reset();
          }}
          className={`${inputClass} w-full`}
          {...aria(idFieldId, idMessages)}
        />
        <FieldMessage id={`${idFieldId}-error`} messages={idMessages} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={nameFieldId} className="text-sm font-medium">
          Name
        </label>
        <input
          ref={nameInput}
          id={nameFieldId}
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            create.reset();
          }}
          className={`${inputClass} w-full`}
          {...aria(nameFieldId, nameMessages)}
        />
        <FieldMessage id={`${nameFieldId}-error`} messages={nameMessages} />
      </div>
      <div>
        <button type="submit" className={buttonClass} disabled={create.isPending}>
          Create team
        </button>
      </div>
    </form>
  );
}
