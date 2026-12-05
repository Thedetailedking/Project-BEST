---
name: remember
description: Manage session handoffs in memory.md ('/remember save', '/remember restore') or permanently lock a user preference/correction into project structure and context ('/remember rule').
---

# /remember — Session Continuity & Permanent Rule Lock for B.E.S.T Event Hub

Supports three explicit modes:
- `/remember save` — write a concise, secret-free session handoff to `memory.md`
- `/remember restore` — reconcile `memory.md` against live Git + Graphify truth
- `/remember rule <instruction>` — lock a repeated preference or correction permanently into structure + `context/`

If invoked as bare `/remember` without arguments, ask whether to **save**, **restore**, or **lock a permanent rule**.
**Strict Secret Ban:** Never write API keys, tokens, passwords, cookies, or private credentials into `memory.md` or `context/`.

---

## 1. Save Mode (`/remember save`)
1. Inspect active Git branch, working tree, active `.graph/runs/` file, and `graphify query` state.
2. Summarize any existing unfinished handoff in `memory.md` before replacing it.
3. Write a compact handoff (under ~90 lines; cite `context/` and `.graph/runs/` paths rather than duplicating them):

```markdown
# Memory — [Active Feature or Session]

**Last updated:** [YYYY-MM-DD HH:mm]
**Git branch:** [branch + clean/dirty status]
**Active Blueprint / Graph Run:** [paths in `context/blueprints/` and `.graph/runs/`, if any]

## Completed This Session
- [Verified items]

## Unfinished Work & Current State
- [In-progress files, uncommitted edits, or blockers]

## Next Session Starts With
1. [Single concrete command — e.g., `/graph resume <slug>`]
```

4. Do **not** mark `.graph/runs/` tasks `verified` or update `context/progress-tracker.md` inside `/remember save`. Confirm: *`Memory saved to memory.md.`*

---

## 2. Restore Mode (`/remember restore`)
1. Read `memory.md` and `AGENTS.md`.
2. Reconcile against live Git status, referenced `.graph/runs/` state, and `graphify query`. **Live code and durable `context/` always outrank stale `memory.md` notes.**
3. Report verified state, uncommitted work, and the single recommended next step, then **wait for user confirmation** before editing code.

---

## 3. Permanent Rule Lock (`/remember rule`)
Use whenever the user states a standing preference, corrects a UI/code taste detail, repeats an instruction, or says *"lock this in"*:
1. **Generalize to the Right Class + Record Exact `Why`:** Write the rule at the **component or module class level** (broad enough to protect the next component, narrow enough not to break unrelated elements—e.g., *"Raised surfaces use subtle shadow, not heavy borders"*), recording the user's exact **Why** (never inventing one silently).
2. **Encode in Structure First:** Add or update the type/schema constraint, lint rule, shared UI/service helper, or structural test that enforces the rule mechanically.
3. **Pin in Owning Context:** Update `context/code-standards.md`, `context/architecture.md`, or `context/ui-rules.md` and append a compact `Rule / Evidence / Structural Guard / Applies To` entry in `context/lessons.md`.
4. Confirm in one line: *`Locked in permanently: [structural guard + context file path].`*
