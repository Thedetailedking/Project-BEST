# Start Here — B.E.S.T Event Hub

> **Event registration, email automation, and attendance management hub**
>
> Platform Surface: **WEB** | Configured for **T3 Code** | Builder Profile: **Emerging / Intermediate Developer**

Welcome! This folder gives your AI coding tool clear rules, a step-by-step plan, and built-in checks for **B.E.S.T Event Hub**—so it builds smoothly without breaking working code or forgetting what you decided.

## Step 1: Open This Folder in Your Coding Agent

Open the `best-event-hub/` folder directly in **T3 Code**.

## Step 2: Paste This One-Time Setup Prompt Into Your Agent Chat

Copy the entire block below and send it as your first message. Your agent will install the helper tools (`graphify`, `ponytail`), check the setup, and start **Phase 1** inside `/graph`.

```markdown
I just opened this Graph Engineering workspace for **B.E.S.T Event Hub** (`best-event-hub`).

Please run this one-time setup before writing any application code:
1. Read `AGENTS.md`, then read `context/project-overview.md`, `context/architecture.md`, `context/build-plan.md`, `context/code-standards.md`, and `context/graph-system.md`.
2. Install these required companion skills for this project:
- Graphify: `npx skills add safishamsi/graphify` — Zero-credit AST knowledge graph
- Ponytail: `npx skills add DietrichGebert/ponytail` — Feature behavior memory
3. For Graphify, also ensure the local Python package (`graphifyy`) is installed so zero-credit AST indexing (`graphify update .` and `graphify query`) works once Phase 1 source files exist. If Python is missing on my machine, guide me through installing it step by step.
4. Confirm all local workflow skills in `.agents/skills/` (including `/graph`, `/architect`, `/verify`, `/diagnose`, `/review`, and `/remember`) are visible and ready.
5. Give me a clear plain-English summary paired with concise architectural reasoning.
6. Now enter `/graph` for **Phase 1** from `context/build-plan.md`: have `/graph` invoke `/architect` to draft the Phase 1 blueprint in `context/blueprints/` and pause for my explicit approval—then once I approve, `/graph` will drive implementation, Graphify indexing, and independent `/review` automatically.

Builder profile: Emerging / Intermediate Developer.
```

## How Your Daily Workflow Flows

```text
1. Paste Setup Prompt  ──▶  2. /graph (Plan ─▶ Your OK ─▶ Build ─▶ Auto-Check)
                                    │
                                    ▼
                            3. /verify (Test the real running app end-to-end)
                                    │
                                    ▼
                            4. Ship  ·  /diagnose (bugs)  ·  /remember (save/rules)
```

## What to Type (Quick Command Cheat Sheet)

| Command | When to Use It |
|---|---|
| `/graph <what to build>` | **Start any feature or phase** (e.g., `/graph Start Phase 2`). Plans first, waits for your OK, builds it, and auto-checks the code. |
| `/verify` | **Test the real running app:** Automatically updates your feature map and tests your booted app end-to-end via fast terminal checks (or say *"open it in the browser"* if you want a live visual walkthrough). |
| `/diagnose <bug or slow step>` | **Fix hard bugs or slow pages** using real before-and-after measurements instead of guesswork. |
| `/remember rule` | **Never repeat a correction twice:** Say *"lock this in"* or run `/remember rule` to turn a preference into a permanent automatic check. |
| `/remember save` / `restore` | **Pause or switch chats anytime:** Saves your exact progress before closing and picks back up in a fresh chat. |
| `/design-system` & `/ui-refine` | Turn a website link or screenshot into a complete design system early, then polish screens after features work |

## What Each File in This Folder Does

| File or Skill | Role & Ownership |
|---|---|
| `AGENTS.md` | Main instruction router, project rules, and automatic quality checks |
| `context/project-overview.md` | Product purpose, user roles, core workflows, edge cases & acceptance checks |
| `context/source-spec.md` _(Reference Archive)_ | Your verbatim original spec & locked Q&A decisions; read selectively when `/architect` plans a phase |
| `context/architecture.md` | Folder layout, system boundaries, auth model, and security rules |
| `context/build-plan.md` | Milestone-by-milestone roadmap and phase acceptance gates |
| `context/code-standards.md` | Coding rules, comment hygiene & exact test/build commands |
| `context/library-docs.md` | Approved packages and integration boundaries |
| `context/graph-system.md` | How `/graph` coordinates tasks, repairs failures, and tracks progress |
| `context/progress-tracker.md` _(Living Ledger)_ | Starts empty on Day 0; updated only after work passes `/review` |
| `context/lessons.md` _(Living Ledger)_ | Starts empty on Day 0; records permanent fixes from real bugs |
| `memory.md` _(Living Handoff)_ | Temporary session notes managed by `/remember save` and `/remember restore` |
| `context/ui-tokens.md` & `context/ui-rules.md` | Dual-theme visual tokens, custom controls, skeleton loading & motion rules |
| `context/ui-registry.md` _(Living Ledger)_ | Starts empty; populated by `/imprint` only after reusable UI components are built and checked |
| `/design-system`, `/imprint` & `/ui-refine` | Reference URL/screenshot design extraction, reusable UI registry, and final screen polish |
| `/graph` | **Main coordinator** — plans via `/architect`, builds tasks, runs `/review`, and repairs issues |
| `/architect` | Drafts approval-gated blueprints in `context/blueprints/` before large edits |
| `/verify` | Standalone real-app verifier — auto-syncs `.agents/skills/verify/features/` and tests the booted app |
| `/diagnose` | Reproduces bugs cleanly and optimizes slow code with before/after proof |
| `/review` | Independent final check: blueprint match, stack commands, code hygiene & honesty checks |
| `/remember` | Session handoffs (`/remember save`, `/remember restore`) & permanent rules (`/remember rule`) |
- `CLAUDE.md` is strictly `@AGENTS.md` and `.claude/skills/` mirrors `.agents/skills/` so Claude Code and T3 Code never drift from `AGENTS.md`.
