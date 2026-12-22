# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.7.0] - 2026-12-22

### Added
- `mode: report` counts which areas changed without their docs across the pull requests merged in the last `days` days, for a weekly report in the job summary and the `report` output. The README has a ready-to-use scheduled workflow.

## [1.6.0] - 2026-12-18

### Added
- `mode: suggest` proposes a starting mapping file by pairing code folders with docs that share their name, such as `src/auth/` and `docs/authentication.md`. The result goes to the job summary and the `suggestion` output.

## [1.5.0] - 2026-12-10

### Added
- `mention-owners` input. When set, the comment mentions the CODEOWNERS of the docs that weren't updated, leaving out the pull request's author.

## [1.4.0] - 2026-12-05

### Added
- A one-line mapping format, like CODEOWNERS, for mapping files whose name doesn't end in `.yml` or `.yaml`: a code glob followed by its docs, and `!glob` lines for paths to ignore.

## [1.3.0] - 2026-11-20

### Added
- `min-changed-lines` input. An area is only checked when its code changes add up to at least that many lines, so one-line fixes don't trigger a reminder. The default, `0`, keeps the old behavior.

## [1.2.0] - 2026-11-16

### Added
- `require: all` per mapping, for areas where every listed doc must change. The comment then lists only the docs still missing.

## [1.1.0] - 2026-11-09

### Added
- Each doc in the comment links to that file as of the pull request's latest commit. Glob patterns stay as plain text.

## [1.0.0] - 2026-10-29

### Added
- Mapping file linking code globs to docs, read from the base branch
- One pull request comment that is edited in place, never duplicated
- `warn` and `strict` modes, a skip label, and `drift` / `areas` outputs
- Job summary fallback for pull requests from forks
