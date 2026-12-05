# B.E.S.T Event Hub — Agent Instructions

This repository holds durable project context in `context/`. Route every task to the owning context files below and enforce these operating invariants before modifying code.
- `CLAUDE.md` is strictly `@AGENTS.md` and `.claude/skills/` mirrors `.agents/skills/`. Keep all durable instructions in `AGENTS.md` and `context/`.

---

## 1. Selective Context Loading (Start Here)

Load **only** the `context/` files relevant to the current task:
- Read product, architecture, code-standards, and `context/lessons.md` context matching the modules you touch.
- Read `context/build-plan.md` when phase sequencing or milestone scope matters.
- **Selective Reference Archive (`context/source-spec.md`):** Do **not** load `context/source-spec.md` on routine isolated edits. Consult only the relevant section(s) when `/architect` drafts a phase/feature blueprint, when `/review` audits milestone completeness, or when exact copy, pricing, field lists, or edge-case criteria are needed.
- Keep unrelated context out of the window so attention stays sharp on active requirements.

## 2. Context Map

- `context/project-overview.md` — Product purpose, roles, business rules, workflows, edge cases, and acceptance checks
- `context/source-spec.md` — Verbatim original specification & locked discovery decisions *(consult selectively during `/architect` & milestone `/review`—never load on every turn)*
- `context/architecture.md` — System boundaries, folder layout, workspace/auth model, and security invariants
- `context/build-plan.md` — Intended milestone sequence (expand active phases via `/graph` → `/architect`)
- `context/code-standards.md` — Stack conventions, CLI-verifiable seams, comment hygiene, and exact verification commands
- `context/library-docs.md` — Approved stack packages, provider adapter boundaries, and dependency policy
- `context/graph-system.md` — Graph coordination spine, worker contracts, failed-unit repair loop, and state ownership
- `context/progress-tracker.md` — Actual completed & verified work (confirm code-state claims against Graphify)
- `context/lessons.md` — Evidence-backed lessons (`Rule / Evidence / Structural Guard / Applies To`)
- `context/ui-tokens.md` — Visual primitives, dual-theme contrast, typography scale, spacing, and inspiration sources
- `context/ui-rules.md` — Zero-native-control rule, persistent-shell skeletons, motion curves, mobile ergonomics, and states
- `context/ui-registry.md` — Living ledger of reusable UI patterns proven in implementation (managed by `/imprint`)
- `memory.md` — Temporary session handoff managed via `/remember` (subordinate to durable `context/`)

---

## 3. Authority Order (Highest to Lowest)

1. **The user's current explicit instruction.**
2. **The approved feature blueprint** in `context/blueprints/`.
3. **Applicable project context** (`context/architecture.md`, `context/code-standards.md`, `context/library-docs.md`, `context/lessons.md`, `context/ui-tokens.md`, `context/ui-rules.md`, `context/ui-registry.md`).
   - Granular details in `context/source-spec.md` supplement `context/project-overview.md` when blueprinting features, but any newer locked decision in `context/*` or approved blueprint overrides conflicting raw spec wording.
4. **Local project workflow skills** (`.agents/skills/*`).
5. **External companion skills** (`ponytail`, `graphify`, and user-installed specialists).

> **Ponytail & Specialist Alignment:** `ponytail` enforces anti-bloat discipline (YAGNI → reuse existing patterns → stdlib → installed packages → minimal clean code) underneath `context/code-standards.md` and `context/ui-*`.

---

## 4. Builder Communication Profile (Emerging / Intermediate Developer)

- Start each blueprint, review, and handoff with a concise plain-English summary, then provide specific file paths and engineering reasoning.
- Call out non-obvious trade-offs (e.g., server vs. client boundaries, schema constraints, performance implications) so the builder can make informed calls.
- Keep explanations practical and concrete rather than lecturing on basics.

---

## 5. Codebase Lookup — Compulsory Zero-Credit Graphify First

1. **Day-0 Bootstrap:** Right after Phase 1 creates the first source files, initialize Graphify so `graphify-out/graph.json` exists.
2. **Query Before Reading Blindly:** When `graphify-out/graph.json` exists, answer structural/call-graph questions via `graphify query "<question>"`, `graphify path "<A>" "<B>"`, or `graphify explain "<concept>"`.
3. **Zero-Credit AST Sync:** After modifying source files, run `graphify update .` (local AST-only — **0 API tokens / $0**).
4. **Verify Progress Claims:** Confirm `context/progress-tracker.md` claims against `graphify query` before relying on or updating them.

---

## 6. Graph-First Execution Spine (`/graph` Coordinates the Workflow)

**`/graph` is the primary entry point for development.** It routes work proportionally and keeps routine verification credit-efficient:

```text
/graph (entry coordinator)
  ├─ Small isolated change → implement at clean seam → CLI checks → graphify update . → done
  └─ Feature / phase work  → invokes /architect → pauses for user blueprint approval
                           → schedules bounded task contracts (.graph/runs/)
                           → graphify update . (0-credit AST)
                           → fresh-context /review (CLI-fast checks + Anti-Falsification)
                           → returns ONLY failed units for repair (max 3 tries, then /diagnose)
                           → locks defect lessons into structure + updates context/progress-tracker.md
```

