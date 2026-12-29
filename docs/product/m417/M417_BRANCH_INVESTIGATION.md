# M417 — Final Four-Branch Investigation Report

All 4 remaining branches were inspected at commit and file level against `main` (`5a894fb788eca2a20b35a44deff110e6e4e111f2`) and durably archived in `docs/product/m417/m417-archived-branches.bundle` (`git bundle verify` passed). **Zero branches deleted pending explicit owner approval.**

| Branch | HEAD | Unique Commits | Actual Functionality | Main Overlap | Decision |
|---|---|---:|---|---|---|
| `feat/m216-planner-ergonomics-focus-sync` | `69f5774` | `3` | Saved Views compact select, filter reliability, Focus mini-timer sync | Superseded in `main` (`AppShell`, `FocusMode`, `Planner`, `savedViews`) | **Archive & retain pending approval** |
| `feat/m217-1-offline-replay-reliability` | `f49c3a8` | `5` | `025_mutation_idempotency.sql`, reorder replay, full ID remapping, Check D updates | Superseded in `main` (`025` is already in `main` + newer `030–038` locally) | **Archive & retain pending approval** |
| `feat/m218-7-workspace-e2e-validation` | `a536130` | `2` | `workspace_state_rpc_test.sql` + CI wire | Superseded / verify CI parity | **Archive & retain pending approval** |
| `feat/m233-project-workspace` | `032b6ee` | `2` | Milestone edit button 24px min-height + `ProjectsView` workspace additions | Superseded in `main` (`ProjectsView` now uses 44px mobile hit areas) | **Archive & retain pending approval** |
