import { describe, expect, it } from "vitest";

import { ordersApiImpact, ordersDbImpact } from "../test/impact";
import { escapeMarkdown, impactReport, reportFileName, type ReportInput } from "./report";

const at = new Date("2026-12-19T07:05:00Z");

const input: ReportInput = {
  impact: ordersApiImpact,
  env: "prod",
  cr: "CHG-1234",
  analyst: "Editor Local",
  maxDepth: 3,
  edgeTypes: ["Calls", "Runs on", "Stores data in"],
  at,
  timeZone: "UTC",
};

describe("impactReport", () => {
  it("builds the report with metadata, then upstream and downstream by team", () => {
    expect(impactReport(input)).toMatchSnapshot();
  });

  it.each<{ name: string; input: Partial<ReportInput>; lines: string[]; absent?: string[] }>([
    {
      name: "an empty upstream says nothing depends on the node, an empty downstream No dependencies",
      input: { impact: ordersDbImpact },
      lines: [
        "# Impact analysis: Orders DB (orders\\-db) in prod",
        "- Node: Orders DB (orders\\-db), criticality Critical",
        "### orders (1)",
        "- Orders API (orders\\-api): distance 1, criticality Not set, path Orders API → stores\\_data\\_in → Orders DB",
        "### shop (1)",
        "- Web shop (web\\-shop): distance 2, criticality High, retired, path Web shop → calls → Orders API → stores\\_data\\_in → Orders DB",
        "No dependencies",
      ],
      absent: ["Nothing depends on"],
    },
    {
      name: "unrestricted filters, no CR reference and an unknown analyst",
      input: { cr: "", analyst: undefined, maxDepth: null, edgeTypes: null },
      lines: ["- CR reference: Not set", "- Analyst: Unknown", "- Maximum depth: Unlimited", "- Edge types: All"],
    },
    {
      name: "the date and time in the given time zone, named",
      input: { timeZone: "Asia/Bangkok" },
      lines: ["- Date: 2026-12-19 14:05 (Asia/Bangkok)"],
    },
    {
      name: "a CR reference with Markdown and HTML stays escaped text on its line",
      input: { cr: "# [x](http://e) <b>|\n- item" },
      lines: ["- CR reference: \\# \\[x\\]\\(http://e\\) \\<b\\>\\| \\- item"],
      absent: ["<b>", "\n# [x]", "\n- item"],
    },
  ])("$name", ({ input: overrides, lines, absent = [] }) => {
    const report = impactReport({ ...input, ...overrides });
    const reportLines = report.split("\n");
    for (const line of lines) expect(reportLines).toContain(line);
    for (const text of absent) expect(report).not.toContain(text);
    expect(reportLines.some((l) => l.startsWith("# [x]"))).toBe(false);
  });
});

describe("escapeMarkdown", () => {
  it.each([
    ["plain text", "Orders API", "Orders API"],
    ["Markdown punctuation", "\\`*_{}[]()#+-.!|<>", "\\\\\\`\\*\\_\\{\\}\\[\\]\\(\\)\\#\\+\\-\\.\\!\\|\\<\\>"],
    ["line breaks and whitespace runs", "a\r\n\n  b\tc", "a b c"],
  ])("escapes %s", (_, text, escaped) => {
    expect(escapeMarkdown(text)).toBe(escaped);
  });
});

describe("reportFileName", () => {
  it.each([
    ["prod", "orders-api", "UTC", "impact-prod-orders-api-2026-12-19.md"],
    ["prod", "orders-api", "Pacific/Kiritimati", "impact-prod-orders-api-2026-12-19.md"],
    ["prod", "orders-api", "America/Los_Angeles", "impact-prod-orders-api-2026-12-18.md"],
    ["pre prod", "a/b:c?é", "UTC", "impact-pre-prod-a-b-c---2026-12-19.md"],
  ])("names %s/%s in %s", (env, id, timeZone, name) => {
    expect(reportFileName(env, id, at, timeZone)).toBe(name);
  });
});
