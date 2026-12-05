# Feature 4: Check‑in

**Surface:** Web Application
**Trigger:** Staff searches and clicks Attend
**Expected Outcome:** Attendance saved with staff metadata

## Sub-features & Journey Steps
1. Authorize staff
2. Find participant
3. Verify not already checked in
4. Create attendance record
5. Return confirmation

## Seed & Preconditions (Isolated State)
- Start from a clean, isolated test account/seed state (never mutate human dev data) and trigger: *Staff searches and clicks Attend*.

## How `/verify` Tests This Journey (Real Booted Runtime)
- **No Unit-Test Shortcut:** `/review` already ran `pnpm test` unit tests. Drive **Check‑in** through the **real booted runtime / headless E2E harness** defined in `.agents/skills/verify/SKILL.md` (creating the reusable journey script first if one does not exist yet).
- Assert observable end-to-end outcomes, reload/re-query persistence, and zero runtime/console/server errors:
  - [ ] Duplicate check‑in blocked
  - [ ] Staff ID recorded
  - [ ] Walk‑in flagged when used

## Edge Cases & Gotchas (Never Weaken Checks to Force Green)
- Concurrent check‑in
- Missing participant
- Walk‑in flag
