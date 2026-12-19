import { useEffect, useRef, useState } from "react";

import { ContextMenu } from "../components/ContextMenu";
import { downloadBlob } from "../components/download";
import { layoutGraph } from "../graph/layout";
import { toDrawio } from "./export/drawio";
import { exportFileName } from "./export/fileName";
import type { ExportInput, Positions } from "./export/input";
import { toMermaid } from "./export/mermaid";
import { toPng } from "./export/png";
import { toSvg } from "./export/svg";
import { type LandscapeFlow, landscapeLayout, nodeHeight, nodeWidth } from "./flow";

type Format = "svg" | "png" | "mmd" | "drawio";

/** A secondary control like the header row's toggles and select, not a primary action. */
const exportClass =
  "rounded-md border border-slate-300 bg-white px-3 py-1 text-sm font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900";

const formats: { label: string; ext: Format; type: string }[] = [
  { label: "SVG", ext: "svg", type: "image/svg+xml;charset=utf-8" },
  { label: "PNG", ext: "png", type: "image/png" },
  { label: "Mermaid", ext: "mmd", type: "text/plain;charset=utf-8" },
  { label: "draw.io", ext: "drawio", type: "application/vnd.jgraph.mxfile" },
];

/** The same ELK layout as the canvas; on a failure, the grid from toLandscapeFlow, as the canvas keeps. */
async function positionsOf(flow: LandscapeFlow): Promise<Positions> {
  const nodes = await layoutGraph(flow.nodes, flow.edges, { width: nodeWidth, height: nodeHeight }, landscapeLayout).catch(
    () => flow.nodes,
  );
  return new Map(nodes.map((n) => [n.id, n.position]));
}

async function build(ext: Format, input: ExportInput, flow: LandscapeFlow): Promise<string | Blob> {
  if (ext === "mmd") return toMermaid(input);
  const positions = await positionsOf(flow);
  if (ext === "drawio") return toDrawio(input, positions);
  const svg = toSvg(input, positions);
  return ext === "png" ? toPng(svg) : svg;
}

/**
 * The landscape's Export button and menu: SVG, PNG, Mermaid or draw.io of what the page shows, built
 * in the browser and downloaded as architecture-<env>-<yyyy-mm-dd>.<ext>; nothing is sent to the API.
 * A PNG the browser can't draw shows an error instead. [SPEC-landscape-view-07]
 */
export function LandscapeExport({ input, flow }: { input: ExportInput; flow: LandscapeFlow }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  const onOpen = () => {
    const rect = button.current!.getBoundingClientRect();
    setMenu({ x: rect.left, y: rect.bottom + 4 });
  };
  const onClose = () => {
    setMenu(null);
    button.current?.focus();
  };

  // The menu sits at a viewport position: it closes when the page scrolls, as the impact canvas's does.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("scroll", close);
    return () => window.removeEventListener("scroll", close);
  }, [menu]);

  const onExport = async (ext: Format, type: string) => {
    setFailed(false);
    const at = new Date();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let content: string | Blob;
    try {
      content = await build(ext, input, flow);
    } catch {
      // Only the PNG can fail; the error itself may not be shown. [NFR-001]
      setFailed(true);
      return;
    }
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    downloadBlob(blob, exportFileName(input.env, ext, at, timeZone));
  };

  return (
    <div className="flex items-center gap-2">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        className={exportClass}
        onClick={onOpen}
      >
        Export
      </button>
      {failed && (
        <p role="alert" className="text-sm text-red-800">
          Couldn&apos;t export the PNG
        </p>
      )}
      {menu && (
        <ContextMenu
          position={menu}
          onClose={onClose}
          items={formats.map(({ label, ext, type }) => ({ label, onSelect: () => void onExport(ext, type) }))}
        />
      )}
    </div>
  );
}
