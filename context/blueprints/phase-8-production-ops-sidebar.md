# Phase 8 — Production & Ops, Scrollable Sidebar Shell & Staff/Audit UI — Implementation Blueprint

### Goal & Observable Behavior
Deliver the final **Phase 8 — Production & Ops** milestone alongside three cohesive workspace upgrades:
1. **Desktop Scrollable Sidebar + Compact Top Utility Bar (`AppShell.tsx` & `(workspace)/layout.tsx`):**
   - Replace the crowded top navigation strip on desktop (`>= 768px`, `md:`) with an independently scrollable `w-64` left **Sidebar** grouping all workspace pages (`Overview`, `Participants`, `Check-in`, `Campaigns`, `Automations`, `Email`, `Sync Logs`, and new **`Staff & Audit`**), while keeping the right main workspace independently scrollable (`md:h-dvh md:overflow-hidden` shell).
   - Keep the **Top Utility Bar** focused exclusively on high-signal session utilities: active section context (`md+`) or compact logo (`<768px`), quick `Sync Logs` status badge (`sync:read`), Role pill (`Super Admin` / `Operations Admin` / `Check-in Staff`), `ThemeToggle` (`Dark` / `Light`), and `Sign out`.
   - Preserve the 4-slot Mobile Bottom Bar (`Overview`, `Participants`, `Check-in`, `More`) + slide-up **`More`** bottom drawer (`Campaigns`, `Automations`, `Email`, `Sync Logs`, `Staff & Audit`, theme, sign out).
   - Mount `<AppShell>` inside a persistent Next.js App Router route group `src/app/(workspace)/layout.tsx` so switching sidebar/bottom-bar tabs never unmounts or flickers the shell.
2. **Route-Accurate Uniform Loading Skeletons (`PageSkeleton.tsx`, `app/loading.tsx`, `(workspace)/loading.tsx`):**
   - Replace generic placeholder shapes with 8 route-faithful skeleton layouts (`overview`, `directory`, `checkin`, `campaigns`, `automations`, `email`, `sync`, `staff`) resolved automatically via `resolveRouteSkeletonVariant(pathname)`, both inside the live workspace `<main>` pane and inside `ShellRouteSkeleton` (which mirrors the Sidebar + Top Utility Bar + route-matched page skeleton on full page reloads).
3. **Staff & Audit Log Workspace UI (`/staff`):**
   - Expose existing Convex auth/RBAC/audit backend (`listUsers`, `listRecentAuditLogs`, `provisionStaffUser`, `updateStaffUserAccess`) in a dedicated `super_admin` workspace (`Staff & Audit`): KPI strip, staff table/cards, "Invite Staff" modal, role switcher (`CustomSelect`), Enable/Disable confirmation `DetailDialog` (with immediate session revocation & last-Super-Admin protection), and searchable/filterable **Security Audit Trail**.
4. **Backup, Idempotent Restore & Ops Documentation (Phase 8):**
   - Server-authorized workspace JSON export (`exportWorkspaceBackup`) and idempotent restore (`restoreWorkspaceBackup`) in `convex/ops.ts` + pure validation/planning domain (`src/features/ops/backup.ts`), accessible from the **Backup & Restore** panel on `/staff` (`super_admin` only), plus complete operations & deployment documentation (`docs/ops-runbook.md`, root `README.md`).

---

### Existing Context & Applicable Lessons
- **Build Plan & Architecture:** `context/build-plan.md` (Phase 8), `context/architecture.md`, `context/code-standards.md`, `context/source-spec.md` (Phase 8 Production & Audit rules).
- **UI Foundation:** `context/ui-tokens.md`, `context/ui-rules.md`, `tests/ui-craft-guard.test.ts`.
- **Verified Backend Ready to Wire:** `convex/users.ts` & `convex/functions.ts` already export `listUsers`, `listRecentAuditLogs`, `provisionStaffUser`, and `updateStaffUserAccess`.
- **Lessons (`context/lessons.md`):**
  - Keep business/validation/backup logic in `src/features/*` testable without DOM/GUI.
  - Enforce server-side `requireAuthorizedUser` on every query/mutation; keep password hashes and reset tokens excluded from backups.
  - Maintain single-line `whitespace-nowrap` controls, non-native `@headlessui/react` controls, and safe index bounds on Convex queries.

