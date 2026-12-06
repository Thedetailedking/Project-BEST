# UI Polish, Navigation Rework, Light Contrast & Auto-Sync Fix — Implementation Blueprint

### Goal & Observable Behavior
Resolve every reported navigation, loading, contrast, button/tag wrapping, favicon, and Apps Script auto-trigger gap across **B.E.S.T Event Hub**:
1. **Steady Top Bar & Uniform Loading:** Stop the header and mobile bottom bar from mounting with only 2 tabs (`Overview`, `Participants`) and jumping to 7 tabs after `currentUser` hydrates. Show uniform navigation + page skeletons on reload (`layout.tsx`, `loading.tsx`, `AppShell.tsx`, shared `PageSkeleton`).
2. **Tidy Desktop Bar & Mobile Bottom Bar + "More" Drawer:** Keep desktop header controls cleanly aligned on one line (`whitespace-nowrap`), using compact overflow (`More` menu) on `md` tablet widths so items never collide or wrap; keep mobile `< 768px` bottom navigation capped cleanly (`Overview`, `Participants`, `Check-in` + **`More`** button) where tapping **`More`** slides up a themed bottom sheet drawer containing secondary modules (`Campaigns`, `Automations`, `Email`, `Sync Logs`), active role badge, and sign-out.
3. **Stepped Light Mode Contrast:** Deepen `[data-theme="light"]` canvas (`#EAEEF5` / `#EAEDF3`), recessed wells (`#DFE4EC`), crisp `#FFFFFF` cards, and stronger `1px` hairlines (`rgba(15, 20, 30, 0.16)` / `0.28`) with WCAG AA+ verified ink/status tones across all surfaces.
4. **Zero Two-Line Buttons or Tags:** Audit every button, action link, pill, badge, and status tag across desktop and mobile (`360px`+) so none wrap onto two lines (`whitespace-nowrap` + wrapping at parent container level), backed by a structural Vitest guard.
5. **Project Logo Favicon:** Add [src/app/icon.svg](file:///C:/Users/USER/Documents/proect-best-event-hub/src/app/icon.svg) using the exact `#0033CC` / `#FF9900` PB circuit-node emblem from [BrandMark.tsx](file:///C:/Users/USER/Documents/proect-best-event-hub/src/components/BrandMark.tsx).
6. **Apps Script Auto-Trigger Fix:** Replace unsupported `.everyMinutes(2)` in [apps-script/Code.gs](file:///C:/Users/USER/Documents/proect-best-event-hub/apps-script/Code.gs) with supported `.everyMinutes(5)` (Google Apps Script only permits `1, 5, 10, 15, or 30`) so unattended periodic Sheet sync & walk-in write-back works reliably.

---

### Existing Context & Applicable Lessons
- **Design System & Rules:** `context/ui-tokens.md`, `context/ui-rules.md`, `context/code-standards.md`
- **Completed Baseline:** Phases 1–7 verified (`57/57` tests, `context/progress-tracker.md`)
- **Applicable Lessons (`context/lessons.md`):**
  - Inline `<span className="...truncate...">` requires `block`/`inline-block` (`tests/ui-craft-guard.test.ts`).
  - Never use `transition-all`, `transition-[...,colors]`, `transition-[width|height]`, `scale-0`, `ease-in`, native `<select>`, or `window.alert/confirm/prompt`.
  - Keep `<button>` and interactive triggers `>= 44px` tap target on mobile (`min-h-11`) and `whitespace-nowrap`.

---

### Data, State & Server Authorization
- **Zero schema, auth, or backend data-contract changes.** Existing RBAC permission gating (`canCheckIn`, `canManageEmail`, `canManageAutomations`, `canReadSync`) continues to govern which routes appear in the desktop bar, tablet `More` popover, and mobile `More` bottom drawer once `currentUser` resolves.
- All Convex queries/mutations remain unchanged; this is a pure client shell/theme/view/Apps Script polish wave.

---

### CLI-Verifiable Seams & Shared Interfaces
- `src/components/ui/PageSkeleton.tsx`: Unified layout-matched skeleton primitive (`PageSkeleton`) shared by `AppShell` (`DefaultSkeleton`), `src/app/loading.tsx`, `src/app/layout.tsx` Suspense fallback, and loading states in all views.
- `tests/ui-craft-guard.test.ts`: Static structural assertions ensuring:
  - `src/app/icon.svg` exists and preserves `#0033CC` and `#FF9900`.
  - `[data-theme="light"]` surface tiers (`--canvas`, `--canvas-soft`, `--surface`) are distinct and `--surface` stays `#ffffff`.
  - Status badges/tags (`rounded-full` non-toggle dots/switches) and top-level nav controls enforce `whitespace-nowrap` (forbidding multi-line wrapping).
- `tests/apps-script-contract.test.ts`: Asserts `.everyMinutes(<n>)` in `apps-script/Code.gs` strictly uses an allowed Google Apps Script interval (`1`, `5`, `10`, `15`, or `30`).

---

### UI Craft & States
- **Navigation Shell (`AppShell.tsx`):**
  - `loading` (`currentUser === undefined`): Persistent sticky header renders `BrandMark` + uniform animated skeleton nav pills (`aria-busy="true"`) + right utility skeletons (`ThemeToggle` + placeholder action), and mobile bottom bar renders 4 balanced skeleton slots. Prevents switching from 2 tabs (`Overview`, `Participants`) to 7 tabs mid-load.
  - `populated` (desktop `lg:` `>=1024px`): Left `BrandMark`, center compact single-line tabs (`whitespace-nowrap shrink-0`, `text-[13px]`), right compact role badge + `ThemeToggle` + `Sign out` (`whitespace-nowrap shrink-0`).
  - `populated` (tablet `md:` `768px–1023px`): Primary 4 links + **`More`** `@headlessui/react` `Popover` / dropdown so header links never crowd or wrap at 768px–1023px.
  - `populated` (mobile `< 768px`): Fixed bottom bar (`h` >= `56px` + `env(safe-area-inset-bottom)`) capped at up to 3 primary tabs (`Overview`, `Participants`, `Check-in` if permitted) + **`More`** button (`grid-flow-col auto-cols-fr`, highlighted active when current pathname lives inside the drawer). Tapping **`More`** opens a bottom-anchored `@headlessui/react` `Dialog` drawer sliding smoothly up (`ease-[cubic-bezier(0.23,1,0.32,1)]`, `<240ms`, never `scale-0`) displaying secondary routes (`Campaigns`, `Automations`, `Email`, `Sync Logs`), active staff name/email/role pill, and `Sign out`.
- **Stepped Light Mode Tokens (`globals.css` & `ui-tokens.md`):**
  - `--canvas: #eaedf3`, `--canvas-soft: #dfe4ec`, `--surface: #ffffff`, `--surface-hover: #f3f6fb`
  - `--hairline: rgba(15, 20, 30, 0.16)`, `--hairline-strong: rgba(15, 20, 30, 0.28)`
  - `--ink: #0f141e`, `--body: #283244`, `--muted: #4b5568`, `--ok: #096e49`, `--err: #b83222`, `--accent-warm-ink: #8a4c00` (all >= `4.68:1` WCAG AA contrast on all three surfaces).
- **Single-Line Controls:** Every `<button>`, link-button, filter chip, and status pill uses `whitespace-nowrap shrink-0`, while multi-item rows allow clean inter-item `flex-wrap` wrapping so items move cleanly onto new rows without splitting text inside any button or badge onto 2 lines.

---

### Observable Edge & Failure Cases
- Unauthenticated or disabled session (`currentUser === null` or `status === "disabled"`): Keep header clean (hide nav links/role chip) and render full-width error/session card without orphaned nav skeleton items.
- Role with fewer modules (`checkin_staff` has only `Overview`, `Participants`, `Check-in`): Mobile bottom bar renders those 3 tabs + `More` (containing staff role/email info and `Sign out` cleanly inside the drawer).
- Small mobile screens (`360px` wide): Buttons/badges never split text across 2 lines or force horizontal viewport overflow.

---

### Implementation Tasks
| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | Unified skeleton primitives (`PageSkeleton.tsx`, `loading.tsx`, `layout.tsx`), App Favicon (`icon.svg`), reworked `AppShell.tsx` (steady nav skeleton on reload, tidy desktop + tablet overflow, 4-slot mobile bottom bar + bottom-sheet `More` drawer) | — | Owns: `src/app/icon.svg`, `src/app/loading.tsx`, `src/app/layout.tsx`, `src/components/ui/PageSkeleton.tsx`, `src/components/AppShell.tsx`, `src/components/ThemeProvider.tsx`, `src/components/BrandMark.tsx` / Leave untouched: `convex/`, `src/features/`, `apps-script/` | `pnpm tsc --noEmit` & `pnpm lint` pass; `icon.svg` matches `#0033CC` / `#FF9900` |
| **T2** | Calibrate Light Mode stepped contrast (`globals.css`, `context/ui-tokens.md`, `context/ui-rules.md`) & unify view loading skeletons onto `PageSkeleton` across all routes | T1 | Owns: `src/app/globals.css`, `context/ui-tokens.md`, `context/ui-rules.md`, view loading blocks in `src/components/*.tsx` / Leave untouched: `convex/`, `apps-script/`, routes logic | `pnpm tsc --noEmit`, `pnpm lint`, light token contrast assertions in `tests/ui-craft-guard.test.ts` pass |
| **T3** | Audit & enforce single-line (`whitespace-nowrap`) buttons and tags across all UI views (`src/components/*.tsx`, `src/app/sign-in/page.tsx`) + lock structural rules into `tests/ui-craft-guard.test.ts` | T2 | Owns: button/badge classes in `src/components/*.tsx`, `src/app/sign-in/page.tsx`, `tests/ui-craft-guard.test.ts` / Leave untouched: Convex & API route handlers | `pnpm test -- tests/ui-craft-guard.test.ts` passes cleanly |
| **T4** | Fix Apps Script automatic trigger interval (`.everyMinutes(5)` in `apps-script/Code.gs`), update `apps-script/README.md`, and add structural interval guard in `tests/apps-script-contract.test.ts` | — | Owns: `apps-script/Code.gs`, `apps-script/README.md`, `tests/apps-script-contract.test.ts` / Leave untouched: `src/`, `convex/` | `pnpm test -- tests/apps-script-contract.test.ts` passes cleanly |
| **T5** | Full CLI verification (`tsc`, `lint`, `test:coverage`, `build`), `graphify update .`, and independent fresh-context `/review` | T1–T4 | Owns: `.graph/runs/ui-navigation-contrast-polish.md`, `context/lessons.md`, `context/progress-tracker.md` (post-review) | All checks pass with 0 errors and `/review` returns **`PASS`** |

---

### Verification Plan
- `pnpm tsc --noEmit`
- `pnpm lint`
- `pnpm test:coverage`
- `pnpm build`
- `graphify update .`
- Independent `/review`

---

### Open Decisions
None (proceed immediately once approved; for **T4**, `.everyMinutes(5)` is recommended as the safe default over `.everyMinutes(1)` unless you prefer 1-minute triggers).
