import type { Log } from "./action.js";

interface Area {
  name: string;
  code: string[];
  docs: string;
}

const DOC_EXT = /\.(md|mdx|rst|adoc|txt)$/i;
const DOC_ROOTS = new Set(["docs", "doc"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "vendor", "test", "tests", "__tests__", "spec", "fixtures"]);
// Folders that hold code in general rather than one area of it.
const CONTAINERS = new Set(["src", "lib", "app", "source", "packages", "pkg", "cmd", "internal"]);

function key(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** `auth` matches `authentication` and `api` matches `apis`, but very short names only match exactly. */
function sameTopic(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!short) return false;
  return short === long || (short.length >= 3 && long.startsWith(short));
}

function title(name: string): string {
  const words = name.replace(/[-_.]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function codeFolders(paths: string[]): Map<string, string> {
  const folders = new Map<string, string>();
  for (const path of paths) {
    const parts = path.split("/");
    if (parts.length < 2 || DOC_ROOTS.has(parts[0]!) || DOC_EXT.test(path)) continue;
    for (let i = 1; i < parts.length; i++) {
      const name = parts[i - 1]!;
      if (name.startsWith(".") || SKIP_DIRS.has(name)) break;
      if (CONTAINERS.has(name)) continue;
      folders.set(parts.slice(0, i).join("/"), name);
    }
  }
  return folders;
}

function docTopics(paths: string[]): { name: string; docs: string }[] {
  const folders = new Map<string, string>();
  const files: { name: string; docs: string }[] = [];
  for (const path of paths) {
    const parts = path.split("/");
    if (parts.length < 2 || !DOC_ROOTS.has(parts[0]!) || !DOC_EXT.test(path)) continue;
    for (let i = 2; i < parts.length; i++) folders.set(`${parts.slice(0, i).join("/")}/**`, parts[i - 1]!);
    const base = parts.at(-1)!.replace(DOC_EXT, "");
    if (!/^(index|readme)$/i.test(base)) files.push({ name: base, docs: path });
  }
  return [...[...folders].map(([docs, name]) => ({ name, docs })), ...files];
}

/**
 * Pairs code folders with docs that share their name, like `src/auth/` with
 * `docs/authentication.md`. Doc folders are tried before single files, and a file
 * inside a doc folder that already matched the same code is left out.
 */
export function suggestAreas(paths: string[]): Area[] {
  const folders = codeFolders(paths);
  const areas: Area[] = [];
  for (const topic of docTopics(paths)) {
    const matched = [...folders].filter(([, name]) => sameTopic(key(name), key(topic.name))).map(([f]) => f);
    // Keep the outermost folders: src/auth/** already covers src/auth/auth/**.
    const outer = matched.filter((f) => !matched.some((other) => f.startsWith(`${other}/`))).sort();
    if (outer.length === 0) continue;
    const code = outer.map((f) => `${f}/**`);
    const covered = areas.some(
      (a) => a.docs.endsWith("/**") && topic.docs.startsWith(a.docs.slice(0, -2)) && code.every((c) => a.code.includes(c)),
    );
    if (!covered) areas.push({ name: title(topic.name), code, docs: topic.docs });
  }
  return areas;
}

function yamlValue(values: string[]): string {
  const quoted = values.map((v) => JSON.stringify(v));
  return quoted.length === 1 ? quoted[0]! : `[${quoted.join(", ")}]`;
}

export function suggestionYaml(areas: Area[]): string {
  const lines = ["# Suggested by docs-drift-check from folder and doc names. Check each area before using it.", "mappings:"];
  for (const area of areas) {
    lines.push(`  - name: ${JSON.stringify(area.name)}`);
    lines.push(`    code: ${yamlValue(area.code)}`);
    lines.push(`    docs: ${yamlValue([area.docs])}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function runSuggest(paths: string[], truncated: boolean, configPath: string, log: Log): Promise<string> {
  if (truncated) log.warning("The repository is too large to list in one request, so some folders were left out.");
  const areas = suggestAreas(paths);
  if (areas.length === 0) {
    log.notice("No code folder shares a name with a doc, so there is nothing to suggest. Write the mapping by hand.");
    log.setOutput("suggestion", "");
    return "";
  }
  const yaml = suggestionYaml(areas);
  log.setOutput("suggestion", yaml);
  await log.summary(
    `### Suggested ${configPath}\n\nFound ${areas.length} area${areas.length === 1 ? "" : "s"} where a code folder and a doc share a name. ` +
      `Review them, then save this as \`${configPath}\`.\n\n\`\`\`yaml\n${yaml}\`\`\``,
  );
  log.info(yaml);
  return yaml;
}
