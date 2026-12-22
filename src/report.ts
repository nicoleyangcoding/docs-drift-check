import type { Log } from "./action.js";
import { ConfigError, parseConfig, type Config, type Mapping } from "./config.js";
import { findDrift, type ChangedFile } from "./drift.js";

export interface MergedPull {
  number: number;
  url: string;
  labels: string[];
  files: ChangedFile[];
}

export interface AreaCount {
  name: string;
  /** Merged pull requests that changed the area's code but not its docs. */
  drifted: number;
  /** Of those, the ones marked with the skip label. */
  skipped: number;
  pulls: { number: number; url: string }[];
}

export interface ReportInputs {
  configPath: string;
  skipLabel: string;
  minChangedLines: number;
  days: number;
}

export interface ReportApi {
  readFile(path: string): Promise<string | null>;
  mergedPulls(since: Date): Promise<{ pulls: MergedPull[]; truncated: boolean }>;
}

const MAX_LINKS = 5;

/** Areas that drifted at least once, most often first. Ties keep the mapping file's order. */
export function countDrift(config: Config, pulls: MergedPull[], skipLabel: string, minChangedLines = 0): AreaCount[] {
  // Keyed by mapping rather than name, since two mappings may share a name.
  const counts = new Map<Mapping, AreaCount>(
    config.mappings.map((m) => [m, { name: m.name, drifted: 0, skipped: 0, pulls: [] }]),
  );
  for (const pull of pulls) {
    const skipped = pull.labels.includes(skipLabel);
    for (const d of findDrift(config, pull.files, minChangedLines)) {
      const count = counts.get(d.mapping)!;
      count.drifted++;
      if (skipped) count.skipped++;
      count.pulls.push({ number: pull.number, url: pull.url });
    }
  }
  return [...counts.values()].filter((c) => c.drifted > 0).sort((a, b) => b.drifted - a.drifted);
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ");
}

export function reportMarkdown(counts: AreaCount[], pullCount: number, days: number): string {
  const period = days === 1 ? "the last day" : `the last ${days} days`;
  const merged = `${pullCount} pull request${pullCount === 1 ? "" : "s"} merged in ${period}`;
  if (counts.length === 0) return `### Docs drift report\n\nNo area drifted across ${merged}.`;
  const rows = counts.map((c) => {
    const links = c.pulls.slice(0, MAX_LINKS).map((p) => `[#${p.number}](${p.url})`);
    const extra = c.pulls.length - MAX_LINKS;
    const list = links.join(", ") + (extra > 0 ? ` and ${extra} more` : "");
    return `| ${cell(c.name)} | ${c.drifted} | ${c.skipped} | ${list} |`;
  });
  return [
    "### Docs drift report",
    "",
    `Areas whose code changed without their docs, across ${merged}.`,
    "",
    "| Area | Times | Marked not needed | Pull requests |",
    "| --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

export async function runReport(
  inputs: ReportInputs,
  api: ReportApi,
  log: Log,
  now = new Date(),
): Promise<AreaCount[] | null> {
  const text = await api.readFile(inputs.configPath);
  if (text === null) {
    log.setFailed(`No config found at ${inputs.configPath}. The report needs the same mapping file as the check.`);
    return null;
  }
  let config;
  try {
    config = parseConfig(text, inputs.configPath);
  } catch (err) {
    if (err instanceof ConfigError) {
      log.setFailed(`${inputs.configPath}: ${err.message}`);
      return null;
    }
    throw err;
  }

  const since = new Date(now.getTime() - inputs.days * 24 * 60 * 60 * 1000);
  const { pulls, truncated } = await api.mergedPulls(since);
  if (truncated) log.warning(`Only the ${pulls.length} most recently merged pull requests were checked.`);
  const counts = countDrift(config, pulls, inputs.skipLabel, inputs.minChangedLines);
  log.setOutput("report", JSON.stringify(counts.map(({ name, drifted, skipped }) => ({ name, drifted, skipped }))));
  const markdown = reportMarkdown(counts, pulls.length, inputs.days);
  await log.summary(markdown);
  log.info(markdown);
  return counts;
}
