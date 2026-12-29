# Branch checkout

This spec goes with the Claude Design canvas
[Trivium branch checkout](https://claude.ai/artifact/JTQp5hBhss4iPZLSQQLD4k). Its artboards' sources are in
[canvas/](canvas/): `Main` (New session, clickable), `Panel` (Source Control, clickable), `Worktree`, `Start`, `Running`,
`Create`, `Blocked` and `Return`. They are Design Component files and render on the canvas, not opened on their own.

## Why

Trivium shows the branch a folder is on, but changing it means leaving for a terminal. The
[Source Control spec](../source-control/design.md) planned a branch switcher that was not built.

## Decisions

1. **No new control.** The branch label under the New session composer and the branch line in Source Control
   become buttons. Both open the same menu, built on the existing `OptionList`.
2. **One field finds or creates.** Typing filters the list. A name no local branch has adds a last row,
   **Create `name` from `current branch`**. Enter picks the highlighted row.
3. **Branches, then remote branches.** The current one is ticked, the default one marked. A remote branch is
   listed only when there is no local branch of its name, and picking it makes one that tracks it. Tags are left
   out, since checking one out detaches HEAD.
4. **In a separate worktree the menu picks the start.** The label reads `from main`, and picking a branch checks
   nothing out in the project folder. The New branch field still names the new branch.

## When a branch can't be checked out

- **Open in another worktree:** git refuses, so the row is disabled, says `in a worktree` and has the folder as
  its tooltip. It can still be the start of a new worktree.
- **An agent is working in the folder:** every row is disabled and a line above them says why.
- **Uncommitted changes:** git carries them to the new branch when it can, and so does Trivium, without asking.
  When git would overwrite some, a dialog names those files and offers **Stash and switch**. Coming back to the
  branch shows a notice with **Restore**.
- **Anything else** git says shows as an error notice, as other git actions do.

## In the host

- `gitBranches`, `switchBranch` and `restoreStash` take a folder, not a session, so New session can use them too.
  Switching and restoring are refused while an agent runs in any session of the same checkout.
- A switch is tried first. Only when git names files it would overwrite does Trivium ask, and stash on a yes.
- A stash's message names its branch and file count: `Trivium stashed 5 files from main`. Restore takes the newest
  one for the branch and leaves other stashes alone. If its files conflict, git keeps the stash.
- `git stash` runs without `--literal-pathspecs`. With it, git stashes new files but leaves them in the folder.
- A worktree started from a remote's branch doesn't track it, so its first push publishes the new branch.
