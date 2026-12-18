import * as core from "@actions/core";
import * as github from "@actions/github";
import { run, type GitHubApi, type Inputs, type Log, type PullRequest } from "./action.js";
import { runSuggest } from "./suggest.js";

const log: Log = {
  info: core.info,
  notice: (m) => core.notice(m),
  warning: (m) => core.warning(m),
  setFailed: core.setFailed,
  setOutput: core.setOutput,
  summary: async (markdown) => {
    await core.summary.addRaw(markdown, true).write();
  },
};

async function suggest(): Promise<void> {
  const { owner, repo } = github.context.repo;
  const octokit = github.getOctokit(core.getInput("github-token", { required: true }));
  const { data } = await octokit.rest.git.getTree({ owner, repo, tree_sha: github.context.sha, recursive: "true" });
  const paths = data.tree.filter((e) => e.type === "blob" && e.path).map((e) => e.path!);
  await runSuggest(paths, data.truncated, core.getInput("config") || ".github/docs-map.yml", log);
}

async function main(): Promise<void> {
  const mode = core.getInput("mode") || "warn";
  if (mode === "suggest") return suggest();
  if (mode !== "warn" && mode !== "strict") {
    core.setFailed(`mode must be 'warn', 'strict' or 'suggest', got '${mode}'`);
    return;
  }

  const payload = github.context.payload.pull_request;
  if (!payload) {
    core.warning("docs-drift-check only runs on pull_request events. Nothing to do.");
    return;
  }
  const minLines = core.getInput("min-changed-lines") || "0";
  if (!/^\d+$/.test(minLines)) {
    core.setFailed(`min-changed-lines must be a whole number, got '${minLines}'`);
    return;
  }
  const inputs: Inputs = {
    configPath: core.getInput("config") || ".github/docs-map.yml",
    mode,
    skipLabel: core.getInput("skip-label") || "docs-not-needed",
    comment: core.getBooleanInput("comment"),
    minChangedLines: Number(minLines),
    mentionOwners: core.getBooleanInput("mention-owners"),
  };

  const { owner, repo } = github.context.repo;
  const pr: PullRequest = {
    serverUrl: github.context.serverUrl,
    owner,
    repo,
    number: payload.number,
    baseSha: payload.base.sha,
    headSha: payload.head.sha,
    labels: (payload.labels ?? []).map((l: { name: string }) => l.name),
    author: payload.user?.login,
  };

  const octokit = github.getOctokit(core.getInput("github-token", { required: true }));
  const api: GitHubApi = {
    async readFile(path, ref) {
      try {
        const res = await octokit.rest.repos.getContent({ owner, repo, path, ref });
        const data = res.data as { type?: string; content?: string; encoding?: string };
        if (data.type !== "file" || typeof data.content !== "string") return null;
        return Buffer.from(data.content, (data.encoding as BufferEncoding) || "base64").toString("utf8");
      } catch (err) {
        if ((err as { status?: number }).status === 404) return null;
        throw err;
      }
    },
    async changedFiles() {
      const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
        owner,
        repo,
        pull_number: pr.number,
        per_page: 100,
      });
      return files.map((f) => ({ path: f.filename, previousPath: f.previous_filename, changes: f.changes }));
    },
    async listComments() {
      const comments = await octokit.paginate(octokit.rest.issues.listComments, {
        owner,
        repo,
        issue_number: pr.number,
        per_page: 100,
      });
      return comments.map((c) => ({ id: c.id, body: c.body ?? "" }));
    },
    async createComment(body) {
      await octokit.rest.issues.createComment({ owner, repo, issue_number: pr.number, body });
    },
    async updateComment(id, body) {
      await octokit.rest.issues.updateComment({ owner, repo, comment_id: id, body });
    },
  };

  await run(inputs, pr, api, log);
}

main().catch((err: unknown) => {
  core.setFailed(err instanceof Error ? err.message : String(err));
});