- **Installed Workflow Skills:**
  - `/graph` (`.agents/skills/graph/SKILL.md`) — Master coordinator for blueprints, task graphs, `.graph/runs/`, repairs, and trust ratchet.
  - `/architect` (`.agents/skills/architect/SKILL.md`) — Approval-gated blueprints with CLI-verifiable seams and task dependency tables.
  - `/verify` (`.agents/skills/verify/SKILL.md`) — Standalone real-app verifier: auto-syncs `.agents/skills/verify/features/README.md` and drives the booted app end-to-end via fast terminal checks (or live window when requested).
  - `/diagnose` (`.agents/skills/diagnose/SKILL.md`) — Tight red-loop bug diagnosis + `measure → fix → remeasure` performance optimization.
  - `/review` (`.agents/skills/review/SKILL.md`) — Read-only assessor auditing CLI checks, domain risks, comment/UI craft, and Anti-Falsification.
  - `/remember` (`.agents/skills/remember/SKILL.md`) — Session handoffs (`/remember save`, `/remember restore`) and permanent rule lock (`/remember rule`).
  - `/design-system` (`.agents/skills/design-system/SKILL.md`) — Deep 8-layer UI/UX craft extraction from reference URLs or brand specs.
  - `/imprint` (`.agents/skills/imprint/SKILL.md`) — Records implemented, reviewed, approved reusable UI patterns in `context/ui-registry.md`.
  - `/ui-refine` (`.agents/skills/ui-refine/SKILL.md`) — User-triggered post-functional 5-pass UI refinement.

---

## 7. Mandatory Compounding Trust Ratchet & 2-Strike Correction Rule

Every bug fix, `/review` repair, or repeated user instruction (*"stop doing…", "always…", "I told you…", "lock this in"*) MUST make this repository mechanically more reliable before you end your turn. Ask: **"If the next run makes this exact mistake tomorrow, what automated wall catches it first?"**

1. **Encode in Structure First (Inverse Pyramid of Trust):**
   - *Level 1 (Types & Schemas):* Make illegal states unrepresentable in types, Zod/Pydantic schemas, or DB constraints/RLS.
   - *Level 2 (Lint / Structural Check):* Add a lint rule, shared wrapper primitive, or fast structural test assertion.
   - *Level 3 (Behavioral Seam Test):* Add a deterministic CLI regression test against real behavior (never mock-only assertions).
2. **Pin Judgment Rules in Context:** Record human-judgment or convention rules in the owning file (`context/code-standards.md`, `context/architecture.md`, `context/ui-rules.md`) plus a compact entry in `context/lessons.md`.
3. **Confirm to the User:** State in one line: *`Locked in permanently: [structural guard + owning context file].`*

## Core Working Rules
- Keep business rules, state machines, and authorization in server/domain modules with CLI-testable seams—never inside UI components.
- Enforce authentication and tenant/ownership permissions on the server on every private read and write.
- Keep external SDKs behind project-owned adapters defined in `context/architecture.md` and `context/library-docs.md`.
- Write clean, self-explanatory code: **omit narration/rationalization comments**, and write concise **`WHY` / invariant comments** wherever types alone cannot express a critical safeguard or constraint (`context/code-standards.md`).
- **Post-Plan Evolution, New Skills & MCP Tools:** `context/build-plan.md` covers initial v1 milestones only—beyond those phases, `/graph <any new feature>` continues indefinitely via `context/blueprints/<feature-slug>.md`. Whenever user-approved work promotes a former v1 non-goal, adds a new data entity/service/package, or installs an external skill or MCP tool, update the owning `context/*` file (`context/project-overview.md`, `context/architecture.md`, `context/library-docs.md`) in the same wave and keep `.claude/skills/` synced with `.agents/skills/` so durable docs never drift behind live code.
- Reconcile active Git branch, working tree, `.graph/runs/`, and `memory.md` before acting.

## 8. UI Craft, Reference Inspiration & Refinement

For interface work, read `context/ui-tokens.md`, `context/ui-rules.md`, and `context/ui-registry.md` alongside the active blueprint:
- **Reference Links & Screenshots (`/design-system`):** Whenever the user shares reference URLs, screenshots, mockups, or brand colors, run `/design-system` once to extract visible visual DNA and fill in all invisible craft gaps across **all 8 layers** (dual-theme contrast, custom non-native controls, persistent-shell skeletons, motion physics, mobile-native ergonomics, 4px rhythm, complete states, originality). Do **not** re-call `/design-system` automatically inside routine `/graph` waves.
- **Zero Native Browser Controls:** Build custom themed selects/popovers, checkboxes, search inputs, dialogs, and slim scrollbars aligned with `context/ui-tokens.md`.
- **UI Refinement (`/ui-refine`):** Run as a separate user-triggered stage *after* functional implementation and `/review` pass (`/ui-refine` → plan → approval → implementation → `/review` → `/imprint`).

## Framework Note — Verify Current Next.js Docs
Before using changing Next.js App Router APIs (caching, async `params`/`searchParams`, Server Actions, route handlers), verify against `node_modules/next/dist/docs/` (once installed) or current official Next.js documentation rather than relying on older training-data conventions.

## Exact Stack Verification Commands
- Install: `pnpm install`
- Dev: `pnpm dev`
- Typecheck: `pnpm tsc --noEmit`
- Lint: `pnpm lint`
- Test: `pnpm test`
- Build: `pnpm build`

> **Final Rule:** Consult the file that owns a decision before changing the system, and leave every touched seam easier to verify than you found it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
