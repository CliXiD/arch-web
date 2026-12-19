import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";

import type { NodeType, Team } from "../api/graph";
import type { Environment } from "../api/impact";
import { ApiError, type Me } from "../api/me";
import { isStale, type Node, type NodeCreate, type NodePatch } from "../api/nodes";
import { FieldMessage, inputClass, secondaryButtonClass } from "../changes/ChangeRequestForm";
import { buttonClass } from "../components/StatusMessage";
import { type AttributeField, attributeFields, attributesBody, type AttributeValue, optionLabel } from "./attributeFields";
import { ChipInput, withDraft } from "./ChipInput";
import { nodePath } from "./paths";

/** A node id. [SPEC-model-05] */
const idPattern = /^[a-z0-9][a-z0-9-]{1,62}$/;
const idMessage = "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit";
const secretMessage = "This looks like a secret; secrets must not be stored in Architecture E2E";
const yamlMessage = "This node is managed by YAML; your change will be overwritten by the next push.";

/** The kinds in the Type select's order, with their group labels. */
const kinds: [NodeType["kind"], string][] = [
  ["application", "Application"],
  ["infrastructure", "Infrastructure"],
  ["network", "Network"],
  ["external", "External"],
  ["team", "Team"],
];

/** A field of the form: a fixed one, or `attributes.<name>`. */
type FieldKey = "environment" | "type" | "id" | "name" | "description" | "owner" | "tags" | `attributes.${string}`;

const fixedLabels: Record<string, string> = {
  environment: "Environment",
  type: "Type",
  id: "Id",
  name: "Name",
  description: "Description",
  owner: "Owner",
  tags: "Tags",
};

const labelOf = (key: FieldKey) => fixedLabels[key] ?? key.slice("attributes.".length);

/** The field of a 422 error's location, when the form renders it. */
function fieldOf(location: string | undefined, rendered: Set<FieldKey>): FieldKey | undefined {
  const fixed = /^body\.(environment|type|id|name|description|owner)$|^body\.(tags)(?:\[\d+\])?$/.exec(location ?? "");
  const attribute = /^body\.(attributes\.[^.[]+)(?:\[\d+\])?$/.exec(location ?? "");
  const key = (fixed?.[1] ?? fixed?.[2] ?? attribute?.[1]) as FieldKey | undefined;
  return key && rendered.has(key) ? key : undefined;
}

/** One entry of the error summary: on a field, or text only when no rendered field matches. */
type ErrorEntry = { key?: FieldKey; location?: string; message: string };

/**
 * The errors of a failed save to show by field and in the summary: a 422's errors[] (a secret's
 * with fixed copy, never the API's message or value) or a 409 conflict on the id.
 */
function errorEntries(error: unknown, submitted: NodeCreate | undefined, rendered: Set<FieldKey>): ErrorEntry[] {
  if (!(error instanceof ApiError)) return [];
  if (error.status === 409 && error.problemType === "/problems/conflict" && submitted) {
    return [{ key: "id", message: `A node with id ${submitted.id} already exists in ${submitted.environment}` }];
  }
  if (error.status !== 422) return [];
  const secret = error.problemType === "/problems/secret-detected";
  return error.errors.map((e) => ({
    key: fieldOf(e.location, rendered),
    location: e.location,
    message: secret ? secretMessage : (e.message ?? ""),
  }));
}

type Values = {
  environment: string;
  type: string;
  id: string;
  name: string;
  description: string;
  owner: string;
  tags: string[];
};

/** True when an attribute's value has its field's shape, so the field can show and send it. */
function fits(field: AttributeField, value: unknown): boolean {
  switch (field.kind) {
    case "string":
      return typeof value === "string" && (!field.options || field.options.includes(value));
    case "number":
      return typeof value === "number" && (!field.options || field.options.includes(value));
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value) && value.every((v) => typeof v === "string");
  }
}

/** The form values of a node's attributes that fit their fields; numbers as their text. */
function attributeValues(fields: AttributeField[], attributes: Record<string, unknown>): Record<string, AttributeValue> {
  const out: Record<string, AttributeValue> = {};
  for (const f of fields) {
    const v = attributes[f.name];
    if (fits(f, v)) out[f.name] = typeof v === "number" ? String(v) : (v as AttributeValue);
  }
  return out;
}

