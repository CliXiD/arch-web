import type { Impact } from "../api/impact";
import { labelOf } from "./criticality";
import { pathText, type Side } from "./ImpactList";
import { groupByTeam, pathLookups } from "./teams";

/** What an impact report is built from ([SPEC-impact-analysis-06]). */
export type ReportInput = {
  impact: Impact;
  env: string;
  /** The CR reference; empty when not set. */
  cr: string;
  /** The analyst's display name; undefined while /me is not loaded or failed. */
  analyst: string | undefined;
  /** null is unlimited. */
  maxDepth: number | null;
  /** The names of the selected edge types; null when every type is selected. */
  edgeTypes: string[] | null;
  at: Date;
  /** An IANA time zone name, e.g. "Asia/Bangkok". */
  timeZone: string;
};

/**
 * Text made safe to interpolate into Markdown: line breaks and runs of whitespace become one space,
 * and Markdown punctuation is backslash-escaped, so it can't add headings, links, HTML or list items.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/\s+/g, " ").replace(/[\\`*_{}[\]()#+\-.!|<>]/g, "\\$&");
}

/** The date ("yyyy-mm-dd") and time ("HH:mm") of at in timeZone. */
export function localDateTime(at: Date, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/** The report's metadata as label and value pairs; text passes through escape (none by default). */
export function reportMetadata(
  { impact, env, cr, analyst, maxDepth, edgeTypes, at, timeZone }: ReportInput,
  escape: (text: string) => string = (text) => text,
): { label: string; value: string }[] {
  const { date, time } = localDateTime(at, timeZone);
  const root = impact.root;
  return [
    { label: "CR reference", value: cr ? escape(cr) : "Not set" },
    { label: "Date", value: `${date} ${time} (${escape(timeZone)})` },
    { label: "Analyst", value: analyst ? escape(analyst) : "Unknown" },
    { label: "Environment", value: escape(env) },
    { label: "Node", value: `${escape(root.name)} (${escape(root.id)}), criticality ${labelOf(root.criticality)}` },
    { label: "Maximum depth", value: maxDepth === null ? "Unlimited" : String(maxDepth) },
    { label: "Edge types", value: edgeTypes === null ? "All" : edgeTypes.map(escape).join(", ") },
  ];
}

function section(impact: Impact, side: Side, heading: string, empty: string): string[] {
  const { edges, names } = pathLookups(impact);
  const entries = impact[side];
  if (entries.length === 0) return [`## ${heading}`, "", empty];
  return [
    `## ${heading}`,
    ...groupByTeam(entries).flatMap(([team, members]) => [
      "",
      `### ${escapeMarkdown(team)} (${impact.by_team[team]?.[side] ?? 0})`,
      "",
      ...members.map(
        (e) =>
          `- ${escapeMarkdown(e.node.name)} (${escapeMarkdown(e.node.id)}): distance ${e.distance}, ` +
          `criticality ${labelOf(e.node.criticality)}${e.node.lifecycle === "retired" ? ", retired" : ""}, ` +
          `path ${escapeMarkdown(pathText(e.via, edges, names))}`,
      ),
    ]),
  ];
}

/** The impact report as Markdown: title, metadata, then upstream and downstream by team. */
export function impactReport(input: ReportInput): string {
  const { impact, env } = input;
  const root = `${escapeMarkdown(impact.root.name)} (${escapeMarkdown(impact.root.id)})`;
  return [
    `# Impact analysis: ${root} in ${escapeMarkdown(env)}`,
    "",
    ...reportMetadata(input, escapeMarkdown).map(({ label, value }) => `- ${label}: ${value}`),
    "",
    ...section(
      impact,
      "upstream",
      "Upstream (impacted)",
      `Nothing depends on ${escapeMarkdown(impact.root.name)} in ${escapeMarkdown(env)}`,
    ),
    "",
    ...section(impact, "downstream", "Downstream (dependencies)", "No dependencies"),
    "",
  ].join("\n");
}

/** The report's file name, impact-<env>-<id>-<yyyy-mm-dd>.md, with characters unsafe in a file name as "-". */
export function reportFileName(env: string, id: string, at: Date, timeZone: string): string {
  const safe = (text: string) => text.replace(/[^A-Za-z0-9._-]/g, "-");
  return `impact-${safe(env)}-${safe(id)}-${localDateTime(at, timeZone).date}.md`;
}
