# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the label strings this repo uses.

**Only `needs-triage` and `wontfix` exist in the tracker today.** The other three have never been created, so `gh issue edit --add-label ready-for-agent` fails. Create one before first use:

```bash
gh label create ready-for-agent --repo ohdaveed/michael3.0 --description "Fully specified, ready for an AFK agent"
```

The full existing set is: `audit`, `bug`, `dependencies`, `documentation`, `duplicate`, `enhancement`, `github_actions`, `good first issue`, `help wanted`, `invalid`, `javascript`, `needs-triage`, `question`, `wontfix`.

| Label in mattpocock/skills | Label in our tracker            | Meaning                                  |
| -------------------------- | ------------------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage` (exists)         | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info` (not created)      | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent` (not created) | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human` (not created) | Requires human implementation            |
| `wontfix`                  | `wontfix` (exists)              | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the right-hand column to match whatever vocabulary you actually use.
