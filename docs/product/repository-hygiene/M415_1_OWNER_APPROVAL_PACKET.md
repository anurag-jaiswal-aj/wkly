# M415.1 — Owner Approval Packet

> [!IMPORTANT]
> **STOP Gate:** Zero commits, zero pushes, zero branch deletions, zero hosted Supabase operations performed. Awaiting explicit owner approval before executing any Git write or remote operation.

## A. README Changes
- Updated root [`README.md`](../../../README.md) with accurate M400–M414 feature overview, routes, migration head (`038_nullable_task_date.sql`), RLS/OCC/`storeEpoch` architecture, Backup v3, device-local Focus boundary, and honest verification limits.
- Supporting READMEs (`docs/product/m412-evidence/README.md`, `docs/product/reality-lab/README.md`, `supabase/archive-legacy-sql/README.md`) reviewed and retained unchanged.

## B. Working-Tree Breakdown (`553` entries before this packet)
| Category | Count |
|---|---:|
| `docs/` (product specs, milestone reports, evidence) | `295` |
| `src/` (application implementation & unit tests) | `176` |
| `tests/` (Playwright E2E specs) | `52` |
| `supabase/` (migrations `001–038` & legacy archive) | `16` |
| `other` (root configs, README) | `12` |
| `scripts/` | `1` |
| `.github/` | `1` |

## C. Proposed Commit & Push Target (Pending Approval)
- **Commit message:** `docs(m415): refresh root README and add repository hygiene approval packet`
- **Push target:** `origin main` (`https://github.com/anurag-jaiswal-aj/wkly.git`)

## D. Local Merged Branch Deletion Candidates (`29` — Safe Pending Approval)
`chore/e2e-tests`, `feat/m102-strategic-improvement`, `feat/m104-data-integrity-hardening`, `feat/m106-range-truncation-ux`, `feat/m108-product-quality`, `feat/m110-keyboard-test-reliability`, `feat/m111-product-experience`, `feat/m112-task-lifecycle-consistency`, `feat/m115-product-experience`, `feat/m117-product-differentiation`, `feat/m118-intelligent-daily-planning`, `feat/m119-personal-daily-planning`, `feat/m120-time-aware-planning`, `feat/m121-focus-time-tracking`, `feat/m122-planning-insights`, `feat/m123-data-backup-restore`, `feat/m125-task-templates`, `feat/m126-template-backup-integration`, `feat/m127-time-blocked-planner`, `feat/m128-weekly-time-block-planner`, `feat/m129-calendar-experience`, `feat/m188-product-sync`, `feat/m96-product-improvement`, `feat/m99-deferred-improvements`, `feature/wkly-product-transformation`, `test/m113-concurrency-regressions`, `test/m114-playwright-reliability`, `test/m116-reminder-reliability`, `test/m124-backup-calibration-assurance`.

## E. Remote Merged Branch Deletion Candidates (`40` — Safe Pending PR Check & Approval)
`origin/chore/e2e-tests`, `origin/chore/m193-playwright-ci-hardening`, `origin/feat/m102-strategic-improvement`, `origin/feat/m104-data-integrity-hardening`, `origin/feat/m106-range-truncation-ux`, `origin/feat/m108-product-quality`, `origin/feat/m110-keyboard-test-reliability`, `origin/feat/m111-product-experience`, `origin/feat/m112-task-lifecycle-consistency`, `origin/feat/m115-product-experience`, `origin/feat/m117-product-differentiation`, `origin/feat/m118-intelligent-daily-planning`, `origin/feat/m119-personal-daily-planning`, `origin/feat/m120-time-aware-planning`, `origin/feat/m121-focus-time-tracking`, `origin/feat/m122-planning-insights`, `origin/feat/m123-data-backup-restore`, `origin/feat/m125-task-templates`, `origin/feat/m126-template-backup-integration`, `origin/feat/m127-time-blocked-planner`, `origin/feat/m128-weekly-time-block-planner`, `origin/feat/m129-calendar-experience`, `origin/feat/m188-product-sync`, `origin/feat/m198-workspace-data-integrity`, `origin/feat/m202-cross-feature-integration`, `origin/feat/m208-daily-workspace-experience`, `origin/feat/m209-daily-workspace-product-upgrade`, `origin/feat/m210-product-cohesion-ux-polish`, `origin/feat/m211-core-ux-reliability`, `origin/feat/m212-product-experience-evolution`, `origin/feat/m213-unified-capture-inbox`, `origin/feat/m214-scheduling-calendar-integrity`, `origin/feat/m215-project-goal-execution-cohesion`, `origin/feat/m96-product-improvement`, `origin/feat/m99-deferred-improvements`, `origin/fix/lint-typescript`, `origin/test/m113-concurrency-regressions`, `origin/test/m114-playwright-reliability`, `origin/test/m116-reminder-reliability`, `origin/test/m124-backup-calibration-assurance`.

## F. Branches Retained
- **Default:** `main`, `origin/main`.
- **Unmerged (require individual review before any deletion):** `30` local / `38` remote branches containing unique commits not in `main`.

## G. Recommended Order of Operations (Upon Approval)
1. Stage & commit the desired working-tree groups deliberately (`src/`, `supabase/`, `tests/`, `docs/`).
2. Confirm no open PRs reference the `29` local / `40` remote merged branches.
3. Delete approved merged branches (`git branch -d ...`, `git push origin --delete ...`).
4. Optionally add `SECURITY.md`, `CONTRIBUTING.md`, and `.github/dependabot.yml`.
5. Keep hosted staging **`UNVERIFIED` / `ON HOLD`** until explicitly authorized.
