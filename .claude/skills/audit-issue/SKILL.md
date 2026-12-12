---
name: audit-issue
description: Runs site or repo audits (npm run audit, links:check, a11y:check, lighthouse, or targeted checks) and files or updates the mandatory audit-labelled GitHub issue in ohdaveed/michael3.0. Use whenever running any repo audit or finishing a specialized audit skill.
---

# Audit & Issue Tracker

Every audit of `ohdaveed/michael3.0` must end with an `audit`-labelled GitHub
issue per `docs/agents/issue-tracker.md` so findings are not lost in chat
transcripts. This skill runs the audit, deduplicates against open `audit`
issues, and creates or updates the tracking issue.

## Steps

1. **Run the audit** against the production build or targeted scope:
   - **Full site audit:** `npm run audit` (builds `dist/`, serves on `:4173`
     via `vite preview`, runs linkinator, pa11y, and Lighthouse, then stops the
     server).
   - **Single-tool site audits:** `npm run links:check`, `npm run a11y:check`,
     or `npm run lighthouse` (use the `*:run` scripts only when
     `npm run preview` is already running).
   - **Targeted checks:** `npm audit` (root and/or `webhook-server/`),
     `npm run test:e2e`, `seo-schema-check`, docs-vs-code, or code quality.
   - Record the audited commit SHA (`git rev-parse --short HEAD`), scope
     (`site`, `webhook-server/`, or `both`), and command or skill run.

2. **Dedupe against open `audit` issues** in `ohdaveed/michael3.0`:
   - **Local (`gh` CLI):**
     `gh issue list --label audit --state open --search "<area>" --json number,title,body`
   - **Web (`mcp__github__*`):** call `mcp__github__list_issues` (or
     `mcp__github__search_issues`) for `owner: "ohdaveed"`, `repo: "michael3.0"`,
     `state: "open"`, `labels: ["audit"]`.
   - If an open issue already covers `<area>`, update it instead of opening a
     duplicate.

3. **File or update the tracking issue** (without asking first):
   - **Updating an existing issue:** post a comment (`gh issue comment <n> --body "..."`
     or `mcp__github__add_issue_comment`) listing new findings and noting
     resolved ones, and tick fixed `- [ ]` boxes to `- [x]` in the issue body
     (`gh issue edit` or `mcp__github__update_issue`).
   - **Creating a new issue:** title `audit(<area>): <YYYY-MM-DD>`, label
     `audit` (plus labels from `docs/agents/triage-labels.md` if needed). Use
     `gh issue create --label audit --title "audit(<area>): <YYYY-MM-DD>"` with
     a heredoc body, or `mcp__github__create_issue`.
   - **Required body contents:**
     - Commit SHA, scope (`site`, `webhook-server/`, or `both`), and command
       or skill run.
     - Each finding as a `- [ ]` task with severity (`high` / `medium` / `low`)
       and `file:line` (or URL/selector), worded so a later reader can verify
       completion.
   - **Sub-issues:** only split a finding into a child issue (with
     `Part of #<n>` at the top) when it is large enough to be its own PR.

4. **Enforce redaction & safety** (issues are world-readable):
   - Never include secrets, exploitable vulnerability details, or client
     personal data (never include real Jotform, Tally, or Calendly submissions,
     even in examples).
   - File exploitable vulnerabilities in a private security advisory and put
     only a one-line class name in the tracking issue.
   - If an exposed secret is found, stop and flag rotation instead of filing
     it in an issue.

5. **Report** the issue URL. Close the tracking issue once every box is ticked
   or explicitly deferred with a one-line reason per deferral.

## When NOT to use

- For PR code reviews — post findings on the PR, not in an `audit` issue.
- For deep, unfiled remediation passes on accessibility or Lighthouse alone —
  use `a11y-audit` or `lighthouse-perf-audit` first, then run steps 2–5 here to
  record the outcome.
- For non-audit feature requests, bug reports, or Wayfinder maps — follow
  `docs/agents/issue-tracker.md` conventions directly.