/** A node's attributes the form doesn't render: no field, or a value that doesn't fit it. */
function unrenderedAttributes(fields: AttributeField[], attributes: Record<string, unknown>): Record<string, unknown> {
  const byName = new Map(fields.map((f) => [f.name, f]));
  return Object.fromEntries(
    Object.entries(attributes).filter(([name, v]) => {
      const f = byName.get(name);
      return !f || !fits(f, v);
    }),
  );
}

/** A read-only text input for a value edit mode can't change. */
function ReadOnlyField({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="text" readOnly value={value} className={`${inputClass} w-full bg-slate-100`} />
    </div>
  );
}

/** The visible * after a required field's label; the control's aria-required says it to screen readers. */
function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-red-800">
      {" "}
      *
    </span>
  );
}

function Label({ htmlFor, required = false, children }: { htmlFor: string; required?: boolean; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children}
      {required && <RequiredMark />}
    </label>
  );
}

/** One attribute's control: a text or number input, an enum select, a checkbox or a chip input. */
function AttributeInput({
  field,
  id,
  value,
  draft,
  onChange,
  onDraft,
  messages,
}: {
  field: AttributeField;
  id: string;
  value: AttributeValue | undefined;
  draft: string;
  onChange: (v: AttributeValue) => void;
  onDraft: (v: string) => void;
  messages: string[] | undefined;
}) {
  const errorId = `${id}-error`;
  const aria = {
    "aria-required": field.required || undefined,
    "aria-invalid": messages ? true : undefined,
    "aria-describedby": messages ? errorId : undefined,
  };
  if (field.kind === "boolean") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} {...aria} />
          <Label htmlFor={id} required={field.required}>
            {field.name}
          </Label>
        </div>
        <FieldMessage id={errorId} messages={messages} />
      </div>
    );
  }
  if (field.kind === "array") {
    return (
      <div className="flex flex-col gap-1">
        <ChipInput
          id={id}
          name={field.name}
          label={
            <>
              {field.name}
              {field.required && <RequiredMark />}
            </>
          }
          values={Array.isArray(value) ? value : []}
          draft={draft}
          onValues={onChange}
          onDraft={onDraft}
          required={field.required}
          invalid={!!messages}
          describedBy={messages ? errorId : undefined}
        />
        <FieldMessage id={errorId} messages={messages} />
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  let control: ReactNode;
  if (field.options) {
    control = (
      <select id={id} className={`${inputClass} w-fit`} value={text} onChange={(e) => onChange(e.target.value)} {...aria}>
        <option value="">Not set</option>
        {field.options.map((o) => (
          <option key={String(o)} value={String(o)}>
            {optionLabel(field.name, o)}
          </option>
        ))}
      </select>
    );
  } else if (field.kind === "number") {
    control = (
      <input
        id={id}
        type="number"
        min={field.minimum}
        max={field.maximum}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} w-40`}
        {...aria}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} w-full`}
        {...aria}
      />
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} required={field.required}>
        {field.name}
      </Label>
      {control}
      <FieldMessage id={errorId} messages={messages} />
    </div>
  );
}

/** Create mode, or edit mode for node: what onSave gets differs. */
type Mode =
  | { node?: undefined; submitted: NodeCreate | undefined; onSave: (body: NodeCreate) => void }
  | { node: Node; submitted?: undefined; onSave: (body: NodePatch) => void };

/**
 * The Add node form ([SPEC-editing-history-01]): the fixed fields, then the chosen type's attribute
 * fields from its attributes_schema ([SPEC-model-03]). Attribute values are kept by name across type
 * changes; the body holds only the selected type's set ones. onSave gets the API body; error is the
 * last save's failure and submitted its body. Nothing here logs a field's value. [NFR-001]
 *
 * With node it edits that node ([SPEC-editing-history-02]): environment, type and id are read-only,
 * the rest start from the node, and onSave gets a NodePatch that always holds every editable field.
 * PATCH replaces every attribute, so the node's attributes the form doesn't render go back unchanged.
 * A 412 shows nothing here: the page shows the stale alert and remounts the form on Reload.
 */
