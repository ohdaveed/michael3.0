# AGENTS.md

Instructions for any coding agent working in this repo (Copilot, Gemini/Antigravity, Claude).

`CLAUDE.md` is the full guide to this repo: commands, build pipeline, conventions, CI/CD and the cross-file contracts that break silently. Read it before changing anything. It is written for Claude, but every rule in it applies to you too.

## Check for other agents first

Several agents often work in this checkout at once. When you start, and again before your first edit, run `git status --short`, `git reflog -5 --date=iso` and `git worktree list`. Uncommitted changes, recent checkouts, commits or stashes you didn't make, or worktrees you didn't create mean another agent is active. If so, don't switch branches, stash, commit, reset or discard anything in that folder: create your own worktree from `main` and work there. The commands, and what to clean up after a PR merges, are in `CLAUDE.md` → "Working alongside other agents".

## Audits end in a GitHub issue

Whenever you audit this repo, file the results as a GitHub issue on `ohdaveed/michael3.0` before you finish. This covers security, accessibility, performance/Lighthouse, SEO/schema, dependencies, docs-vs-code and code-quality audits. The issue is how the next agent finds and fixes what you found. Findings left only in your chat output are lost.

The full procedure is in [`docs/agents/issue-tracker.md` → Audits](docs/agents/issue-tracker.md#audits). In short:

- Search open issues labelled `audit` for the same area first. If one exists, add to it instead of opening a duplicate.
- Open one tracking issue per audit, titled `audit(<area>): <YYYY-MM-DD>` and labelled `audit`. List each finding as a `- [ ]` task with its severity and `file:line`.
- Never put an exploitable vulnerability, a secret, or client personal data in an issue. This repo's issues are visible on GitHub.
- When you fix a finding, reference the issue in your PR and tick its box.

**The antislop skill files below are per-machine installs.** `.gitignore` excludes `.agents/` (and `.claude/` apart from its six repo skills), so a fresh checkout or worktree has none of them. If a listed `SKILL.md` is missing, run `npx antislop-ai` to install it, or say it is unavailable and continue without it; don't invent its rules. Keep notes like this one outside the `antislop:start`/`antislop:end` markers, which the installer rewrites.

<!-- antislop:start -->

## antislop

For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read these installed skill files directly (use these paths even if a same-named global skill exists):

- Core filter, UI, copy, or code comments: `antislop`: `.agents/skills/antislop/SKILL.md`
- UI / visual: `antislop-ui`: `.agents/skills/antislop-ui/SKILL.md`
- Copy & text: `antislop-copywriting`: `.agents/skills/antislop-copywriting/SKILL.md`
- People: `antislop-human`: `.agents/skills/antislop-human/SKILL.md`
- Mobile / responsive: `antislop-layoutmobile`: `.agents/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `antislop-code`: `.agents/skills/antislop-code/SKILL.md`
- Pixel clone or measured design spec: `antislop-pixel`: `.agents/skills/antislop-pixel/SKILL.md`
  Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice. For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
  Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select antislop's mode.
  If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
  To update antislop later: `npx antislop-ai --update`, or run `npx antislop-ai` and pick Overwrite them.

<!-- antislop:end -->
