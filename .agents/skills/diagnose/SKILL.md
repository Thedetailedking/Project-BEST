---
name: diagnose
description: Disciplined root-cause loop for hard bugs, flaky failures, 3-strike /graph stalls, and performance bottlenecks in B.E.S.T Event Hub. Use when something throws, fails, behaves unexpectedly, or runs slowly.
---

# /diagnose — Red-Loop Bug Diagnosis & Evidence-Driven Performance

Solve hard bugs and performance regressions through **observable CLI feedback loops**—never by staring at code and guessing. Redact any secret in outputs as `<REDACTED>`.

## Communication Style (Emerging / Intermediate Developer)
Balances clear plain-English summaries with concise architectural reasoning and file-level pointers.

---

## Branch A — Bug & Regression Diagnosis (6 Mandatory Phases)

### Phase 1: Build a Tight, Red-Capable CLI Loop
Construct **one fast, deterministic, unattended command** (failing test in `pnpm test`, `curl`/HTTP script, CLI invocation, or minimal harness) that drives the real bug path and goes **red on this exact symptom**:
- **Completion Criterion (No Red Command = No Phase 2):** Name the single command, run it once, and show its redacted failing output. Stop and ask the user for environment/trace access if a loop genuinely cannot be constructed—do not theorize without a loop.

### Phase 2: Reproduce & Minimize
Shrink inputs, config, and steps one cut at a time (re-running the loop after each cut) until **every remaining element is load-bearing** (removing any piece makes the loop go green).

### Phase 3: Rank 3–5 Falsifiable Hypotheses
List **3–5 ranked hypotheses** before editing code. State a concrete prediction for each:
> *"If <X> is the root cause, changing <Y> will make the red loop turn green."*

### Phase 4: Targeted `[DEBUG-xxxx]` Instrumentation
Test one variable at a time. Prefix any temporary log with a unique tag such as `[DEBUG-7f2a]` so Phase 6 cleanup is a single grep.

### Phase 5: Real-Seam Regression Test, Fix & Compounding Ratchet
1. Turn the minimal repro into an automated test at the **real behavioral seam** (watch it fail first).
2. Fix the root cause (never slap a rationalization comment on a symptom) and watch the test + `pnpm test` pass.
3. **Apply the Compounding Trust Ratchet (`AGENTS.md`):** Lock the class of bug into a type/schema constraint, lint/structural check, or seam test + `context/lessons.md` entry so it cannot recur.

### Phase 6: Cleanup Gate
- [ ] Original un-minimized repro passes cleanly
- [ ] Zero `[DEBUG-...]` tags or throwaway scripts remain (`grep` verified)
- [ ] `graphify update .` executed

---

## Branch B — Performance Bottlenecks (`measure → diagnose → propose → implement → remeasure → keep or revert`)

Use when **B.E.S.T Event Hub** has a latency, query, memory, render, or bundle-size regression:

1. **Measure Baseline First:** Capture real wall-clock latency, query count / `EXPLAIN` plan, memory, or bundle size before touching code. Never invent numbers.
2. **Prove the Bottleneck:** Use profiling output and `graphify query` to isolate the exact hotspot (N+1 queries, waterfalls, missing indexes, oversized client imports, unnecessary re-renders).
3. **Protect Auth & Tenant Safety:** Correctness outranks speed. Never cache user/tenant-scoped data with a key that could leak across accounts or serve stale authorization state; obtain approval before adding DB indexes or schema changes.
4. **Propose Minimal Fix → Implement → Remeasure:** Re-run the exact baseline benchmark plus `pnpm test` and `pnpm build`:
   - **Keep** only when numbers prove a meaningful gain and all checks stay green.
   - **Revert immediately** if metrics do not improve, regress, or add complexity that does not pay for itself.