export function NodeForm({
  me,
  environments,
  types,
  teams,
  initialEnvironment,
  pending,
  error,
  ...mode
}: {
  me: Me;
  environments: Environment[];
  types: NodeType[];
  teams: Team[];
  initialEnvironment: string;
  pending: boolean;
  error: unknown;
} & Mode) {
  const { node, submitted } = mode;
  const navigate = useNavigate();
  const base = useId();
  const controlId = (key: FieldKey) => `${base}-${key}`;
  const idInput = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<Values>(() => ({
    environment: node?.environment ?? initialEnvironment,
    type: node?.type ?? "",
    id: node?.id ?? "",
    name: node?.name ?? "",
    description: node?.description ?? "",
    owner: node?.owner ?? "",
    tags: node?.tags ?? [],
  }));
  const [attributes, setAttributes] = useState<Record<string, AttributeValue>>(() =>
    node ? attributeValues(attributeFields(types.find((t) => t.id === node.type)), node.attributes) : {},
  );
  // The chip inputs' text not yet added, by field.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Set by Save, so an empty id shows its message too.
  const [checkId, setCheckId] = useState(false);

  const set = <K extends keyof Values>(key: K) => (v: Values[K]) => setValues((cur) => ({ ...cur, [key]: v }));
  const fields = attributeFields(types.find((t) => t.id === values.type));
  const rendered = new Set<FieldKey>([
    "environment",
    "type",
    "id",
    "name",
    "description",
    "owner",
    "tags",
    ...fields.map((f): FieldKey => `attributes.${f.name}`),
  ]);

  const entries = errorEntries(error, submitted, rendered);
  const messages = new Map<FieldKey, string[]>();
  for (const e of entries) if (e.key) messages.set(e.key, [...(messages.get(e.key) ?? []), e.message]);
  if (!node && (values.id !== "" || checkId) && !idPattern.test(values.id)) messages.set("id", [idMessage]);
  const aria = (key: FieldKey, extra?: string) => {
    const described = [extra, messages.has(key) ? `${controlId(key)}-error` : undefined].filter(Boolean).join(" ");
    return { "aria-invalid": messages.has(key) || undefined, "aria-describedby": described || undefined };
  };

  const isAdmin = me.roles.includes("admin");
  const teamNames = new Map(teams.map((t) => [t.id, t.name]));
  const teamOwners = isAdmin ? teams : me.teams.map((id) => ({ id, name: teamNames.get(id) ?? id }));
  // The node's owner stays selectable while /teams is unknown or lacks it.
  const owners =
    node && !teamOwners.some((t) => t.id === node.owner)
      ? [{ id: node.owner, name: teamNames.get(node.owner) ?? node.owner }, ...teamOwners]
      : teamOwners;
  const noTeams = !isAdmin && me.teams.length === 0;
  const forbidden = error instanceof ApiError && error.status === 403;
  const failed = error !== null && error !== undefined && entries.length === 0 && !forbidden && !(node && isStale(error));

  const focus = (key: FieldKey) => document.getElementById(controlId(key))?.focus();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    // Text still in a chip input counts as a chip.
    const tags = withDraft(values.tags, drafts.tags ?? "");
    const nextAttributes = { ...attributes };
    for (const f of fields) {
      if (f.kind !== "array") continue;
      const current = nextAttributes[f.name];
      nextAttributes[f.name] = withDraft(Array.isArray(current) ? current : [], drafts[`attributes.${f.name}`] ?? "");
    }
    setValues((cur) => ({ ...cur, tags }));
    setAttributes(nextAttributes);
    setDrafts({});
    const attrs = attributesBody(fields, nextAttributes);
    if (mode.node) {
      mode.onSave({
        name: values.name,
        description: values.description,
        owner: values.owner,
        tags,
        attributes: { ...unrenderedAttributes(fields, mode.node.attributes), ...attrs },
      });
      return;
    }
    if (!idPattern.test(values.id)) {
      setCheckId(true);
      idInput.current?.focus();
      return;
    }
    mode.onSave({
      environment: values.environment,
      type: values.type,
      id: values.id,
      name: values.name,
      owner: values.owner,
      ...(values.description !== "" && { description: values.description }),
      ...(tags.length > 0 && { tags }),
      ...(Object.keys(attrs).length > 0 && { attributes: attrs }),
    });
  };

  const onCancel = () => {
    if ((window.history.state as { idx?: number } | null)?.idx) void navigate(-1);
    else if (node) void navigate(nodePath(node.environment, node.id));
    else void navigate(values.environment ? `/?env=${encodeURIComponent(values.environment)}` : "/");
  };

  const textField = (key: "id" | "name", label: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={controlId(key)} required>
        {label}
      </Label>
      <input
        id={controlId(key)}
        ref={key === "id" ? idInput : undefined}
        type="text"
        value={values[key]}
        onChange={(e) => set(key)(e.target.value)}
        className={`${inputClass} w-full`}
        aria-required="true"
        {...aria(key)}
      />
      <FieldMessage id={`${controlId(key)}-error`} messages={messages.get(key)} />
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="flex max-w-3xl flex-col gap-4" noValidate>
      {entries.length > 0 && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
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
      {forbidden && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error.detail ?? (node ? "You can't edit this node" : "You can't add a node for this team")}
        </p>
      )}
      {failed && (
        <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900">
          {node ? "Couldn't save the node" : "Couldn't add the node"}
        </p>
      )}
      {node?.source === "yaml" && (
        <p className="rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm">{yamlMessage}</p>
      )}
      <p className="text-sm text-slate-600">Fields marked * are required</p>
      {node ? (
        <>
          <ReadOnlyField
            id={controlId("environment")}
            label="Environment"
            value={environments.find((e) => e.id === node.environment)?.name ?? node.environment}
          />
          <ReadOnlyField id={controlId("type")} label="Type" value={types.find((t) => t.id === node.type)?.name ?? node.type} />
          <ReadOnlyField id={controlId("id")} label="Id" value={node.id} />
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={controlId("environment")} required>
              Environment
            </Label>
            <select
              id={controlId("environment")}
              className={`${inputClass} w-fit`}
              value={values.environment}
              onChange={(e) => set("environment")(e.target.value)}
              aria-required="true"
              {...aria("environment")}
            >
              {initialEnvironment === "" && <option value="">Choose an environment</option>}
              {environments.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name}
                </option>
              ))}
            </select>
            <FieldMessage id={`${controlId("environment")}-error`} messages={messages.get("environment")} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={controlId("type")} required>
              Type
            </Label>
            <select
              id={controlId("type")}
              className={`${inputClass} w-fit`}
              value={values.type}
              onChange={(e) => set("type")(e.target.value)}
              aria-required="true"
              {...aria("type")}
            >
              <option value="">Choose a type</option>
              {kinds.map(([kind, label]) => {
                const ofKind = types.filter((t) => t.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
                if (ofKind.length === 0) return null;
                return (
                  <optgroup key={kind} label={label}>
                    {ofKind.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <FieldMessage id={`${controlId("type")}-error`} messages={messages.get("type")} />
          </div>
          {textField("id", "Id")}
        </>
      )}
      {textField("name", "Name")}
      <div className="flex flex-col gap-1">
        <Label htmlFor={controlId("description")}>Description</Label>
        <textarea
          id={controlId("description")}
          rows={4}
          value={values.description}
          onChange={(e) => set("description")(e.target.value)}
          className={`${inputClass} w-full`}
          {...aria("description")}
        />
        <FieldMessage id={`${controlId("description")}-error`} messages={messages.get("description")} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={controlId("owner")} required>
          Owner
        </Label>
        {noTeams && (
          <p id={`${controlId("owner")}-hint`} className="text-sm text-slate-600">
            You aren&apos;t in any team; ask an admin to add you to one
          </p>
        )}
        <select
          id={controlId("owner")}
          className={`${inputClass} w-fit`}
          value={values.owner}
          disabled={noTeams}
          onChange={(e) => set("owner")(e.target.value)}
          aria-required="true"
          {...aria("owner", noTeams ? `${controlId("owner")}-hint` : undefined)}
        >
          <option value="">Choose a team</option>
          {owners.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <FieldMessage id={`${controlId("owner")}-error`} messages={messages.get("owner")} />
      </div>
      <div className="flex flex-col gap-1">
        <ChipInput
          id={controlId("tags")}
          name="Tags"
          label="Tags"
          values={values.tags}
          draft={drafts.tags ?? ""}
          onValues={set("tags")}
          onDraft={(v) => setDrafts((cur) => ({ ...cur, tags: v }))}
          invalid={messages.has("tags")}
          describedBy={messages.has("tags") ? `${controlId("tags")}-error` : undefined}
        />
        <FieldMessage id={`${controlId("tags")}-error`} messages={messages.get("tags")} />
      </div>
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
        <button type="submit" className={buttonClass} disabled={pending || noTeams}>
          Save
        </button>
        <button type="button" className={secondaryButtonClass} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
