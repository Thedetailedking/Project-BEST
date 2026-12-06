# Graph Run: Phase 8 — Production & Ops, Scrollable Sidebar Shell & Staff/Audit UI (`phase-8-production-ops-sidebar`)

**Blueprint:** `context/blueprints/phase-8-production-ops-sidebar.md`
**Status:** Complete & Verified (`PASS`)

| Task | Description | Status | Depends On | Notes |
|---|---|---|---|---|
| **T1** | Phase 8 Backup & Restore domain + Convex module (`src/features/ops/*`, `convex/ops.ts`, `convex/functions.ts`, `tests/ops-backup.test.ts`) | `verified` | — | `tests/ops-backup.test.ts` (`2/2` passed: symmetric export/restore RBAC, secret exclusion, idempotent restore) |
| **T2** | Pure Staff Admin & Audit filtering domain (`src/features/auth/staffAdmin.ts`, `tests/staff-admin-domain.test.ts`) | `verified` | — | `tests/staff-admin-domain.test.ts` (`2/2` passed) |
| **T3** | Persistent Desktop Scrollable Sidebar + Compact Top Utility Bar + Route-Accurate Skeletons (`PageSkeleton.tsx`, `AppShell.tsx`, `src/app/(workspace)/*`, `app/loading.tsx`) | `verified` | — | Moved workspace routes into `(workspace)` layout group, built `md:w-64` scrollable sidebar + compact top bar + 8 route-accurate skeletons |
| **T4** | Staff & Audit Log UI + Backup/Restore controls (`src/components/StaffManagementView.tsx`, `src/app/(workspace)/staff/page.tsx`) | `verified` | T1, T2, T3 | Built `/staff` (`StaffManagementView.tsx`) with Invite, Role/Status controls, Backup/Restore, & Audit search |
| **T5** | Phase 8 Ops Runbook, Root README, Context Sync & UI Craft Guards (`docs/ops-runbook.md`, `README.md`, `context/architecture.md`, `context/ui-rules.md`, `tests/ui-craft-guard.test.ts`) | `verified` | T3, T4 | Authored `docs/ops-runbook.md`, `README.md`; updated `architecture.md`, `ui-rules.md`, `ui-craft-guard.test.ts` |
| **T6** | Sync Convex (`npx convex dev --once`), full CLI verification (`tsc`, `lint`, `test:coverage`, `build`), `graphify update .`, and independent `/review` | `verified` | T1–T5 | Independent `/review` returned **`PASS`** (`61/61` tests, `87.95%` statements, `18` routes, `1510` Graphify nodes) |
