# M415 — Branch Inventory

> **No branches were deleted.** All recommendations require explicit owner approval.

| Scope | Total | Default (`main`) | Merged into `main` (Category B: deletion candidate) | Unmerged / Unique commits (Category C/D: retain or review) |
|---|---:|---:|---:|---:|
| Local | `60` | `1` | `29` | `30` |
| Remote (`origin`) | `79` | `1` | `40` | `38` |

- **Category A (Retain):** `main`, `origin/main`.
- **Category B (Deletion candidates — merged into `main`, verify no open PRs first):** `29` local / `40` remote branches fully reachable from `main` (`git branch --merged main` / `git branch -r --merged main`).
- **Category C/D (Retain pending owner review — unique commits not in `main`):** `30` local / `38` remote branches (`git branch --no-merged main` / `git branch -r --no-merged main`).
- **Tags:** None (`0`).
