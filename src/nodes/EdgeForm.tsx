import { type FormEvent, type ReactNode, useId, useState } from "react";

import { useAllEdgeTypes } from "../api/graph";
import type { EdgeType } from "../api/impact";
import { ApiError } from "../api/me";
import { type Edge, isStale, type Node, useCreateEdge, useUpdateEdge } from "../api/nodes";
import { FieldMessage, inputClass, secondaryButtonClass } from "../changes/ChangeRequestForm";
import { buttonClass } from "../components/StatusMessage";
import { AttributeInput, Label, ReadOnlyField, secretMessage } from "./AttributeInput";
import {
  attributeFields,
  attributesBody,
  type AttributeValue,
  attributeValues,
  unrenderedAttributes,
} from "./attributeFields";
import { withDraft } from "./ChipInput";
import { type Target, TargetCombobox } from "./TargetCombobox";

const frameClass = "flex max-w-3xl flex-col gap-4 rounded-md border border-slate-200 bg-white p-4";
const errorClass = "rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900";

/** A field of the form: the edge type, the target, or `attributes.<name>`. */
type FieldKey = "type" | "to" | `attributes.${string}`;

const labelOf = (key: FieldKey) =>
  key === "type" ? "Edge type" : key === "to" ? "Target node" : key.slice("attributes.".length);

