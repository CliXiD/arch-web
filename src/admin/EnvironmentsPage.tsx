import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import {
  useCreateEnvironment,
  useDeleteEnvironment,
  useRenameEnvironment,
  useSwapEnvironments,
} from "../api/environments";
import { type Environment, useEnvironments } from "../api/impact";
import { ApiError } from "../api/me";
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
 * /admin/environments: every environment in its configured order, and the forms to add, rename and
 * delete one. An environment can be deleted only while it holds no node; the API says so with a
 * 409. Move <name> up / down swaps a row with its neighbour (POST /environments/{id}/swap), then shows
 * the refetched list; nothing moves before that. Move up is disabled on the first row ("Already
 * first") and Move down on the last ("Already last"); both are disabled while the row's move is
 * pending. Afterwards focus stays on the same-direction button, or on the other one when the row
 * reached an end. A failed move shows "Couldn't reorder environments. Try again." [SPEC-admin-05]
 */
export function EnvironmentsPage() {
  const environments = useEnvironments();
  // The outcome of a row's rename, delete or move that the row itself can't show (it may be gone).
  const [notice, setNotice] = useState<string>();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Environments</h2>
        <p className="text-sm text-slate-600">The first environment is the default on the landscape.</p>
      </div>
      {notice && (
        <p role="alert" className={`${errorClass} max-w-3xl`}>
          {notice}
        </p>
      )}
      {environments.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading environments…
        </p>
      ) : environments.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load environments</p>
          <button type="button" className={buttonClass} onClick={() => void environments.refetch()}>
            Try again
          </button>
        </div>
      ) : environments.data.length === 0 ? (
        <p className="text-sm text-slate-600">No environments yet</p>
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
                  Order
                </th>
                <th scope="col" className={cellClass}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {environments.data.map((environment, index, all) => (
                <EnvironmentRow
                  key={environment.id}
                  environment={environment}
                  order={index + 1}
                  previous={all[index - 1]?.id}
                  next={all[index + 1]?.id}
                  listUpdatedAt={environments.dataUpdatedAt}
                  onNotice={setNotice}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!environments.isPending && !environments.isError && <AddEnvironmentForm environments={environments.data} />}
    </div>
  );
}

/**
 * One environment: its id, its name (or the rename editor), its 1-based position in the list (not
 * the raw sort, which can have gaps), Move up and Move down (swapping with previous and next, the
 * neighbours' ids, undefined at the ends), Rename and Delete. listUpdatedAt is when the list it was
 * rendered from was fetched.
 */
function EnvironmentRow({
  environment,
  order,
  previous,
  next,
  listUpdatedAt,
  onNotice,
}: {
  environment: Environment;
  order: number;
  previous: string | undefined;
  next: string | undefined;
  listUpdatedAt: number;
  onNotice: (message: string | undefined) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [emptyName, setEmptyName] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  // Set when the editor closes, so focus returns to Rename once it is rendered again.
  const refocusRename = useRef(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const questionId = useId();
  const rename = useRenameEnvironment();
  const remove = useDeleteEnvironment();
  const swap = useSwapEnvironments();
  const queryClient = useQueryClient();
  const upButton = useRef<HTMLButtonElement>(null);
  const downButton = useRef<HTMLButtonElement>(null);
  // The direction of the last successful move and when the list it refetched was fetched: the row
  // renders that list a little after the move settles, and focus waits for it.
  const moved = useRef<{ direction: "up" | "down"; listAt: number }>(undefined);
  const firstId = useId();
  const lastId = useId();

  useEffect(() => {
    const move = moved.current;
    if (!move || swap.isPending || listUpdatedAt < move.listAt) return;
    moved.current = undefined;
    // At an end the same-direction button is disabled, so focus goes to the other one.
    const up = move.direction === "up" ? Boolean(previous) : !next;
    (up ? upButton : downButton).current?.focus();
  }, [swap.isPending, listUpdatedAt, previous, next]);

  useEffect(() => {
    if (confirming) keep.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (editing || !refocusRename.current) return;
    refocusRename.current = false;
    renameButton.current?.focus();
  }, [editing]);

  const openEditor = () => {
    onNotice(undefined);
    rename.reset();
    setDraft(environment.name);
    setEmptyName(false);
    setEditing(true);
  };

  const closeEditor = () => {
    refocusRename.current = true;
    setEditing(false);
  };

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim() === "") {
      setEmptyName(true);
      return;
    }
    if (draft === environment.name) {
      closeEditor();
      return;
    }
    rename.mutate(
      { id: environment.id, name: draft },
      {
        onSuccess: closeEditor,
        onError: (error) => {
          if (error instanceof ApiError && error.status === 404) {
            onNotice(`Environment ${environment.id} no longer exists`);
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

  const onMove = (direction: "up" | "down", other: string | undefined) => {
    if (!other) return;
    onNotice(undefined);
    swap.mutate(
      { id: environment.id, with: other },
      {
        onSuccess: () => {
          moved.current = { direction, listAt: queryClient.getQueryState(["environments"])?.dataUpdatedAt ?? 0 };
        },
        onError: () => onNotice("Couldn't reorder environments. Try again."),
      },
    );
  };

  const closeConfirm = () => {
    setConfirming(false);
    deleteButton.current?.focus();
  };

  const onDelete = () =>
    remove.mutate(environment.id, {
      onError: (error) => {
        setConfirming(false);
        const status = error instanceof ApiError ? error.status : undefined;
        const count = error instanceof ApiError && error.problemType === "/problems/in-use" ? error.count : undefined;
        if (status === 404) return; // the refreshed list no longer has it
        if (status === 409 && count !== undefined) {
          onNotice(
            `${environment.name} still holds ${count} ${count === 1 ? "node" : "nodes"}; it can only be deleted when empty`,
          );
        } else {
          onNotice("Couldn't delete the environment");
        }
      },
    });

  const nameMessages = emptyName ? [nameMessage] : fieldErrors(rename.error, "body.name");
  const renameFailed =
    rename.isError && !(rename.error instanceof ApiError && rename.error.status === 404) && !nameMessages;

  return (
    <tr>
      <td className={cellClass}>{environment.id}</td>
      <td className={cellClass}>
        {editing ? (
          <form onSubmit={onSave} onKeyDown={onEditorKeyDown} className="flex flex-col gap-1" noValidate>
            <div className="flex items-center gap-2">
              <input
                id={inputId}
                type="text"
                aria-label={`Name of ${environment.id}`}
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
                Couldn&apos;t rename the environment
              </p>
            )}
          </form>
        ) : (
          environment.name
        )}
      </td>
      <td className={`${cellClass} text-right tabular-nums`}>{order}</td>
      <td className={cellClass}>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              ref={upButton}
              type="button"
              className={secondaryButtonClass}
              disabled={!previous || swap.isPending}
              aria-describedby={previous ? undefined : firstId}
              onClick={() => onMove("up", previous)}
            >
              Move {environment.name} up
            </button>
            {!previous && (
              <span id={firstId} className="sr-only">
                Already first
              </span>
            )}
            <button
              ref={downButton}
              type="button"
              className={secondaryButtonClass}
              disabled={!next || swap.isPending}
              aria-describedby={next ? undefined : lastId}
              onClick={() => onMove("down", next)}
            >
              Move {environment.name} down
            </button>
            {!next && (
              <span id={lastId} className="sr-only">
                Already last
              </span>
            )}
            {!editing && (
              <button ref={renameButton} type="button" className={secondaryButtonClass} onClick={openEditor}>
                Rename {environment.name}
              </button>
            )}
            {/* Always enabled: the list carries no node count, so the API's 409 explains a refusal. */}
            <button
              ref={deleteButton}
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                onNotice(undefined);
                remove.reset();
                setConfirming(true);
              }}
            >
              Delete {environment.name}
            </button>
          </div>
          {/* In the flow of the row, like TeamRow's: a popover would be clipped by the table's wrapper. */}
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
                Delete environment {environment.name}?
              </p>
              <div className="flex gap-3">
                <button type="button" className={buttonClass} disabled={remove.isPending} onClick={onDelete}>
                  Delete environment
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

/**
 * "Add an environment": Id (checked as typed) and Name, then POST /api/v1/environments with a sort
 * one past the highest loaded, so the new environment goes last. [SPEC-admin-05]
 */
function AddEnvironmentForm({ environments }: { environments: Environment[] }) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  // Set by Create environment, so empty fields show their messages too.
  const [checked, setChecked] = useState(false);
  // The id sent, for the conflict message.
  const [sentId, setSentId] = useState("");
  const idInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const create = useCreateEnvironment();
  const headingId = useId();
  const idFieldId = useId();
  const nameFieldId = useId();

  // A 409 means a taken id or a taken sort (another admin added one meanwhile); the API doesn't say
  // which, so it is the id only when the refreshed list has it.
  const conflict =
    create.error instanceof ApiError &&
    create.error.status === 409 &&
    create.error.problemType === "/problems/conflict" &&
    environments.some((environment) => environment.id === sentId);
  const idMessages =
    (id !== "" || checked) && !idPattern.test(id)
      ? [idMessage]
      : conflict
        ? [`An environment with id ${sentId} already exists`]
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
    const sort = environments.reduce((highest, environment) => Math.max(highest, environment.sort), 0) + 1;
    create.mutate(
      { id, name, sort },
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
        Add an environment
      </h3>
      {failed && (
        <p role="alert" className={errorClass}>
          Couldn&apos;t add the environment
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
          Create environment
        </button>
      </div>
    </form>
  );
}
