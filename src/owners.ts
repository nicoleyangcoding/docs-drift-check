import { minimatch } from "minimatch";

/** GitHub uses the first of these that exists. */
export const CODEOWNERS_PATHS = [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"];

export interface OwnerRule {
  glob: string;
  /** Also match everything inside a folder of that name. */
  folder: boolean;
  owners: string[];
}

// Users and teams only. Email owners can't be mentioned in a comment.
const HANDLE = /^@[\w-]+(\/[\w.-]+)?$/;
const OPTIONS = { dot: true, nocomment: true, nonegate: true };

/**
 * CODEOWNERS patterns follow gitignore rules: a pattern with a slash at the start or in
 * the middle is relative to the repository root, any other pattern matches at any depth,
 * and a pattern that names a folder covers everything inside it. Unlike gitignore, a
 * wildcard at the end stays in its folder: `docs/*` doesn't own `docs/guides/intro.md`.
 */
function toGlob(pattern: string): string {
  const anchored = pattern.startsWith("/") || pattern.slice(0, -1).includes("/");
  let glob = pattern.replace(/^\//, "");
  if (glob.endsWith("/")) glob += "**";
  return anchored ? glob : `**/${glob}`;
}

export function parseCodeowners(text: string): OwnerRule[] {
  const rules: OwnerRule[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) continue;
    const [pattern, ...owners] = line.split(/\s+/) as [string, ...string[]];
    if (pattern.startsWith("!")) continue;
    const glob = toGlob(pattern.replace(/^\\#/, "#"));
    const folder = !/[*?]/.test(glob.split("/").pop() ?? "");
    rules.push({ glob, folder, owners: owners.filter((o) => HANDLE.test(o)) });
  }
  return rules;
}

/** The last matching rule wins, as on GitHub. A matching rule with no owners leaves the file unowned. */
export function ownersOf(rules: OwnerRule[], path: string): string[] {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]!;
    const inside = rule.folder && minimatch(path, `${rule.glob}/**`, OPTIONS);
    if (inside || minimatch(path, rule.glob, OPTIONS)) return rule.owners;
  }
  return [];
}

/** Owners of the given doc paths, sorted and without the pull request's author. */
export function docOwners(rules: OwnerRule[], docs: string[], author = ""): string[] {
  const skip = `@${author}`.toLowerCase();
  const owners = new Set(docs.flatMap((doc) => ownersOf(rules, doc)));
  return [...owners].filter((o) => o.toLowerCase() !== skip).sort();
}
