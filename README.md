# Docs Drift Check

A GitHub Action that notices when a pull request changes code but not the docs that describe it, and leaves one polite comment.

Docs go stale one pull request at a time, and reviewers rarely remember which page covers which code. You write that down once in a small mapping file, and the action reminds people at the moment they can still fix it.

> ### Docs may need an update
>
> This pull request changes code that has related documentation, but the docs below weren't changed.
>
> | Area | Changed code | Docs to check |
> | --- | --- | --- |
> | Authentication | `src/auth/login.ts`, `src/auth/session.ts` | `docs/authentication.md` |
>
> If the docs are still accurate, add the `docs-not-needed` label and this check will pass.

## Quick start

**1. Add `.github/docs-map.yml`:**

```yaml
mappings:
  - name: Authentication
    code: "src/auth/**"
    docs: docs/authentication.md

  - name: Public API
    code: ["src/api/**", "src/routes/**"]
    docs: [docs/api.md, README.md]
```

**2. Add `.github/workflows/docs-drift.yml`:**

```yaml
name: Docs drift
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled, unlabeled]

permissions:
  contents: read
  pull-requests: write

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: nicoleyangcoding/docs-drift-check@v1
```

That's all. No checkout step is needed: the action reads everything through the GitHub API.

## How it decides

- A mapping is **triggered** when the pull request changes, adds, deletes or renames a file matching its `code` patterns.
- It counts as **updated** if the same pull request changes any one of its `docs`. With `require: all`, every entry in `docs` needs a change, and the comment lists only the ones still missing.
- With `min-changed-lines` set, a mapping is only triggered when its changed code adds up to at least that many lines (added plus deleted), so typo fixes and one-line tweaks pass quietly. A pure rename counts as zero lines.
- Triggered but not updated means drift, and the action comments. Each doc in the comment links to that file as of the pull request's latest commit (globs are listed as plain text).
- Later pushes edit the same comment instead of adding new ones. When the docs get updated, the comment changes to "Docs look up to date". The action never comments when there was nothing to say.

## Configuration

`.github/docs-map.yml`:

| Key | Meaning |
| --- | --- |
| `mappings` | List of areas to watch. Required. |
| `mappings[].code` | Glob or list of globs for the code in that area. |
| `mappings[].docs` | File, glob or list of the docs that describe it. |
| `mappings[].name` | Label shown in the comment. Optional. |
| `mappings[].require` | `any` (default): changing one of the docs is enough. `all`: each entry in `docs` must be changed (a glob entry is satisfied by any file it matches). Optional. |
| `ignore` | Globs that never trigger a mapping, like tests: `["**/*.test.ts"]`. Optional. |

### One line per area

If you'd rather skip YAML, point `config` at a file whose name doesn't end in `.yml` or `.yaml`, such as `.github/docs-map`, and write one area per line, like CODEOWNERS: a code glob, then the docs that describe it.

```
# Code glob        Docs (changing any one is enough)
src/auth/**        docs/authentication.md
src/api/**         docs/api.md README.md

# Lines starting with ! never trigger an area
!**/*.test.ts
```

Each line works like a YAML mapping with a single `code` glob and `require: any`. Use the YAML format when you need names or `require: all`.

### Getting a starting map

Not sure where to begin? Run the action once in `suggest` mode. It looks for code folders and docs that share a name, like `src/auth/` and `docs/authentication.md`, and writes a proposed mapping file to the job summary:

```yaml
name: Suggest docs map
on: workflow_dispatch

permissions:
  contents: read

jobs:
  suggest:
    runs-on: ubuntu-latest
    steps:
      - uses: nicoleyangcoding/docs-drift-check@v1
        with:
          mode: suggest
```

Only docs under `docs/` or `doc/` are considered, and tests, `node_modules`, build output and hidden folders are skipped. It's a guess from names, so read each area before you commit it. The same YAML is in the `suggestion` output.

### Weekly drift report

To see which areas drift most often, run the action on a schedule in `report` mode. It checks every pull request merged in the last `days` days (7 by default) against the mapping file on the default branch, and writes a table to the job summary:

```yaml
name: Docs drift report
on:
  schedule:
    - cron: "0 9 * * 1"
  workflow_dispatch:

permissions:
  contents: read
  pull-requests: read

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: nicoleyangcoding/docs-drift-check@v1
        with:
          mode: report
```

| Area | Times | Marked not needed | Pull requests |
| --- | --- | --- | --- |
| Authentication | 3 | 1 | #412, #418, #425 |
| API | 1 | 0 | #420 |

An area that keeps showing up here, with few "not needed" labels, probably has docs that are falling behind. The same counts are in the `report` output as JSON, so a later step can post them wherever your team looks. At most 200 pull requests are checked per run.

Patterns use [minimatch](https://github.com/isaacs/minimatch) syntax: `*` matches within a folder and `**` matches across folders.

The mapping file is read from the **base branch**, so a pull request can't loosen its own check. If the base branch has no mapping file yet (for example, in the pull request that adds it), the pull request's copy is used.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `config` | `.github/docs-map.yml` | Path to the mapping file. Names not ending in `.yml` or `.yaml` use the [one-line format](#one-line-per-area). |
| `mode` | `warn` | `warn` only comments. `strict` also fails the check. `suggest` [proposes a mapping file](#getting-a-starting-map) instead. `report` [counts recent drift](#weekly-drift-report). |
| `skip-label` | `docs-not-needed` | Pull requests with this label pass. |
| `min-changed-lines` | `0` | Skip an area when its code changes total fewer lines than this. `0` checks every change. |
| `mention-owners` | `false` | Mention the [code owners](#mentioning-doc-owners) of the docs that weren't updated. |
| `days` | `7` | In `report` mode, how many days of merged pull requests to look at. |
| `comment` | `true` | Set to `false` to write only to the job summary. |
| `github-token` | `github.token` | Token used to read the pull request and comment. |

## Mentioning doc owners

With `mention-owners: true`, the comment ends with the owners of the docs that still need an update, so the people who keep those docs see the pull request:

```
Owners of these docs: @docs-team @jane
```

Owners come from the base branch's CODEOWNERS file (`.github/CODEOWNERS`, `CODEOWNERS` or `docs/CODEOWNERS`, whichever GitHub would use), with the same rules GitHub applies: the last matching line wins. The pull request's author is left out, and so are email owners. Docs listed as a glob, like `docs/guides/**`, have no single file to look up and are skipped. Without a CODEOWNERS file, no one is mentioned.

## Outputs

| Output | Description |
| --- | --- |
| `drift` | `true` when some docs were not updated. |
| `areas` | JSON list of `{ name, docs }` for each area that needs attention. |
| `suggestion` | In `suggest` mode, the proposed mapping file. Empty when nothing matched. |
| `report` | In `report` mode, JSON list of `{ name, drifted, skipped }` for each area that drifted. |

## Pull requests from forks

On `pull_request` events from forks, GitHub gives the workflow a read-only token, so the action can't comment. It writes the result to the job summary instead and adds a warning. Don't switch to `pull_request_target` to work around this unless you understand the [security implications](https://securitylab.github.com/resources/github-actions-preventing-pwn-requests/). This action never checks out or runs pull request code.

## Development

```bash
npm ci
npm run all     # typecheck, test, build dist/
```

`dist/` is committed because GitHub runs it directly. CI fails if it's out of date. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](ROADMAP.md).

## License

[MIT](LICENSE). Licenses of bundled dependencies are in [dist/licenses.txt](dist/licenses.txt).
