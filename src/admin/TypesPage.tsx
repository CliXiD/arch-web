import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import type { NodeType } from "../api/graph";
import type { EdgeType } from "../api/impact";
import { ApiError } from "../api/me";
import {
  type KindPair,
  useCreateEdgeType,
  useCreateNodeType,
  useDeleteEdgeType,
  useDeleteNodeType,
  useTypes,
  useUpdateEdgeType,
  useUpdateNodeType,
} from "../api/types";
import { FieldMessage, inputClass, secondaryButtonClass } from "../changes/ChangeRequestForm";
import { edgeTypeIdMessage, edgeTypeIdPattern, idMessage, idPattern } from "../components/slug";
import { buttonClass } from "../components/StatusMessage";
import { kinds } from "../nodes/NodeForm";
import { type AttributeRow, deepEqual, rowErrors, rowsFromSchema, schemaFromRows } from "./attributeSchema";
import { SchemaEditor } from "./SchemaEditor";

const cellClass = "px-3 py-2 text-left";
const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";
const nameMessage = "Enter a name";
const schemaPrefix = "body.attributes_schema.properties.";

/** Node types or edge types. */
type Which = "node" | "edge";
type AnyType = NodeType | EdgeType;
type Kind = NodeType["kind"];

const noun = (which: Which, count: number) => (which === "node" ? (count === 1 ? "node" : "nodes") : count === 1 ? "edge" : "edges");
const byName = (a: AnyType, b: AnyType) => a.name.localeCompare(b.name);
const attributeCount = (type: AnyType) => {
  const properties = type.attributes_schema?.properties;
  return typeof properties === "object" && properties !== null ? Object.keys(properties).length : 0;
};

/** The aria attributes of a field whose message, if any, has the id `${id}-error`. */
const aria = (id: string, messages: string[] | undefined) => ({
  "aria-invalid": messages ? true : undefined,
  "aria-describedby": messages ? `${id}-error` : undefined,
});

/** The open form: a new node or edge type, or the edit of one. */
type FormState = { which: Which; type?: AnyType };

/**
 * /admin/types: the node types grouped by kind and the edge types, with in-page forms to create,
 * edit and delete them. Built-in types can gain attributes but can't lose them or be deleted.
 * [SPEC-admin-01], [SPEC-admin-02], [SPEC-admin-03]
 */
