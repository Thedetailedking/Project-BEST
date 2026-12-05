# Graph Run: Phase 6 — Automations (`phase-6-automations`)

**Blueprint:** `context/blueprints/phase-6-automations.md`
**Status:** Complete & Verified (`PASS`)

| Task | Description | Status | Depends On | Notes |
|---|---|---|---|---|
| **T1** | Pure Automations domain, timezone validation & schedule helpers (`schemas`, `schedule`, `tests/automations-domain.test.ts`) | `verified` | — | `tests/automations-domain.test.ts` (`2/2` passed; `100%` coverage on `src/features/automations/*`) |
| **T2** | Convex schema (`event_settings`, `automations`, `automation_executions`, `email_logs.automation_id`), `automationsMutations.ts`, `sync.ts` hook, `emailMutations.ts` rollup, `convexRef.ts` & tests | `verified` | T1 | `convex-automations.test.ts` (`3/3`), `.gt("next_retry_at", 0)` starvation guard, pause/resume & offset rescheduling |
| **T3** | Convex cron (`convex/crons.ts`), `"use node"` batch execution action (`convex/automations.ts`), `convex/functions.ts` re-exports & action tests | `verified` | T2 | `convex/crons.ts` (`100%`), `convex/automations.ts` (`86.84%` Stmts / `89.18%` Lines) |
| **T4** | Automations Workspace UI (`/automations`, `AutomationsView.tsx`, `AppShell.tsx` nav) | `verified` | T3 | `/automations` compiled (`pnpm build`), `ui-craft-guard.test.ts` & `eslint` passed |
| **T5** | Full CLI verification gate (`tsc`, `lint`, `test:coverage`, `build`), `graphify update .`, independent `/review` | `verified` | T1–T4 | Independent `/review` returned **`PASS`** (`51/51` tests, `88.32%` statements, `1301` Graphify nodes) |
