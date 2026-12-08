# Issue tracker: GitHub

Issues and PRDs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --comments`, filtering comments by `jq` and also fetching labels.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Infer the repo from `git remote -v` — `gh` does this automatically when run inside a clone.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number> --comments` and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh pr list --state open --json number,title,body,labels,author,authorAssociation,comments` then keep only `authorAssociation` of `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, or `NONE` (drop `OWNER`/`MEMBER`/`COLLABORATOR`).
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either — resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## Audits

**Every audit of this repo ends with a GitHub issue**, whichever agent ran it and whatever kind of audit it was: security, accessibility (`a11y-audit`, axe), performance (`lighthouse-perf-audit`), SEO/schema (`seo-schema-check`), dependencies (`npm audit`, in either `package.json`), docs-vs-code, or code quality. The issue is the shared record every agent reads; a finding left only in a chat transcript is lost. File the issue without asking first. A PR review is not an audit; its findings go on the PR.

1. **Dedupe.** `gh issue list --label audit --state open --search "<area>"`. If an open issue already covers the area, run `gh issue comment` with the new results instead of creating a second issue. In the comment, list new findings and note which earlier boxes are now fixed, and tick those boxes in the body.
2. **Create one tracking issue per audit.** Run `gh issue create --label audit --title "audit(<area>): <YYYY-MM-DD>"`, with the body in a heredoc. The body states:
   - the commit SHA audited (`git rev-parse --short HEAD`), the scope (site, `webhook-server/`, or both) and the command or skill that ran
   - each finding as a `- [ ]` task with a severity (`high` / `medium` / `low`) and a `file:line`, worded so a later reader can tell when it is done
3. **Use sub-issues only for big findings.** A finding gets its own child issue only when it is large enough to be a PR of its own. Link it as a sub-issue, or put it in the task list with `Part of #<n>` at the top of the child.
4. **Keep sensitive detail out.** Never put an exploitable vulnerability, a secret, or client personal data in an issue; issues here are world-readable. An exploitable finding goes into a private security advisory, and the tracking issue gets one line naming its class. An exposed secret means stop and flag rotation instead of filing anything. Never include data from real **Jotform**, Tally or Calendly submissions, even in examples. Jotform is the primary intake now and carries the most client detail.
5. **Close the loop.** A fixing PR says `Fixes #<n>` for a sub-issue, or `Part of #<n>` and ticks the box for a tracking-issue task. Close the tracking issue once every box is ticked or explicitly deferred, with a one-line reason for each deferral.

End the audit by reporting the issue URL.

## When a skill says "fetch the relevant ticket"

Run `gh issue view <number> --comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

**No `wayfinder:*` label exists in this repo**, so every `--label wayfinder:...` below fails until you create it (`gh label create wayfinder:map --repo ohdaveed/michael3.0`).

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (`gh api` on the sub-issues endpoint). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies** — the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only — the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --add-assignee @me` — the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
