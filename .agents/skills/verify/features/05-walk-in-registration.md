# Feature 5: Walk‑in Registration

**Surface:** Web Application
**Trigger:** Staff adds new walk‑in
**Expected Outcome:** Walk‑in appears in participant list and Sheet

## Sub-features & Journey Steps
1. Capture minimal data
2. Check for possible matches
3. Create Convex record
4. Write back to Sheet
5. Log audit entry

## Seed & Preconditions (Isolated State)
- Start from a clean, isolated test account/seed state (never mutate human dev data) and trigger: *Staff adds new walk‑in*.

## How `/verify` Tests This Journey (Real Booted Runtime)
- **No Unit-Test Shortcut:** `/review` already ran `pnpm test` unit tests. Drive **Walk‑in Registration** through the **real booted runtime / headless E2E harness** defined in `.agents/skills/verify/SKILL.md` (creating the reusable journey script first if one does not exist yet).
- Assert observable end-to-end outcomes, reload/re-query persistence, and zero runtime/console/server errors:
  - [ ] Match warning shown
  - [ ] Sheet write succeeds or retries
  - [ ] Audit log created

## Edge Cases & Gotchas (Never Weaken Checks to Force Green)
- Match found
- Sheet write failure
- Duplicate walk‑in
