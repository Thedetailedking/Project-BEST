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
- **Rule:** Never write `transition-[transform,colors]` (Tailwind's `colors` is a utility shorthand, not a CSS property name—use `transition-[transform,color,background-color,border-color]`) or `transition-[width]`/`transition-[height]` (animate `transform`/`scaleX` instead). Enforce `h-11` / `min-h-11` (`>= 44px`) on all mobile buttons, tabs, icon toggles, and `<Switch>` controls, never apply `truncate` to bare inline `<span>` elements without `block`/`inline-block`, and initialize `ThemeProvider` to a deterministic SSR value before syncing DOM theme state in `useEffect`.
- **Evidence:** Phase 2 `/review` caught `.transition-\[transform\,colors\]` emitting invalid `transition-property: transform, colors`, `36px` (`h-9`) tabs/toggles on `/sign-in`, and light-mode contrast/hydration risk in `BrandMark` and `ThemeProvider`. Phase 3 `/review` caught a `24px` `<Switch>` hit area and `truncate` on an inline `<span>` in `ParticipantsDirectoryView.tsx`. Phase 7 `/review` caught `transition-[width]` on the Dashboard attendance progress bar.
- **Structural Guard:** `tests/ui-craft-guard.test.ts` scans `src/app/` and `src/components/` for invalid `transition-[...,colors]`, `transition-[width|height]`, `transition-all`, `scale-0`, `ease-in`, raw `<select>`, `window.alert|confirm|prompt`, and inline `<span className="...truncate...">` without `block`/`inline-block`.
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

### Bound Convex `.lte()` / `.lt()` Index Queries on Retry Counters and Optional Numeric Fields
- **Rule:** Never slice `.take(limit)` on a status index and filter `attempts < max` in memory (which lets exhausted rows crowd out retryable rows), and always add `.gt("optionalField", 0)` when querying `.lte("optionalField", now)` on optional numeric/timestamp fields so `undefined` records cannot sort first and starve active records.
- **Evidence:** Phase 6 `/review` caught exhausted `automation_executions` (`next_retry_at: undefined`) sorting ahead of retryable rows in `by_status_next_retry`; Phase 7 `/review` caught `pullPendingWritebacksInternal` filtering `attempts < 5` after `.take(bound)`.
- **Structural Guard:** `.gt("next_retry_at", 0).lte("next_retry_at", now)` in `convex/automationsMutations.ts:claimDueExecutions`, `by_status_attempts_created_at` (`.lt("attempts", 5)`) in `convex/checkin.ts:pullPendingWritebacksInternal`, plus 55-exhausted-row starvation regression tests in `tests/convex-automations.test.ts` and `tests/convex-checkin.test.ts`.
- **Applies To:** `convex/automationsMutations.ts`, `convex/checkin.ts`, and all future Convex retry queue queries.

### Mirror Shared Webhook/Sync Secrets into Convex Env When Public Convex Actions Re-Verify Signatures
- **Rule:** Whenever a Next.js API route forwards a raw HMAC-signed payload to a public Convex `action` that re-verifies the signature inside Convex (`convex/checkinActions.ts:handleSignedWritebackAction`), configure `SYNC_SHARED_SECRET` in **both** Next.js/Vercel env and Convex env (`npx convex env set SYNC_SHARED_SECRET ...`), and test the live endpoint end-to-end with a signed probe after deploying.
- **Evidence:** Phase 7 live deployment passed Next.js `/api/checkin` HMAC verification against Vercel env, then threw `500 Uncaught ConvexError: {"code":"UNAUTHORIZED_WRITEBACK","message":"Server sync secret is not configured"}` because `SYNC_SHARED_SECRET` had not been set in `moonlit-pika-99` Convex env.
- **Structural Guard:** `apps-script/README.md` setup checklist + missing-secret rejection coverage in `tests/convex-checkin.test.ts`.
- **Applies To:** `convex/checkinActions.ts`, `src/app/api/checkin/route.ts`, `apps-script/README.md`, and any future signed Next.js-to-Convex action bridge.

### Verify Platform-Valid Cron Intervals & Guard Navigation Shell Against Hydration Pop-In
- **Rule:** Never pass unsupported `ClockTriggerBuilder.everyMinutes(n)` values (Google Apps Script strictly restricts `n` to `1, 5, 10, 15, or 30`; prefer `5` on consumer `@gmail.com` accounts to avoid the `90 min/day` cumulative trigger quota), and never render a partial subset of nav links during auth hydration (`currentUser === undefined`)—render uniform skeleton nav pills + single-line `whitespace-nowrap` controls backed by static tests.
- **Evidence:** Phase 7 UI/Apps Script audit caught `everyMinutes(2)` in `apps-script/Code.gs`, reload nav flash (`Overview` + `Participants` jumping to 7 tabs), crammed mobile bottom bar without a `More` drawer, and light-theme `--canvas`/`--surface` contrast flatness (`#f7f8fa` vs `#ffffff`).
- **Structural Guard:** Allowed `.everyMinutes(...)` set assertion in `tests/apps-script-contract.test.ts`, plus light-mode token, `white-space: nowrap`, pill badge, `icon.svg`, and `loading.tsx` assertions in `tests/ui-craft-guard.test.ts`.
- **Applies To:** `apps-script/Code.gs`, `src/components/AppShell.tsx`, `src/app/globals.css`, `src/components/ui/PageSkeleton.tsx`, and all view components.

### Keep Client-Bundled `src/features/*` Imports Extensionless & Mount Shared Shells in App Router Route Groups
- **Rule:** Inside `src/features/*` modules imported by Next.js client components, use extensionless relative imports (`./rbac`, `../auth/rbac`) rather than `.js` extensions (reserving `.js` relative imports for `convex/*.ts` ESM resolution), and wrap authenticated multi-route navigation shells in a Next.js App Router route group `(workspace)/layout.tsx` paired with route-matched `PageSkeleton` variants so sidebar/top-bar chrome never remounts or flashes mismatched skeletons across page switches.
- **Evidence:** Phase 8 `next build` Turbopack failed initially resolving `../auth/rbac.js` and `./rbac.js` inside client-bundled `backup.ts` and `staffAdmin.ts`, and prior un-grouped pages unmounted `<AppShell>` on every client link transition.
- **Structural Guard:** Production `pnpm build` + `(workspace)/layout.tsx`, `PageSkeleton` 8-variant, and `AppShell` scroll assertions in `tests/ui-craft-guard.test.ts`.
- **Applies To:** `src/features/**/*`, `src/app/(workspace)/**/*`, `src/components/AppShell.tsx`, `src/components/ui/PageSkeleton.tsx`.
