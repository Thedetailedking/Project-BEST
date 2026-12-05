# Feature 3: Automation Dispatch

**Surface:** Web Application
**Trigger:** Convex scheduled function
**Expected Outcome:** Timed messages sent once per participant

## Sub-features & Journey Steps
1. Select due automations
2. Build idempotency key
3. Send email via Resend
4. Record execution
5. Retry on transient error

## Seed & Preconditions (Isolated State)
- Start from a clean, isolated test account/seed state (never mutate human dev data) and trigger: *Convex scheduled function*.

## How `/verify` Tests This Journey (Real Booted Runtime)
- **No Unit-Test Shortcut:** `/review` already ran `pnpm test` unit tests. Drive **Automation Dispatch** through the **real booted runtime / headless E2E harness** defined in `.agents/skills/verify/SKILL.md` (creating the reusable journey script first if one does not exist yet).
- Assert observable end-to-end outcomes, reload/re-query persistence, and zero runtime/console/server errors:
  - [ ] Idempotency key prevents duplicate
  - [ ] Failed jobs retried
  - [ ] Execution log present

## Edge Cases & Gotchas (Never Weaken Checks to Force Green)
- Timezone change
- Already sent
- Webhook failure
