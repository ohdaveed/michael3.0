# AGENTS.md

Instructions for any coding agent working in this repo (Codex, Gemini/Antigravity, Cursor, Copilot, Claude).

`CLAUDE.md` is the full guide to this repo: commands, build pipeline, conventions, CI/CD and the cross-file contracts that break silently. Read it before changing anything. It is written for Claude, but every rule in it applies to you too.

## Audits end in a GitHub issue

Whenever you audit this repo, file the results as a GitHub issue on `ohdaveed/michael3.0` before you finish. This covers security, accessibility, performance/Lighthouse, SEO/schema, dependencies, docs-vs-code and code-quality audits. The issue is how the next agent finds and fixes what you found. Findings left only in your chat output are lost.

The full procedure is in [`docs/agents/issue-tracker.md` → Audits](docs/agents/issue-tracker.md#audits). In short:

- Search open issues labelled `audit` for the same area first. If one exists, add to it instead of opening a duplicate.
- Open one tracking issue per audit, titled `audit(<area>): <YYYY-MM-DD>` and labelled `audit`. List each finding as a `- [ ]` task with its severity and `file:line`.
- Never put an exploitable vulnerability, a secret, or client personal data in an issue. This repo's issues are visible on GitHub.
- When you fix a finding, reference the issue in your PR and tick its box.