/** The field of a 422 error's location, when the form renders it. */
function fieldOf(location: string | undefined, rendered: Set<FieldKey>): FieldKey | undefined {
  const fixed = /^body\.(type|to)$/.exec(location ?? "");
  const attribute = /^body\.(attributes\.[^.[]+)(?:\[\d+\])?$/.exec(location ?? "");
  const key = (fixed?.[1] ?? attribute?.[1]) as FieldKey | undefined;
  return key && rendered.has(key) ? key : undefined;
}

/** One entry of the error summary: on a field, or text only when no rendered field matches. */
type ErrorEntry = { key?: FieldKey; location?: string; message: string };

/**
 * The errors of a failed save to show by field and in the summary: a 422's errors[] (a secret's
 * with fixed copy, never the API's message or value) or a 409 on a duplicate edge.
 */
function errorEntries(error: unknown, rendered: Set<FieldKey>): ErrorEntry[] {
  if (!(error instanceof ApiError)) return [];
  if (error.status === 409 && error.problemType === "/problems/conflict") {
    return [{ key: "to", message: "This edge already exists" }];
  }
  if (error.status !== 422) return [];
  const secret = error.problemType === "/problems/secret-detected";
  return error.errors.map((e) => ({
    key: fieldOf(e.location, rendered),
    location: e.location,
    message: secret ? secretMessage : (e.message ?? ""),
  }));
}

/** The distinct target kinds of a type's allowed pairs that start from kind. */
function targetKinds(type: EdgeType | undefined, kind: Node["kind"]): Node["kind"][] {
  return [...new Set((type?.allowed ?? []).filter((p) => p.from === kind).map((p) => p.to))];
}

/** The form's frame with its heading, for the loading, error and empty states too. */
function Frame({ headingId, title, children }: { headingId: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={headingId} className={frameClass}>
      <h3 id={headingId} className="text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

type Props = {
  env: string;
  /** The node whose page this is: the source of a new edge. */
  node: Pick<Node, "id" | "kind">;
  /** The edge to edit; none adds one. */
  edge?: Edge;
  /** The form's name: "Add edge", or "Edit <type> edge to <target name>". */
  title: string;
  /** A node's name, or its id while the graph is unknown. */
  nodeName: (id: string) => string;
  onDone: () => void;
  onCancel: () => void;
  /** An edit's save answered 412. */
  onStale: () => void;
};

/**
 * The Add edge and Edit edge form of the node page's Edges tab ([SPEC-editing-history-03]): the edge
 * types whose allowed pairs start from the node's kind, the target among the nodes of the
 * environment of the kinds the type allows ([SPEC-model-04], [SPEC-model-07]), and the type's
 * attribute fields. Editing shows type and target read-only, and PATCH sends back the attributes the
 * form can't render. Nothing here logs a field's value. [NFR-001]
 */
export function EdgeForm(props: Props) {
  const { node, edge, title, onCancel } = props;
  const headingId = useId();
  const types = useAllEdgeTypes();

  const cancel = (
    <div>
      <button type="button" className={secondaryButtonClass} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
  if (types.isPending) {
    return (
      <Frame headingId={headingId} title={title}>
        <p role="status" className="text-sm text-slate-600">
          Loading edge types…
        </p>
        {cancel}
      </Frame>
    );
  }
  if (types.isError) {
    return (
      <Frame headingId={headingId} title={title}>
        <div role="alert" className="flex items-center gap-3 text-sm">
          <p>Couldn&apos;t load the edge types</p>
          <button type="button" className={buttonClass} onClick={() => void types.refetch()}>
            Try again
          </button>
        </div>
        {cancel}
      </Frame>
    );
  }
  const choices = types.data
    .filter((t) => t.allowed.some((p) => p.from === node.kind))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!edge && choices.length === 0) {
    return (
      <Frame headingId={headingId} title={title}>
        <p className="text-sm text-slate-600">No edge types start from a {node.kind} node</p>
        {cancel}
      </Frame>
    );
  }
  return <EdgeFormFields {...props} headingId={headingId} types={types.data} choices={choices} />;
}

function EdgeFormFields({
  env,
  node,
  edge,
  title,
  nodeName,
  onDone,
  onCancel,
  onStale,
  headingId,
  types,
  choices,
}: Props & { headingId: string; types: EdgeType[]; choices: EdgeType[] }) {
  const base = useId();
  const controlId = (key: FieldKey) => `${base}-${key}`;
  const create = useCreateEdge();
  const update = useUpdateEdge();
  const save = edge ? update : create;
  const [type, setType] = useState(edge?.type ?? "");
  const [target, setTarget] = useState<Target | null>(null);
  const [attributes, setAttributes] = useState<Record<string, AttributeValue>>(() =>
    edge ? attributeValues(attributeFields(types.find((t) => t.id === edge.type)), edge.attributes) : {},
  );
  // The chip inputs' text not yet added, by field.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Set by Save, so a missing type or target shows its message.
  const [checked, setChecked] = useState(false);

  const edgeType = types.find((t) => t.id === type);
  const kinds = targetKinds(edgeType, node.kind);
  const fields = attributeFields(edgeType);
  const rendered = new Set<FieldKey>(["type", "to", ...fields.map((f): FieldKey => `attributes.${f.name}`)]);

  const entries = errorEntries(save.error, rendered);
  const messages = new Map<FieldKey, string[]>();
  if (checked && !edge && type === "") messages.set("type", ["Choose an edge type"]);
  if (checked && !edge && !target) messages.set("to", ["Choose a target node"]);
  for (const e of entries) if (e.key) messages.set(e.key, [...(messages.get(e.key) ?? []), e.message]);
  const aria = (key: FieldKey) => ({
    "aria-invalid": messages.has(key) || undefined,
    "aria-describedby": messages.has(key) ? `${controlId(key)}-error` : undefined,
  });

  const forbidden = save.error instanceof ApiError && save.error.status === 403 ? save.error : undefined;
  const failed = save.isError && entries.length === 0 && !forbidden && !isStale(save.error);

  const focus = (key: FieldKey) => document.getElementById(controlId(key))?.focus();

  const onType = (next: string) => {
    setType(next);
    if (target && !targetKinds(types.find((t) => t.id === next), node.kind).includes(target.kind)) setTarget(null);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    // Text still in a chip input counts as a chip.
    const nextAttributes = { ...attributes };
    for (const f of fields) {
      if (f.kind !== "array") continue;
      const current = nextAttributes[f.name];
      nextAttributes[f.name] = withDraft(Array.isArray(current) ? current : [], drafts[`attributes.${f.name}`] ?? "");
    }
    setAttributes(nextAttributes);
    setDrafts({});
    const attrs = attributesBody(fields, nextAttributes);
    if (edge) {
      update.mutate(
        {
          env,
          uid: edge.uid,
          version: edge.version,
          body: { attributes: { ...unrenderedAttributes(fields, edge.attributes), ...attrs } },
        },
        { onSuccess: onDone, onError: (error) => isStale(error) && onStale() },
      );
      return;
    }
    if (type === "" || !target) {
      setChecked(true);
      focus(type === "" ? "type" : "to");
      return;
    }
    create.mutate(
      {
        environment: env,
        type,
        from: node.id,
        to: target.id,
        ...(Object.keys(attrs).length > 0 && { attributes: attrs }),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={onSubmit} aria-labelledby={headingId} className={frameClass} noValidate>
      <h3 id={headingId} className="text-base font-semibold">
        {title}
      </h3>
      {entries.length > 0 && (
        <div role="alert" className={`flex flex-col gap-2 ${errorClass}`}>
          <p className="font-medium">Fix these fields</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {entries.map((e, i) => (
              <li key={i}>
                {e.key ? (
                  <button type="button" className="text-left underline" onClick={() => focus(e.key as FieldKey)}>
                    {labelOf(e.key)}: {e.message}
                  </button>
                ) : (
                  <span>{e.location ? `${e.location.replace(/^body\./, "")}: ${e.message}` : e.message}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {forbidden && <p role="alert" className={errorClass}>{forbidden.detail ?? "You can't change this node's edges"}</p>}
      {failed && (
        <p role="alert" className={errorClass}>
          {edge ? "Couldn't save the edge" : "Couldn't add the edge"}
        </p>
      )}
      <p className="text-sm text-slate-600">Fields marked * are required</p>
      {edge ? (
        <>
          <ReadOnlyField id={controlId("type")} label="Edge type" value={edgeType?.name ?? edge.type} />
          <ReadOnlyField
            id={controlId("to")}
            label="Target node"
            value={nodeName(edge.to) === edge.to ? edge.to : `${nodeName(edge.to)} (${edge.to})`}
          />
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={controlId("type")} required>
              Edge type
            </Label>
            <select
              id={controlId("type")}
              className={`${inputClass} w-fit`}
              value={type}
              onChange={(e) => onType(e.target.value)}
              aria-required="true"
              {...aria("type")}
            >
              <option value="">Choose an edge type</option>
              {choices.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <FieldMessage id={`${controlId("type")}-error`} messages={messages.get("type")} />
          </div>
          <div className="flex flex-col gap-1">
            <TargetCombobox
              id={controlId("to")}
              env={env}
              kinds={kinds}
              target={target}
              onTarget={setTarget}
              invalid={messages.has("to")}
              errorId={`${controlId("to")}-error`}
            />
            <FieldMessage id={`${controlId("to")}-error`} messages={messages.get("to")} />
          </div>
        </>
      )}
      {fields.map((f) => {
        const key: FieldKey = `attributes.${f.name}`;
        return (
          <AttributeInput
            key={key}
            field={f}
            id={controlId(key)}
            value={attributes[f.name]}
            draft={drafts[key] ?? ""}
            onChange={(v) => setAttributes((cur) => ({ ...cur, [f.name]: v }))}
            onDraft={(v) => setDrafts((cur) => ({ ...cur, [key]: v }))}
            messages={messages.get(key)}
          />
        );
      })}
      <div className="flex gap-3">
        <button type="submit" className={buttonClass} disabled={save.isPending}>
          Save
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
