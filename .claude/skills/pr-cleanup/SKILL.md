---
name: pr-cleanup
description: Safely cleans up local branches and worktrees after a PR is squash-merged on GitHub, and updates any stacked PRs by merging main. Use after a PR merges or when removing stale merged branches and worktrees in this repo.
---

# Post-Merge PR Cleanup

Repo-specific post-merge cleanup for `michael3.0`. PRs are squash-merged and
GitHub deletes the remote branch on merge, so `git branch -d` fails to
recognize merged branches and `git branch -D` is required after verifying the
PR state.

## Steps

1. **Verify the PR is actually merged.** Run:

   ```bash
   gh pr list --head <branch> --state merged
   ```

   Confirm a merged PR is returned before deleting anything. **Never** delete
   a branch whose PR is still open or that has no PR yet.

2. **Remove the PR's worktree (if one exists).** Check `git worktree list`.
   If the branch is checked out in a separate worktree:
   - Ensure there are no uncommitted changes you need to keep (`git -C <path> status --short`).
   - Delete any untracked `node_modules` symlink inside the worktree first
     (`rm <path>/node_modules` if it is a symlink) so `git worktree remove`
     succeeds cleanly.
   - Remove the worktree:
     ```bash
     git worktree remove <path>
     ```

3. **Update `main` in the main checkout.** Make sure another agent is not
   mid-edit in the main checkout (`git status --short`), then switch to `main`,
   fast-forward, and prune deleted remote-tracking refs:

   ```bash
   git checkout main
   git pull --ff-only
   git fetch --prune
   ```

4. **Delete the local PR branch.** Because squash-merges create a new commit
   on `main`, `git branch -d` will reject the branch as unmerged; use `-D`
   only after Step 1 confirmed the PR is merged:

   ```bash
   git branch -D <branch>
   ```

5. **Update any stacked PRs (if applicable).** A PR stacked on the merged one
   is retargeted to `main` automatically by GitHub and will conflict with the
   squash commit. Merge `main` into the stacked branch rather than rebasing
   and force-pushing:
   ```bash
   git checkout <stacked-branch>
   git merge main
   ```

## When NOT to use

- When a PR is still open, draft, or has not been created yet — do not delete
  unmerged branches.
- When another agent has uncommitted work in the main checkout (`git status --short`
  is non-empty) — wait or work in a separate worktree instead of running
  `git checkout main`.
- For general branch pruning of branches never associated with a merged PR.
