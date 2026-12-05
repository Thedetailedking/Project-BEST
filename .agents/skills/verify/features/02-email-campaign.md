# Feature 2: Email Campaign

**Surface:** Web Application
**Trigger:** Admin clicks Send
**Expected Outcome:** Eligible participants receive email, outcomes stored

## Sub-features & Journey Steps
1. Validate template
2. Resolve audience
3. Confirm bulk send
4. Batch send via Resend
5. Record results

## Seed & Preconditions (Isolated State)
- Start from a clean, isolated test account/seed state (never mutate human dev data) and trigger: *Admin clicks Send*.

## How `/verify` Tests This Journey (Real Booted Runtime)
- **No Unit-Test Shortcut:** `/review` already ran `pnpm test` unit tests. Drive **Email Campaign** through the **real booted runtime / headless E2E harness** defined in `.agents/skills/verify/SKILL.md` (creating the reusable journey script first if one does not exist yet).
- Assert observable end-to-end outcomes, reload/re-query persistence, and zero runtime/console/server errors:
  - [ ] Recipient count matches estimate
  - [ ] No duplicate sends
  - [ ] All outcomes logged

## Edge Cases & Gotchas (Never Weaken Checks to Force Green)
- Invalid addresses
- Duplicate recipients
- Resend rate limit
