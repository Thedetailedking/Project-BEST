# Feature 1: Sheet Sync

**Surface:** Web Application
**Trigger:** Apps Script scheduled push
**Expected Outcome:** Convex reflects latest Sheet rows

## Sub-features & Journey Steps
1. Validate payload
2. Map fields
3. Upsert participant
4. Log outcome

## Seed & Preconditions (Isolated State)
- Start from a clean, isolated test account/seed state (never mutate human dev data) and trigger: *Apps Script scheduled push*.

## How `/verify` Tests This Journey (Real Booted Runtime)
- **No Unit-Test Shortcut:** `/review` already ran `pnpm test` unit tests. Drive **Sheet Sync** through the **real booted runtime / headless E2E harness** defined in `.agents/skills/verify/SKILL.md` (creating the reusable journey script first if one does not exist yet).
- Assert observable end-to-end outcomes, reload/re-query persistence, and zero runtime/console/server errors:
  - [ ] All rows upserted
  - [ ] Idempotent on repeat
  - [ ] Sync log created

## Edge Cases & Gotchas (Never Weaken Checks to Force Green)
- Missing IDs
- Invalid email
- Duplicate rows
