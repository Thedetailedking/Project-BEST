---
name: graph
description: Primary development coordinator for B.E.S.T Event Hub. Use as the front door for new features, build-plan phases, multi-file changes, or resuming an active run in .graph/runs/.
---

# /graph — Master Graph Engineering Coordinator for B.E.S.T Event Hub

Coordinate work end-to-end from request to verified completion while keeping routine waves **credit-efficient** (fast CLI verification inside waves; standalone `/verify` reserved for milestone user-POV runs).

## Communication Style (Emerging / Intermediate Developer)
Balances clear plain-English summaries with concise architectural reasoning and file-level pointers.

---

## 1. Reconcile Reality First
- Check the active Git branch and working tree (preserve unrelated uncommitted edits).
- Read `AGENTS.md`, relevant `context/*` files, `context/lessons.md`, active `.graph/runs/` records, and `memory.md` when resuming.
- When `graphify-out/graph.json` exists, run `graphify query` to confirm actual code state on this branch.

## 2. Route Proportionally
- **Direct Execution (Small / Isolated Change):** Implement at the clean domain/UI seam following `context/code-standards.md`, run stack CLI checks, run `graphify update .`, apply the Compounding Trust Ratchet if fixing a defect, and report verified results.
- **Full Graph Spine (Feature, Phase, or Multi-Module Scope):**
  1. Require an approved blueprint in `context/blueprints/`—invoke `/architect` first if none exists and pause **only** for open product questions and explicit blueprint approval.
  2. Drive the approved task graph automatically to verified completion.

## 3. Persist Run State (`.graph/runs/<task-slug>.md`)
`/graph` is the **sole writer** to `.graph/runs/<task-slug>.md`. Track every task with these exact 6 states:
- `pending` — waiting on upstream dependencies
- `ready` — dependencies & shared contracts satisfied; eligible to dispatch
- `running` — worker currently executing
- `blocked` — waiting on external input or human decision
- `failed` — execution or `/review` verification failed
- `verified` — acceptance criteria + CLI `/review` passed with observed evidence

## 4. Dispatch Bounded Worker Contracts & Guard Contention Zones
Give every worker a 4-part contract: **Input** (`context/` + blueprint slice), **Output** (owned files), **Acceptance Checks** (CLI tests + edge cases), and **Forbidden Scope** (neighbor modules left untouched).

**B.E.S.T Event Hub Contention Hotspots (Sequence Explicitly — Never Edit Concurrently):**
- `src/app/api/sync/route.ts`
- `src/app/api/email/route.ts`
- `src/app/api/checkin/route.ts`
- `convex/functions.ts`

After every code-modifying wave:
- Initialize Graphify during Phase 1 once source files exist so `graphify-out/graph.json` is created.
- Run `graphify update .` on every subsequent wave (**0 API tokens / $0**).

## 5. Independent CLI-Fast `/review` & Targeted Repair Loop
Run `/review` in an independent context (routine waves run fast CLI checks without opening interactive browsers):
- **T3 Code:** Launch /review in a fresh delegated/subagent context so the reviewer audits files and tests without inheriting implementer blind spots.

- **`PASS`:** Mark tasks `verified` in `.graph/runs/` and dispatch newly `ready` tasks.
- **`PASS WITH ISSUES` / `BLOCKED`:** Return **only the failed unit** with a 6-part repair packet:
  1. `Failed Unit` (task ID & file)
  2. `Reproducible Condition` (exact input, viewport, or CLI command)
  3. `Observed Failure`
  4. `Expected Behavior`
  5. `Permitted Repair Scope` (strictly bounded)
  6. `Recheck` (local fix check + affected integration checks)
- **3-Attempt Cap → `/diagnose`:** After 3 failed repair attempts on one task, stop retrying and run `/diagnose` to isolate whether code, environment, requirement, or check is broken. Preserve `.graph/runs/` and report clearly.

## 6. Compounding Trust Ratchet & Completion Criterion
Done when every task in `.graph/runs/<task-slug>.md` is `verified`, `graphify update .` is current, `context/progress-tracker.md` is updated, and:
- **Ratchet Applied:** Any defect or retry encountered during the run is locked into a structural guard (type/schema, lint/structural test, or behavioral seam test) + `context/lessons.md` entry.
- Invoke `/imprint` when a reviewed, user-approved reusable UI pattern emerged.
- Recommend `/verify` when a user-facing milestone is ready for end-to-end real-app testing, or `/remember save` when pausing.