---

### Data, State & Server Authorization
- **No schema breaking changes required:** Uses existing `users`, `audit_logs`, `participants`, `email_suppressions`, `email_templates`, `campaigns`, `campaign_recipients`, `event_settings`, `automations`, `automation_executions`, `attendance`, `walk_in_writebacks`, and `sync_logs` tables cleanly.
- **Backup Security Boundary (`convex/ops.ts`):**
  - `exportWorkspaceBackup` and `restoreWorkspaceBackup` enforce `requireAuthorizedUser(ctx, "settings:manage")` (`super_admin` exclusively).
  - `exportWorkspaceBackup` explicitly excludes `password_reset_tokens` and internal `@convex-dev/auth` credential hashes (`authAccounts` / `authSessions`); `audit_logs` records `"workspace.backup_exported"` and `"workspace.backup_restored"`.
- **Workspace Route Group (`src/app/(workspace)/layout.tsx`):**
  - Enforces server-side `isAuthenticatedNextjs()` check (`redirect("/sign-in")` when unauthenticated) wrapping `/`, `/participants`, `/checkin`, `/campaigns`, `/automations`, `/email`, `/sync`, and `/staff`, leaving `/sign-in`, `/auth/*`, and `/api/*` outside the group.

---

### CLI-Verifiable Seams & Shared Interfaces
- `src/features/ops/backup.ts`: `WorkspaceBackupSnapshotSchema`, `sanitizeUsersForBackup`, `computeBackupCounts`, `validateBackupSnapshot`, and `planIdempotentRestore` (pure Zod validation & deduplication logic).
- `src/features/ops/convexRef.ts`: Typed `opsApi` reference for `convex/ops.ts`.
- `src/features/auth/staffAdmin.ts`: `ProvisionStaffFormSchema`, `categorizeAuditAction`, `filterAuditLogs`, `computeStaffSummary`, and `mapStaffAdminError`.
- `src/components/ui/PageSkeleton.tsx`: `resolveRouteSkeletonVariant(pathname)` + 8 faithful skeleton renderers tested cleanly via `tests/ui-craft-guard.test.ts`.
- `tests/ops-backup.test.ts`: Real `convex-test` suite verifying RBAC rejection for `admin`/`checkin_staff`, zero secret/hash leakage in backups, export → wipe/modify → idempotent restore recovery, and repeat-restore idempotency.
- `tests/staff-admin-domain.test.ts`: Tests staff provisioning schema validation, summary calculation, and audit log search/category filtering.

---

### UI Craft & States
- **Sidebar Layout (`md:` >= 768px):**
  - Outer shell: `md:flex md:h-dvh md:overflow-hidden`.
  - Left Sidebar (`w-64`, `shrink-0`, `bg-[var(--surface)]`, `border-r border-[var(--hairline)]`): 2px circuit hairline top edge + sticky Brand header (`h-16`) + independently scrollable `nav` (`flex-1 overflow-y-auto overscroll-contain`) grouped under *Operations*, *Messaging*, and *Administration* + fixed bottom staff profile footer.
  - Right Column (`flex-1 min-w-0 flex flex-col md:h-dvh md:overflow-hidden`):
    - Sticky Top Utility Bar (`h-16 shrink-0`): Page section label (desktop) or compact `BrandMark` (mobile), quick `Sync Logs` status link, Role pill (`whitespace-nowrap`), `ThemeToggle`, `Sign out`.
    - Independently scrollable `<main>` (`flex-1 md:overflow-y-auto`): `max-w-[1200px]` inner container with route views.
- **Mobile (`< 768px`):** Fixed 4-slot bottom bar (`Overview`, `Participants`, `Check-in`, `More`) + slide-up `@headlessui/react` `Dialog` drawer (includes `Staff & Audit` for `super_admin`).
- **Route Skeleton Parity:** Every single route's `loading` skeleton matches its live layout geometry (`overview` KPI + Attendance Pulse + Split table; `directory` Export strip + Search/Filter bar + 5 table rows; `checkin` KPI + Roster rows; `campaigns` KPI + Tabs + Card list; `automations` KPI + Schedule banner + Rule cards + History table; `email` KPI + 2-column grid + Logs table; `sync` Sync table rows; `staff` KPI + Staff table + Audit table).

