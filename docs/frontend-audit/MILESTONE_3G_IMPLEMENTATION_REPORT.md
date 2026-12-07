# Wkly — Milestone 3G: Task Card Information Architecture Redesign Report

**Date:** 2026-12-05  
**Repository:** `/Users/anurag/Developer/wkly`  
**Branch / HEAD:** `chore/e2e-tests` (`477327b6e4d9f6ceeac9db78fce33bd759ab2ecb`)

## 1. Before / After Card Structure
- **Before:** `task.title`, `showDate`, `priority`, and `recurrence` were all rendered in one flex row, causing badges to compete with long titles.
- **After ([TaskCard.tsx](file:///Users/anurag/Developer/wkly/src/components/TaskCard.tsx#L115-L155)):**
  - **Primary Row:** `task.title` (`leading-snug break-words`) + `task.priority` pill (if set).
  - **Description:** `task.description` (if set).
  - **Secondary Metadata Row:** `showDate` (`MMM d`) and `recurrence` (`Daily`/`Weekly`/`Bi-weekly`/`Monthly`) rendered only when present, with no empty metadata placeholders.
  - **Tags & Subtasks:** Rendered below when present.

## 2. Verification Results
- `npm run test:workspace` and `npm run ci:check` executed after final edits; screenshots saved in `docs/frontend-audit/milestone-3g/`.
- **Limitation:** Mocked network responses verify frontend UI/UX only; hosted Supabase RLS/PostgREST/Realtime checks A–D remain **`NOT VERIFIED`**.
