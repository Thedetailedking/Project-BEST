# B.E.S.T Event Hub — Graph Work Coordination

## Purpose
Eliminate manual prompt-chaining and context-carrying by making **`/graph` the single entry coordinator** for development. Keep ceremony proportional: small isolated changes execute directly, while multi-part features run through explicit dependency graphs, compact worker contracts, and self-healing verification loops.

## 1. `/graph` Entry Spine & Human Judgment Gates
1. **Reconcile Reality First:** Read `AGENTS.md`, relevant `context/*` files, `context/lessons.md`, active Git branch, working tree, and `graphify query` (once `graphify-out/graph.json` exists).
2. **Proportional Routing:**
   - *Small isolated fix:* Implement directly → run checks → update Graphify → done.
   - *Substantial feature or phase:* `/graph` invokes `/architect` to draft `context/blueprints/<feature>.md` and pauses **only** where human judgment belongs: **scope decisions, unresolved requirements, and blueprint approval**.
3. **Automated Execution After Approval:** Once approved, `/graph` schedules tasks, persists state in `.graph/runs/<task-slug>.md`, runs `graphify update .`, invokes independent `/review`, routes failed units for repair, updates `context/progress-tracker.md`, and records any defect lessons in `context/lessons.md`.

## 2. Compact Worker Task Contract
Every task dispatched by `/graph` must specify four explicit fields before coding begins:
- **Input:** Approved blueprint section, upstream artifacts, and relevant `context/` files.
- **Output:** Exact files/endpoints/components to create or update.
- **Acceptance Checks:** Observable test, build, and behavioral conditions that define "done."
- **Forbidden Scope:** What the worker must *not* touch (preventing accidental edits to neighbor modules).

## 3. Parallel Contention & Shared Resources
Independent tasks may run concurrently **only** when file ownership is disjoint (or isolated in Git worktrees) and shared contracts are settled first. Never run parallel edits against this project's contention hotspots:
- src/app/api/sync/route.ts
- src/app/api/email/route.ts
- src/app/api/checkin/route.ts
- convex/functions.ts

## 4. Actionable Rejections & Failed-Unit Repair Loop
When `/review` finds a defect, **never regenerate the whole feature**. Return **only the failed unit** with a reproducible repair packet:
- `Failed Unit` (task ID & file) → `Reproducible Condition` → `Observed Failure` → `Expected Behavior` → `Permitted Repair Scope` → `Recheck (local + integration)`.
- Cap automatic retries at **3 attempts per task**. At the limit, stop and **diagnose the root cause**—do not blindly assume the worker failed: check whether the *code*, *environment*, *requirement*, or *verification check itself* is at fault, preserve `.graph/runs/`, and surface options to the user.

## 5. Single-Owner Persistence

| Information | Single Owner |
|---|---|
| Durable product & engineering rules | Relevant files under `context/` |
| Feature-specific plans & task dependency tables | `context/blueprints/<feature>.md` via `/architect` |
| Active task states (`pending/ready/running/blocked/failed/verified`) | `.graph/runs/<task-slug>.md` via `/graph` coordinator |
| Global visual tokens & interface rules | `context/ui-tokens.md` & `context/ui-rules.md` |
| Implemented, approved reusable UI patterns | `context/ui-registry.md` via `/imprint` |
| Confirmed project progress | `context/progress-tracker.md` (post-`/review` + Graphify check) |
| Evidence-backed lessons from fixed defects | `context/lessons.md` (post-repair / post-`/review`) |
| Temporary session handoff | `memory.md` via `/remember` |