---

### Observable Edge & Failure Cases
- Non-`super_admin` (`admin` / `checkin_staff`) navigates directly to `/staff`: UI renders accessible locked card AND Convex `listUsers` / `listRecentAuditLogs` / `exportWorkspaceBackup` / `restoreWorkspaceBackup` reject calls server-side (`FORBIDDEN`).
- Attempting to demote or disable the final active `super_admin`: Blocked cleanly with `"LAST_SUPER_ADMIN_PROTECTED"` error banner; disabling any other user revokes all sessions immediately.
- Malformed or oversized backup JSON uploaded to restore panel: Rejected by Zod `validateBackupSnapshot` before invoking Convex, displaying clear field-level error guidance.

---

### Implementation Tasks
| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | Phase 8 Backup & Restore domain + Convex module (`src/features/ops/{backup,convexRef}.ts`, `convex/ops.ts`, `convex/functions.ts`, `tests/ops-backup.test.ts`) | — | Owns: `src/features/ops/*`, `convex/ops.ts`, `convex/functions.ts`, `tests/ops-backup.test.ts` / Leave untouched: UI views & sync routes | `pnpm tsc --noEmit` & `pnpm test -- tests/ops-backup.test.ts` pass |
| **T2** | Pure Staff Admin & Audit filtering domain (`src/features/auth/staffAdmin.ts`, `tests/staff-admin-domain.test.ts`) | — | Owns: `src/features/auth/staffAdmin.ts`, `tests/staff-admin-domain.test.ts` / Leave untouched: `convex/users.ts`, UI | `pnpm test -- tests/staff-admin-domain.test.ts` passes |
| **T3** | Persistent Desktop Scrollable Sidebar + Compact Top Utility Bar + Route-Accurate Skeletons (`PageSkeleton.tsx`, `AppShell.tsx`, `(workspace)/{layout,loading,pages}`, `app/loading.tsx`) | — | Owns: `src/components/AppShell.tsx`, `src/components/ui/PageSkeleton.tsx`, `src/app/loading.tsx`, `src/app/(workspace)/*`, update view `*Content` hooks cleanly / Leave untouched: `convex/`, `src/features/ops/` | `pnpm tsc --noEmit` & `pnpm lint` pass |
| **T4** | Staff & Audit Log UI + Backup/Restore controls (`src/components/StaffManagementView.tsx`, `src/app/(workspace)/staff/page.tsx`) | T1, T2, T3 | Owns: `src/components/StaffManagementView.tsx`, `src/app/(workspace)/staff/page.tsx` / Leave untouched: `convex/` backend logic | `pnpm tsc --noEmit` & `pnpm lint` pass |
| **T5** | Phase 8 Ops Runbook, Root README, Context Sync & UI Craft Guards (`docs/ops-runbook.md`, `README.md`, `context/architecture.md`, `context/ui-rules.md`, `tests/ui-craft-guard.test.ts`) | T3, T4 | Owns: `docs/ops-runbook.md`, `README.md`, `context/architecture.md`, `context/ui-rules.md`, `tests/ui-craft-guard.test.ts` / Leave untouched: backend domain | `pnpm test -- tests/ui-craft-guard.test.ts` passes |
| **T6** | Sync Convex (`npx convex dev --once`), run full CLI checks (`tsc`, `lint`, `test:coverage`, `build`), `graphify update .`, and independent `/review` | T1–T5 | Owns: `.graph/runs/phase-8-production-ops-sidebar.md`, `context/lessons.md`, `context/progress-tracker.md` | All checks exit `0` and `/review` returns **`PASS`** |

---

### Verification Plan
- `npx convex dev --once`
- `pnpm tsc --noEmit`
- `pnpm lint`
- `pnpm test:coverage`
- `pnpm build`
- `graphify update .`
- Independent `/review`

---

### Open Decisions
None (proceed immediately upon user approval; `/staff` route holds Staff Accounts, Security Audit Trail, and Backup/Restore tools cleanly in one `super_admin` workspace).
