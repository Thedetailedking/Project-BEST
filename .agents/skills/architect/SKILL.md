---
name: architect
description: Blueprint substantial B.E.S.T Event Hub features or phases before code is written. Use when invoked by /graph, when starting a build-plan phase, or when requirements touch multiple modules, schemas, or permissions.
---

# /architect — Implementation Blueprinting for B.E.S.T Event Hub

Turn the request, owning `context/` files, and verified code state into an approval-ready blueprint with **CLI-verifiable seams** and bounded task contracts.
**Scope Boundary:** Author only `context/blueprints/<feature-slug>.md`. Leave application source files, `.graph/runs/`, and `context/progress-tracker.md` untouched while operating as `/architect`.

## Communication Style (Emerging / Intermediate Developer)
Balances clear plain-English summaries with concise architectural reasoning and file-level pointers.

---

## 1. Establish Reality & Prior Lessons
1. Read `AGENTS.md`, then load **only** the `context/` files relevant to this scope (`context/project-overview.md`, `context/architecture.md`, `context/build-plan.md`, `context/code-standards.md`, `context/library-docs.md`, and `context/lessons.md`).
- **Selective Spec Cross-Check:** When drafting a phase or feature blueprint, read the relevant section(s) of `context/source-spec.md` to capture exact form fields, pricing, copy, status enums, manual-vs-automated boundaries, and acceptance criteria omitted from summaries (honoring any newer locked decisions in `context/*` first).
- For interface work, read `context/ui-tokens.md`, `context/ui-rules.md`, and `context/ui-registry.md`.
2. Inspect the active Git branch and existing code:
   - When `graphify-out/graph.json` exists, run `graphify query` to confirm what actually exists on this branch.
   - Separate **implemented behavior**, **settled context rules**, **assumptions**, and **open decisions**.
3. **Ecosystem & Package Freshness Check (Before Scaffolding or Installing):**
   - Whenever this phase/feature scaffolds project structure, installs new packages, or integrates an external SDK, verify the exact current official package names, install commands, and **Next.js** directory/config conventions against live registries or official docs *before* finalizing the blueprint.
   - If any suggested package name, config filename, or folder convention in `context/library-docs.md`, `context/architecture.md`, or `context/build-plan.md` is outdated, use the current official standard in the blueprint and include an explicit task to update the owning `context/` file.
4. **One-Time Visual Identity Check (Before First UI Phase Only):**
   - When drafting the first blueprint that builds visible UI pages/screens (skip during pure backend/scaffold setup), check the `Visual Identity Status` line at the top of `context/ui-tokens.md`.
   - If it still says `Starter Defaults (Unconfirmed)` or `Inspiration Provided`, pause with **one short question** offering: **(A)** Run `/design-system` with 1–3 inspiration links, screenshots, or preferred brand colors first, or **(B)** Keep the starter defaults and proceed immediately.
   - Once confirmed (either after `/design-system` or user approval of defaults), include updating `Visual Identity Status` in `context/ui-tokens.md` to `Confirmed` so later phases never ask again.

## 2. Mandate CLI-Verifiable Seams & Domain Risk Guards
Design every feature so 95% of its behavior can be proven via fast local CLI checks (`<2s`, near-zero token cost):
- Place validation, authorization, state transitions, and calculations in domain/service modules callable directly from CLI tests—decoupled from UI click handlers.
- Account for every applicable **B.E.S.T Event Hub** domain risk hotspot:
- **Authorization:** _Failure mode:_ Role leakage across endpoints → _Required check:_ Verify JWT role before each operation
- **Webhook Security:** _Failure mode:_ Resend webhook replay attack → _Required check:_ Validate HMAC signature and nonce
- **Idempotency:** _Failure mode:_ Duplicate automation emails → _Required check:_ Check stored idempotency key before send
- **Check‑in:** _Failure mode:_ Concurrent duplicate attendance records → _Required check:_ Atomic upsert with unique participant‑event key
- **Sync Integrity:** _Failure mode:_ Overwriting newer Sheet data → _Required check:_ Compare timestamps before Convex upsert
- Sequence tasks that touch shared contention paths (`context/architecture.md`) so parallel workers never collide.

## 3. Triage Decisions Proportionally & Evolve Context Beyond v1
- Follow settled decisions in `context/` directly (cite the owning file rather than copying its rules).
- **Going Beyond Initial Phases:** `context/build-plan.md` only covers initial v1 milestones. When the user requests a new v2+ feature, promotes a former v1 non-goal, or introduces a new package, external skill, or MCP server, include an explicit task in the blueprint to update `context/project-overview.md`, `context/architecture.md`, or `context/library-docs.md` so durable context evolves cleanly alongside the code.
- Decide ordinary implementation details cleanly using `context/code-standards.md`.
- Ask **one focused question at a time** (recommending the strongest option) only for genuine product, schema, or security trade-offs.

## 4. Blueprint Output Structure
Write `context/blueprints/<feature-slug>.md` (scaling depth dynamically to match complexity):

```markdown
# [Feature / Phase] — Implementation Blueprint

### Goal & Observable Behavior
User/system inputs, actions, outputs, and scope boundaries.

### Existing Context & Applicable Lessons
Verified code state, owning `context/` pointers, and applicable guards from `context/lessons.md`.

### Data, State & Server Authorization
Entities, idempotent migrations, state transitions, and server-side tenant/role checks.

### CLI-Verifiable Seams & Shared Interfaces
Pure domain/service functions, route/command contracts, and provider adapters testable without GUI clicks.

### UI Craft & States
Screens, custom non-native controls, persistent-shell skeleton shapes (`loading`, `empty`, `error`, `populated`), responsive mobile/desktop ergonomics, and `context/ui-registry.md` patterns to reuse.

### Observable Edge & Failure Cases
Empty inputs, long/overflowing strings, duplicate submissions, permission denials, and provider failures.

### Implementation Tasks
| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|----|---------------|------------|-------------------------------|-----------------------|
| T1 | ... | — | Owns: ... / Leave untouched: ... | ... |
| T2 | ... | T1 | Owns: ... / Leave untouched: ... | ... |

### Verification Plan
Exact CLI commands from `context/code-standards.md` plus any `.agents/skills/verify/features/` updates needed.

### Open Decisions
Only unresolved items that genuinely block approval.
```

## 5. Completion Criterion & Human Gate
Done when `context/blueprints/<feature-slug>.md` is written with zero circular dependencies, every task names a checkable CLI acceptance test, and you announce **`Blueprint ready.`** and **pause for explicit user approval** before any implementation starts.
- **Never treat silence as approval.**
- If implementation later uncovers a fundamental plan flaw, return to `/architect` to revise and re-approve the blueprint rather than redesigning silently.
