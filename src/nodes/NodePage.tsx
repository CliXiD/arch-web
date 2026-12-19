import type { ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { ApiError } from "../api/me";
import { type Node, useNode, useNodeEdges, useNodeHistory } from "../api/nodes";
import { formatTime } from "../changes/format";
import { buttonClass } from "../components/StatusMessage";
import { impactPath } from "../impact/paths";
import { Attributes } from "./Attributes";
import { EdgeTable } from "./EdgeTable";
import { HistoryPanel } from "./HistoryPanel";
import { NodeTabs, type TabId, tabOf } from "./NodeTabs";
import { formatRelative } from "./relativeTime";

const placeholder = "The focus graph is coming with the next release";

function Details({ node }: { node: Node }) {
  const rows: [string, ReactNode][] = [
    ["Id", node.id],
    ["Environment", node.environment],
    ["Kind", node.kind],
    ["Type", node.type],
    ["Owner team", node.owner],
    [
      "Tags",
      node.tags.length === 0 ? (
        "None"
      ) : (
        <ul className="flex flex-wrap gap-1">
          {node.tags.map((tag) => (
            <li key={tag} className="rounded border border-slate-300 px-1.5 py-0.5 text-xs">
              {tag}
            </li>
          ))}
        </ul>
      ),
    ],
    ["Description", node.description === "" ? "None" : node.description],
    ["Source", node.source],
    [
      "Last change",
      <time key="time" dateTime={node.updated_at}>
        {formatRelative(node.updated_at)} ({formatTime(node.updated_at)})
      </time>,
    ],
  ];

  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-medium">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EdgesPanel({ env, outgoing, incoming }: { env: string; outgoing: EdgesQuery; incoming: EdgesQuery }) {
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
  return (
    <div className="flex flex-col gap-6">
      <EdgeTable env={env} edges={outgoing.data} direction="outgoing" />
      <EdgeTable env={env} edges={incoming.data} direction="incoming" />
    </div>
  );
}

type EdgesQuery = ReturnType<typeof useNodeEdges>;

/**
 * /nodes/:env/:id: a node's details and attributes, with Overview, Edges and History tabs (the
 * active one in ?tab=) and an Impact action. The Edges tab lists every outgoing and incoming edge,
 * the list alternative to the focus graph; the History tab lists the change entries of the node and
 * its edges, newest first. [SPEC-app-focus-view-01], -04, -05, [NFR-006], [SPEC-editing-history-07]
 */
export function NodePage() {
  const { env = "", id = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabOf(searchParams.get("tab"));
  const node = useNode(env, id);
  const edgesEnabled = tab === "edges" && node.isSuccess;
  const outgoing = useNodeEdges(env, id, "from", edgesEnabled);
  const incoming = useNodeEdges(env, id, "to", edgesEnabled);
  const history = useNodeHistory(env, id, tab === "history" && node.isSuccess);

  const onSelect = (next: TabId) =>
    setSearchParams(
      (params) => {
        const updated = new URLSearchParams(params);
        if (next === "overview") updated.delete("tab");
        else updated.set("tab", next);
        return updated;
      },
      { replace: true },
    );

  if (node.isPending) {
    return (
      <p role="status" className="text-sm text-slate-600">
        Loading {id}…
      </p>
    );
  }
  if (node.error instanceof ApiError && node.error.status === 404) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>
          Node {env}/{id} not found
        </p>
        <Link to="/" className={buttonClass}>
          Go to the landscape
        </Link>
      </div>
    );
  }
  if (node.isError) {
    return (
      <div role="alert" className="flex items-center gap-3">
        <p>Couldn&apos;t load node {id}</p>
        <button type="button" className={buttonClass} onClick={() => void node.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl font-semibold">{node.data.name}</h2>
        <Link to={impactPath(env, id)} className={buttonClass}>
          Impact
        </Link>
      </div>
      <Details node={node.data} />
      <section aria-labelledby="node-attributes" className="flex flex-col gap-2">
        <h3 id="node-attributes" className="text-base font-semibold">
          Attributes
        </h3>
        <Attributes attributes={node.data.attributes} empty="No attributes" />
      </section>
      <NodeTabs active={tab} onSelect={onSelect}>
        {tab === "edges" ? (
          <EdgesPanel env={env} outgoing={outgoing} incoming={incoming} />
        ) : tab === "history" ? (
          <HistoryPanel history={history} />
        ) : (
          <p className="text-sm text-slate-600">{placeholder}</p>
        )}
      </NodeTabs>
    </div>
  );
}