export function TypesPage() {
  const types = useTypes();
  const [form, setForm] = useState<FormState>();
  // The outcome of a write that its row or form can't show (it may be gone).
  const [notice, setNotice] = useState<string>();

  // The Add or Edit button that opened the form, to return focus to when it closes.
  const opener = useRef<HTMLElement | null>(null);

  const open = (state: FormState) => {
    setNotice(undefined);
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setForm(state);
  };

  const close = () => {
    setForm(undefined);
    // The button may be gone (e.g. its type no longer exists); then focus stays where it is.
    if (opener.current?.isConnected) opener.current.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold">Types</h2>
      {notice && (
        <p role="alert" className={`${errorClass} max-w-3xl`}>
          {notice}
        </p>
      )}
      {types.isPending ? (
        <p role="status" className="text-sm text-slate-600">
          Loading types…
        </p>
      ) : types.isError ? (
        <div role="alert" className="flex items-center gap-3">
          <p>Couldn&apos;t load types</p>
          <button type="button" className={buttonClass} onClick={() => void types.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} onClick={() => open({ which: "node" })}>
              Add a node type
            </button>
            <button type="button" className={secondaryButtonClass} onClick={() => open({ which: "edge" })}>
              Add an edge type
            </button>
          </div>
          {form && (
            <TypeForm
              key={`${form.which}-${form.type?.id ?? ""}`}
              which={form.which}
              type={form.type}
              onClose={close}
              onNotice={setNotice}
            />
          )}
          {types.data.node_types.length === 0 && types.data.edge_types.length === 0 ? (
            <p className="text-sm text-slate-600">No types yet</p>
          ) : (
            <>
              <section className="flex flex-col gap-4">
                <h3 className="text-lg font-semibold">Node types</h3>
                {kinds.map(([kind, label]) => {
                  const ofKind = types.data.node_types.filter((t) => t.kind === kind).sort(byName);
                  if (ofKind.length === 0) return null;
                  return (
                    <TypeTable
                      key={kind}
                      heading={label}
                      which="node"
                      types={ofKind}
                      onEdit={(type) => open({ which: "node", type })}
                      onNotice={setNotice}
                    />
                  );
                })}
              </section>
              <TypeTable
                heading="Edge types"
                which="edge"
                types={[...types.data.edge_types].sort(byName)}
                onEdit={(type) => open({ which: "edge", type })}
                onNotice={setNotice}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

/** A heading and the table of its types: Name, Id, Built-in, Attributes and the row actions. */
function TypeTable({
  heading,
  which,
  types,
  onEdit,
  onNotice,
}: {
  heading: string;
  which: Which;
  types: AnyType[];
  onEdit: (type: AnyType) => void;
  onNotice: (message: string | undefined) => void;
}) {
  const headingId = useId();
  const Heading = which === "node" ? "h4" : "h3";
  return (
    <section className="flex flex-col gap-2">
      <Heading id={headingId} className={which === "node" ? "font-semibold" : "text-lg font-semibold"}>
        {heading}
      </Heading>
      {/* The wrapper scrolls the table sideways on narrow screens instead of the page. */}
      <div className="w-full max-w-3xl overflow-x-auto rounded-md border border-slate-200 bg-white">
        <table aria-labelledby={headingId} className="w-full border-collapse text-sm">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th scope="col" className={cellClass}>
                Name
              </th>
              <th scope="col" className={cellClass}>
                Id
              </th>
              <th scope="col" className={cellClass}>
                Built-in
              </th>
              <th scope="col" className={`${cellClass} text-right`}>
                Attributes
              </th>
              <th scope="col" className={cellClass}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {types.map((type) => (
              <TypeRow key={type.id} which={which} type={type} onEdit={() => onEdit(type)} onNotice={onNotice} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** One type: its name, id, Built-in badge and attribute count, Edit and Delete. */
function TypeRow({
  which,
  type,
  onEdit,
  onNotice,
}: {
  which: Which;
  type: AnyType;
  onEdit: () => void;
  onNotice: (message: string | undefined) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const builtinId = useId();
  const questionId = useId();
  const removeNode = useDeleteNodeType();
  const removeEdge = useDeleteEdgeType();
  const remove = which === "node" ? removeNode : removeEdge;

  useEffect(() => {
    if (confirming) keep.current?.focus();
  }, [confirming]);

  const closeConfirm = () => {
    setConfirming(false);
    deleteButton.current?.focus();
  };

  const onDelete = () =>
    remove.mutate(type.id, {
      onError: (error) => {
        setConfirming(false);
        const status = error instanceof ApiError ? error.status : undefined;
        const problem = error instanceof ApiError ? error.problemType : undefined;
        const count = error instanceof ApiError ? error.count : undefined;
        if (status === 404) onNotice(`Type ${type.id} no longer exists`);
        else if (status === 409 && problem === "/problems/in-use" && count !== undefined) {
          onNotice(`${count} ${noun(which, count)} ${count === 1 ? "still uses" : "still use"} this type`);
        } else if (status === 409 && problem === "/problems/conflict" && count === undefined) {
          onNotice("Built-in types can't be deleted");
        } else onNotice("Couldn't delete the type");
      },
    });

  return (
    <tr>
      <td className={cellClass}>{type.name}</td>
      <td className={cellClass}>{type.id}</td>
      <td className={cellClass}>
        {type.builtin && (
          <span className="rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium">Built-in</span>
        )}
      </td>
      <td className={`${cellClass} text-right tabular-nums`}>{attributeCount(type)}</td>
      <td className={cellClass}>
        <div className="flex flex-col items-end gap-2">
          <div className="flex justify-end gap-2">
            <button type="button" className={secondaryButtonClass} onClick={onEdit}>
              Edit {type.name}
            </button>
            <button
              ref={deleteButton}
              type="button"
              className={secondaryButtonClass}
              disabled={type.builtin}
              aria-describedby={type.builtin ? builtinId : undefined}
              onClick={() => {
                onNotice(undefined);
                remove.reset();
                setConfirming(true);
              }}
            >
              Delete {type.name}
            </button>
          </div>
          {type.builtin && (
            <p id={builtinId} className="text-xs text-slate-600">
              Built-in types can&apos;t be deleted
            </p>
          )}
          {/* In the flow of the row, as on the Teams page: a popover would be clipped by the table's wrapper. */}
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
                Delete type {type.name}?
              </p>
              <div className="flex gap-3">
                <button type="button" className={buttonClass} disabled={remove.isPending} onClick={onDelete}>
                  Delete type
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

/** An allowed pair in the form, with a stable key. */
type PairRow = KindPair & { key: string };

let nextPair = 0;
const pairRow = (pair: KindPair): PairRow => ({ ...pair, key: `pair-${++nextPair}` });
const pairsOf = (rows: PairRow[]): KindPair[] => rows.map(({ from, to }) => ({ from, to }));

/** The client check of the allowed pairs: at least one, each once. */
function pairMessage(pairs: PairRow[]): string | undefined {
  if (pairs.length === 0) return "Add at least one pair";
  const seen = new Set(pairs.map((p) => `${p.from}>${p.to}`));
  return seen.size < pairs.length ? "Each pair must be different" : undefined;
}

/** A 422's messages sorted to the fields that show them; the rest go to the form. */
type ServerMessages = {
  id?: string[];
  name?: string[];
  kind?: string[];
  allowed?: string[];
  schema?: string[];
  rows: Record<string, string[]>;
  form: string[];
};

function serverMessages(error: unknown, rows: AttributeRow[], fields: { kind: boolean; allowed: boolean }): ServerMessages {
  const out: ServerMessages = { rows: {}, form: [] };
  if (!(error instanceof ApiError) || error.status !== 422) return out;
  const add = (list: string[] | undefined, message: string) => [...(list ?? []), message];
  for (const { location, message } of error.errors) {
    if (!message) continue;
    const row = location?.startsWith(schemaPrefix) ? rows.find((r) => location === schemaPrefix + r.name) : undefined;
    if (location === "body.id") out.id = add(out.id, message);
    else if (location === "body.name") out.name = add(out.name, message);
    else if (location === "body.kind" && fields.kind) out.kind = add(out.kind, message);
    else if (fields.allowed && location?.startsWith("body.allowed")) out.allowed = add(out.allowed, message);
    else if (row) out.rows[row.key] = add(out.rows[row.key], message);
    else if (location === "body.attributes_schema" || location === "body.attributes_schema.required") {
      out.schema = add(out.schema, message);
    } else out.form.push(message);
  }
  return out;
}

/**
 * The form to create a type (Id, Kind for a node type, Name, attributes, allowed pairs for an edge
 * type) or to edit one (Name, attributes, allowed pairs; the id and kind are fixed). Create sends
 * the whole type; Save sends only what changed, and nothing when nothing did. [SPEC-admin-01]
 */
function TypeForm({
  which,
  type,
  onClose,
  onNotice,
}: {
  which: Which;
  type?: AnyType;
  onClose: () => void;
  onNotice: (message: string | undefined) => void;
}) {
  const editing = type !== undefined;
  const [loaded] = useState(() => rowsFromSchema(type?.attributes_schema));
  const [id, setId] = useState("");
  const [kind, setKind] = useState<Kind>("application");
  const [name, setName] = useState(type?.name ?? "");
  const [rows, setRows] = useState<AttributeRow[]>(loaded.rows);
  const [pairs, setPairs] = useState<PairRow[]>(() =>
    type && "allowed" in type ? type.allowed.map(pairRow) : [pairRow({ from: "application", to: "application" })],
  );
  // Set by Create or Save, so empty fields show their messages too.
  const [checked, setChecked] = useState(false);
  // The id sent, for the conflict message.
  const [sentId, setSentId] = useState("");
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const idFieldId = useId();
  const kindFieldId = useId();
  const nameFieldId = useId();
  const pairsId = useId();
  const createNode = useCreateNodeType();
  const createEdge = useCreateEdgeType();
  const updateNode = useUpdateNodeType();
  const updateEdge = useUpdateEdgeType();
  const mutation = editing ? (which === "node" ? updateNode : updateEdge) : which === "node" ? createNode : createEdge;

  // The form opens above the tables: bring it into view and move focus to its heading.
  useEffect(() => {
    headingRef.current?.focus();
    headingRef.current?.scrollIntoView?.({ block: "start" });
  }, []);

  const pattern = which === "node" ? idPattern : edgeTypeIdPattern;
  const patternMessage = which === "node" ? idMessage : edgeTypeIdMessage;
  const typeLabel = which === "node" ? "node type" : "edge type";

  const error = mutation.error;
  const status = error instanceof ApiError ? error.status : undefined;
  const conflict = error instanceof ApiError && status === 409 && error.problemType === "/problems/conflict";
  const conflictCount = conflict ? (error as ApiError).count : undefined;
  const server = serverMessages(error, rows, { kind: !editing && which === "node", allowed: which === "edge" });
  const clientRows = rowErrors(rows);
  const pairsError = which === "edge" ? pairMessage(pairs) : undefined;

  const idMessages = editing
    ? undefined
    : (id !== "" || checked) && !pattern.test(id)
      ? [patternMessage]
      : conflict && conflictCount === undefined
        ? [`${which === "node" ? "A node type" : "An edge type"} with id ${sentId} already exists`]
        : server.id;
  const nameMessages = checked && name.trim() === "" ? [nameMessage] : server.name;
  const allowedMessages = pairsError ? [pairsError] : server.allowed;

  // Messages a field can't show, at the top of the form.
  const alerts: string[] = [...server.form];
  if (conflict && conflictCount !== undefined) {
    alerts.push(
      `${conflictCount} existing ${noun(which, conflictCount)} would fail this schema. Make the new field optional or fix those ${noun(which, 2)} first.`,
    );
  } else if (conflict && editing) {
    alerts.push("Built-in types can't lose attributes");
  } else if (mutation.isError && status !== 422 && !(status === 404 && editing) && !conflict) {
    alerts.push(editing ? "Couldn't save the type" : "Couldn't create the type");
  } else if (
    status === 422 &&
    alerts.length === 0 &&
    !server.id &&
    !server.name &&
    !server.kind &&
    !server.allowed &&
    !server.schema &&
    Object.keys(server.rows).length === 0
  ) {
    alerts.push(editing ? "Couldn't save the type" : "Couldn't create the type");
  }

  // Every change clears the API's answer, as on the Teams page.
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    mutation.reset();
  };

  const onFailure = (failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 404 && type) {
      onNotice(`Type ${type.id} no longer exists`);
      onClose();
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    const invalid =
      (!editing && !pattern.test(id)) ||
      name.trim() === "" ||
      Object.keys(clientRows).length > 0 ||
      pairsError !== undefined;
    if (invalid) return;
    const schema = schemaFromRows(rows, loaded.base);
    const options = { onSuccess: onClose, onError: onFailure };
    if (!type) {
      setSentId(id);
      if (which === "node") createNode.mutate({ id, kind, name, attributes_schema: schema }, options);
      else createEdge.mutate({ id, name, attributes_schema: schema, allowed: pairsOf(pairs) }, options);
      return;
    }
    const body: { name?: string; attributes_schema?: Record<string, unknown>; allowed?: KindPair[] } = {};
    if (name !== type.name) body.name = name;
    if (!deepEqual(schema, type.attributes_schema)) body.attributes_schema = schema;
    if ("allowed" in type && !deepEqual(pairsOf(pairs), type.allowed)) body.allowed = pairsOf(pairs);
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    if (which === "node") updateNode.mutate({ id: type.id, body }, options);
    else updateEdge.mutate({ id: type.id, body }, options);
  };

  const heading = type ? `Edit ${type.name}` : which === "node" ? "Add a node type" : "Add an edge type";

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={headingId}
      className="flex max-w-3xl flex-col gap-4 rounded-md border border-slate-200 bg-slate-50 p-4"
      noValidate
    >
      <h3 ref={headingRef} id={headingId} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        {heading}
      </h3>
      {alerts.length > 0 && (
        <div role="alert" className={`${errorClass} flex flex-col gap-1`}>
          {alerts.map((a) => (
            <p key={a}>{a}</p>
          ))}
        </div>
      )}
      {type ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="font-medium">Id</dt>
            <dd>{type.id}</dd>
          </div>
          {"kind" in type && (
            <div className="flex gap-2">
              <dt className="font-medium">Kind</dt>
              <dd>{kinds.find(([k]) => k === type.kind)?.[1] ?? type.kind}</dd>
            </div>
          )}
        </dl>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={idFieldId} className="text-sm font-medium">
              Id
            </label>
            <input
              id={idFieldId}
              type="text"
              value={id}
              onChange={(e) => changed(setId)(e.target.value)}
              className={`${inputClass} w-full`}
              {...aria(idFieldId, idMessages)}
            />
            <FieldMessage id={`${idFieldId}-error`} messages={idMessages} />
          </div>
          {which === "node" && (
            <div className="flex flex-col gap-1">
              <label htmlFor={kindFieldId} className="text-sm font-medium">
                Kind
              </label>
              <select
                id={kindFieldId}
                value={kind}
                onChange={(e) => changed(setKind)(e.target.value as Kind)}
                className={`${inputClass} w-full`}
                {...aria(kindFieldId, server.kind)}
              >
                {kinds.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <FieldMessage id={`${kindFieldId}-error`} messages={server.kind} />
            </div>
          )}
        </>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={nameFieldId} className="text-sm font-medium">
          Name
        </label>
        <input
          id={nameFieldId}
          type="text"
          value={name}
          onChange={(e) => changed(setName)(e.target.value)}
          className={`${inputClass} w-full`}
          {...aria(nameFieldId, nameMessages)}
        />
        <FieldMessage id={`${nameFieldId}-error`} messages={nameMessages} />
      </div>
      <SchemaEditor
        rows={rows}
        onRows={changed(setRows)}
        builtin={type?.builtin ?? false}
        errors={checked ? clientRows : {}}
        serverErrors={server.rows}
        messages={server.schema}
      />
      {which === "edge" && (
        <fieldset className="flex flex-col gap-2" aria-describedby={allowedMessages ? `${pairsId}-error` : undefined}>
          <legend className="font-semibold">Allowed pairs</legend>
          {pairs.map((pair, i) => (
            <PairFields
              key={pair.key}
              index={i}
              pair={pair}
              onChange={(next) => changed(setPairs)(pairs.map((p) => (p.key === pair.key ? next : p)))}
              onRemove={() => changed(setPairs)(pairs.filter((p) => p.key !== pair.key))}
            />
          ))}
          <FieldMessage id={`${pairsId}-error`} messages={allowedMessages} />
          <div>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => changed(setPairs)([...pairs, pairRow({ from: "application", to: "application" })])}
            >
              Add pair
            </button>
          </div>
        </fieldset>
      )}
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={mutation.isPending}>
          {editing ? "Save" : `Create ${typeLabel}`}
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** One allowed pair: From kind → To kind, and Remove pair. */
function PairFields({
  index,
  pair,
  onChange,
  onRemove,
}: {
  index: number;
  pair: PairRow;
  onChange: (pair: PairRow) => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-3">
      <legend className="sr-only">Pair {index + 1}</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-from`} className="text-sm font-medium">
          From kind
        </label>
        <select
          id={`${id}-from`}
          value={pair.from}
          onChange={(e) => onChange({ ...pair, from: e.target.value as Kind })}
          className={inputClass}
        >
          {kinds.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <span aria-hidden="true" className="pb-2">
        →
      </span>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-to`} className="text-sm font-medium">
          To kind
        </label>
        <select
          id={`${id}-to`}
          value={pair.to}
          onChange={(e) => onChange({ ...pair, to: e.target.value as Kind })}
          className={inputClass}
        >
          {kinds.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className={secondaryButtonClass} onClick={onRemove}>
        Remove pair
      </button>
    </fieldset>
  );
}
