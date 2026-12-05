# B.E.S.T Event Hub — Confirmed Engineering Lessons

> **Living Ledger — Starts Empty on Day 0 (Managed by `/graph`, `/diagnose`, `/review` & `/remember rule`)**
>
> Captures reusable, evidence-backed lessons discovered when fixing real defects, failed verification loops, or repeated user corrections—backing the **Compounding Trust Ratchet** so **B.E.S.T Event Hub** gets mechanically more reliable over time.

---

## Rules for Recording Lessons
1. **Encode in Structure First:** Whenever a mistake can be prevented mechanically (type/schema constraint, lint rule, shared wrapper primitive, or automated test), implement the structural guard **first** and cite it below. Use prose alone only when human judgment is genuinely required.
2. **Evidence Required:** Record lessons only from real defects, failed `/review` checks, environment gotchas, or explicit user corrections—keep speculative advice and chat transcripts out.
3. **Promote Global Rules to Owning Files:** Update `context/architecture.md`, `context/code-standards.md`, or `context/ui-rules.md` when a lesson changes permanent standards, and prune entries whose underlying code no longer exists.

## Entry Format

```markdown
### [Short Lesson Title]
- **Rule:** [Concrete positive rule or check to enforce]
- **Evidence:** [Exact bug, regression, or user correction that triggered this]
- **Structural Guard:** [Type, schema, lint rule, wrapper, or test file enforcing this—or "Judgment-only"]
- **Applies To:** [Specific files, routes, components, or provider integrations]
```

---

## Recorded Lessons

### Convex `ctx.db.patch` Retains Omitted Optional Fields on Full-Row Syncs
- **Rule:** When syncing authoritative external rows (e.g., Google Sheets → Convex) where omitted optional keys represent cleared or newly invalid fields, use `ctx.db.replace(id, buildFullDocument(...))` (preserving `created_at`) rather than shallow `ctx.db.patch(id, partialRow)`, so cleared fields cannot survive as stale DB state.
- **Evidence:** Phase 1 `/review` caught that `ctx.db.patch` left stale `normalized_email` and `referrer` values in Convex when a participant's email was updated to `"NILL"` or optional columns were cleared.
- **Structural Guard:** `buildParticipantDocument` + `ctx.db.replace` in `convex/sync.ts`, verified by the update-and-clear regression test in `tests/convex-sync.test.ts`.
- **Applies To:** `convex/sync.ts`, future Convex upsert mutations (`convex/`).

### Tailwind v4 Arbitrary Transition Lists Cannot Use Shorthand `colors` & Touch Controls Require `44px` Floor
- **Rule:** Never write `transition-[transform,colors]` (Tailwind's `colors` is a utility shorthand, not a CSS property name—use `transition-[transform,color,background-color,border-color]`). Enforce `h-11` / `min-h-11` (`>= 44px`) on all mobile buttons, tabs, icon toggles, and `<Switch>` controls, never apply `truncate` to bare inline `<span>` elements without `block`/`inline-block`, and initialize `ThemeProvider` to a deterministic SSR value before syncing DOM theme state in `useEffect`.
- **Evidence:** Phase 2 `/review` caught `.transition-\[transform\,colors\]` emitting invalid `transition-property: transform, colors`, `36px` (`h-9`) tabs/toggles on `/sign-in`, and light-mode contrast/hydration risk in `BrandMark` and `ThemeProvider`. Phase 3 `/review` caught a `24px` `<Switch>` hit area and `truncate` on an inline `<span>` in `ParticipantsDirectoryView.tsx`.
- **Structural Guard:** `tests/ui-craft-guard.test.ts` scans `src/app/` and `src/components/` for invalid `transition-[...,colors]`, `transition-all`, `scale-0`, `ease-in`, raw `<select>`, `window.alert|confirm|prompt`, and inline `<span className="...truncate...">` without `block`/`inline-block`.
- **Applies To:** `src/app/**`, `src/components/**`, `tests/ui-craft-guard.test.ts`.

### Test Public Convex Actions, Provider Adapters, and Out-of-Order Webhook Precedence Directly
- **Rule:** Never stop integration testing at internal mutations when a public Convex `action` or external SDK adapter (`sendViaResend`, `sendTestEmail`, `requestPasswordReset`) orchestrates auth, token generation, or external HTTP calls. Exercise both missing-key/error branches and outbound HTTP payload behavior via Vitest, and enforce monotonic status precedence (`STATUS_RANK`) on webhook status updates so late `email.sent` deliveries never overwrite `delivered`/`bounced`/`complained`.
- **Evidence:** Phase 4 `/review` caught `0%` direct test coverage on `src/features/email/adapter.ts`, `52.5%` on `convex/email.ts` (untested `requestPasswordReset` and eligible `sendTestEmail` send paths), and missing monotonic status precedence in `recordResendWebhookEvent`.
- **Structural Guard:** `STATUS_RANK` monotonic check in `convex/emailMutations.ts` + direct action & adapter test assertions in `tests/email-domain.test.ts` and `tests/convex-email.test.ts` tracked via `vitest.config.ts` coverage.
- **Applies To:** `convex/email.ts`, `convex/emailMutations.ts`, `src/features/email/adapter.ts`, future Phase 5/6 campaign and automation actions.

### Clear Stale Error Fields Explicitly When Retrying Failed Jobs or Deleting Referenced Draft Dependencies
- **Rule:** When a Convex retry/recovery mutation transitions a record out of `"failed"` (e.g., `prepareCampaignRetry` or `recordCampaignBatchOutcomes`), explicitly patch `error_message: undefined` and `last_error: undefined` rather than conditionally omitting the key—and when deleting a referenced template (`deleteTemplate`), unlink `template_id: undefined` on open draft records in the same mutation.
- **Evidence:** Phase 5 `/review` caught that `ctx.db.patch` with conditional `...(item.errorMessage ? ... : {})` preserved attempt-1 `error_message` on successfully retried `campaign_recipients` rows (and `last_error` on `campaigns`), and that deleting a template left existing drafts holding a dangling `template_id`.
- **Structural Guard:** Explicit `error_message: undefined` / `last_error: undefined` patches and draft unlinking in `convex/campaignsMutations.ts`, backed by regression assertions in `tests/convex-campaigns.test.ts`.
- **Applies To:** `convex/campaignsMutations.ts`, `src/components/CampaignsView.tsx`, and future Phase 6 automation retry mutations.

### Bound Convex `.lte()` Index Queries on Optional Numeric Fields Above Zero
- **Rule:** Whenever querying a Convex index with an upper bound on an optional numeric/timestamp field (e.g., `.lte("next_retry_at", now)`), always add `.gt("next_retry_at", 0)` so documents where the field is `undefined` (which sort before numbers in Convex B-trees) cannot fill `.take(limit)` and starve active records.
- **Evidence:** Phase 6 `/review` caught that exhausted `automation_executions` rows (`next_retry_at: undefined`) sorted ahead of retryable rows in `by_status_next_retry` and could starve automatic retries under `.take(batchLimit)`.
- **Structural Guard:** `.gt("next_retry_at", 0).lte("next_retry_at", now)` in `convex/automationsMutations.ts:claimDueExecutions` + `55` exhausted-row starvation regression test in `tests/convex-automations.test.ts`.
- **Applies To:** `convex/automationsMutations.ts` and all future Convex `.withIndex` range queries on optional timestamps.
