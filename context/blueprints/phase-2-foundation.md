# Phase 2 — Foundation Implementation Blueprint

## Goal & Observable Behavior
Scaffold the **Next.js 16 (App Router) + Tailwind CSS v4 + Convex + Convex Auth (`@convex-dev/auth` v2)** application foundation, role-based access control (`super_admin`, `admin`, `checkin_staff`), JWT role claims, email/password sign-in flow, and CI pipeline—while preserving the verified Phase 1 Google Sheets sync pipeline untouched in behavior.

- **Inputs:**
  - User email & password credentials submitted on `/sign-in` (or via `@convex-dev/auth` endpoints).
  - Authenticated requests to Next.js App Router pages (`src/app/**`), `src/proxy.ts`, and Convex queries/mutations.
- **Actions:**
  1. Verify credentials with `@convex-dev/auth` (Email & Password component) and embed `role` and `status` claims into the session JWT / auth identity.
  2. Enforce server-side authentication, active-account status (`status === "active"`), and role permissions inside Convex queries/mutations and `src/features/auth/rbac.ts`.
  3. Redirect unauthenticated requests on protected routes via `src/proxy.ts` (Next.js 16 proxy convention) while keeping `/api/sync` accessible to HMAC-signed Apps Script callers.
  4. Render the themed root shell (`src/app/layout.tsx`), `/sign-in` screen, and authenticated role-aware workspace landing shell (`src/app/page.tsx`).
- **Outputs:**
  - Passing `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`, and `pnpm build` (Next.js production build).
  - Convex `users` and `audit_logs` tables + auth configuration (`convex/convex.config.ts`, `convex/auth.config.ts`, `convex/auth.ts`).
  - CI workflow (`.github/workflows/ci.yml`).
- **Scope Boundaries:**
  - **In Scope (Phase 2):** Next.js 16 scaffold, Tailwind CSS v4 + UI token CSS variables (`context/ui-tokens.md`), `@convex-dev/auth` v2 setup with Email & Password, `users` + `audit_logs` schema, JWT role claims + server RBAC helpers, `/sign-in` UI + authenticated home shell, CI script, and updating `context/architecture.md` / `context/library-docs.md` / `context/ui-tokens.md`.
  - **Out of Scope (Deferred to Phase 3+):** Full participant data table/search/filters (Phase 3), Resend email integration (Phase 4), campaigns (Phase 5), automations (Phase 6), check-in & walk-in UI (Phase 7).

---

## Existing Context & Applicable Lessons
- **Owning Context Files:**
  - `context/project-overview.md` — Three roles (`Super Admin`, `Admin`, `Check-in Staff`); backend RBAC enforcement rule.
  - `context/source-spec.md` — §1.5 (Convex Auth Email & Password locked), §3 (individual accounts, disabled-account revocation, audit logging), §13.2.
  - `context/architecture.md` — System boundaries, JWT + server-side RBAC invariants, contention hotspots (`convex/functions.ts`, `src/app/api/sync/route.ts`).
  - `context/code-standards.md` — Strict TypeScript, Zod validation, `snake_case` DB fields, CLI-verifiable seams, Vitest behavioral tests (`>= 80%` coverage), exact commands (`pnpm tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`).
  - `context/library-docs.md` — Verified live npm package versions: `next@16.5.0`, `react@19.3.1`, `react-dom@19.3.1`, `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5`, `@convex-dev/auth@2.1.0`, `eslint-config-next@16.5.0`, `@headlessui/react@2.2.10`, `lucide-react@1.88.0`.
  - `context/ui-tokens.md` & `context/ui-rules.md` — Visual primitives, zero native controls, 4px rhythm, dual-theme contrast, `>= 44px` touch targets, `>= 16px` mobile inputs.
- **Verified Phase 1 Code State (`graphify query`):**
  - `convex/schema.ts`, `convex/sync.ts`, `convex/functions.ts`, `src/features/sync/*`, `src/app/api/sync/route.ts` are implemented and verified (`17/17` tests passing, `graphify-out/graph.json` at `579` nodes).
- **Ecosystem Freshness Findings (Verified Against npm & Official Docs):**
  1. **Next.js 16 (`16.5.0`):** Uses `src/proxy.ts` exporting `proxy()` (replaces deprecated `middleware.ts`).
  2. **`@convex-dev/auth` (`2.1.0`):** Uses the v2 Convex Component architecture (`convex/convex.config.ts`, `@convex-dev/auth/server`, `@convex-dev/auth/ssr/nextjs`, `@convex-dev/auth/react`). Exact installed `.d.ts` signatures must be verified right after `pnpm add` in `T1` before authoring `T3`/`T5`.
  3. **Tailwind CSS v4 (`4.3.5`):** Uses `@tailwindcss/postcss` in `postcss.config.mjs` and `@import "tailwindcss";` + `@theme` in `src/app/globals.css` (no `tailwind.config.js`).
- **Applicable `context/lessons.md` Guards:**
  - Convex `ctx.db.patch` preserves omitted optional keys—use `ctx.db.replace` (or explicit full-document builders) for full-record replacements.

---

## Data, State & Server Authorization

### Convex Schema Additions (`convex/schema.ts`)
Keep existing `participants` and `sync_logs` intact; add (`snake_case` DB fields per `context/code-standards.md`):

1. **`users`**
   - `auth_subject`: `v.string()` (subject/user ID from `@convex-dev/auth` component)
   - `email`: `v.string()` (lowercased)
   - `name`: `v.string()`
   - `role`: `v.union(v.literal("super_admin"), v.literal("admin"), v.literal("checkin_staff"))`
   - `status`: `v.union(v.literal("active"), v.literal("disabled"))`
   - `invited_by`: `v.optional(v.id("users"))`
   - `created_at`: `v.number()`
   - `updated_at`: `v.number()`
   - **Indexes:** `by_auth_subject` (`["auth_subject"]`), `by_email` (`["email"]`)

2. **`audit_logs`**
   - `actor_user_id`: `v.optional(v.id("users"))`
   - `actor_role`: `v.optional(v.string())`
   - `action`: `v.string()` (e.g., `"auth.bootstrap_super_admin"`, `"user.role_updated"`, `"user.status_updated"`)
   - `target_type`: `v.string()` (e.g., `"user"`)
   - `target_id`: `v.string()`
   - `metadata`: `v.optional(v.record(v.string(), v.string()))`
   - `created_at`: `v.number()`
   - **Indexes:** `by_created_at` (`["created_at"]`)

### Role Permissions, JWT Claims & Anti-Privilege-Escalation Invariants
- **Permissions Matrix (`src/features/auth/rbac.ts`):**
  - `super_admin`: `users:manage`, `settings:manage`, `automations:manage`, `campaigns:manage`, `participants:read`, `participants:write`, `participants:export`, `attendance:checkin`, `attendance:correct`, `audit:read`, `sync:read`
  - `admin`: `automations:manage`, `campaigns:manage`, `participants:read`, `participants:write`, `participants:export`, `attendance:checkin`, `attendance:correct`, `sync:read`
  - `checkin_staff`: `participants:read_minimal`, `attendance:checkin`, `walkin:create`
- **JWT Role Claims:** Configure `@convex-dev/auth` custom JWT claims (verified against installed `2.1.0` `.d.ts` in `T1`) so signed JWTs include `role` and `status` claims, **and** resolve live user `role`/`status` from `users` in Convex server guards so disabling a user revokes access immediately even before a token expires.
- **No Self-Promotion / Invite-Only Guard:** Public sign-up must not allow arbitrary callers to claim `super_admin` or `admin`. Initial `super_admin` is provisioned only when zero `users` exist and the email matches `INITIAL_SUPER_ADMIN_EMAIL` (or via an internal CLI/seed mutation `bootstrapSuperAdmin`), logging an `audit_logs` entry.
- **Public Route Exception:** `src/proxy.ts` must leave `/api/sync` unblocked by browser session cookies because Apps Script authenticates via `x-sync-signature` HMAC (`src/app/api/sync/route.ts`).

---

## CLI-Verifiable Seams & Shared Interfaces

1. **`src/features/auth/rbac.ts`** (Pure TypeScript, zero framework imports)
   - `RoleSchema`, `UserStatusSchema`, `Permission` union, `ROLE_PERMISSIONS` map.
   - `hasPermission(role, permission)`, `assertAuthorizedUser(user, requiredPermission)` (throws typed `AuthorizationError` with HTTP/domain code for unauthenticated, disabled, or insufficient-role callers).
   - `extractJwtRoleClaims(identity)` helper validating role claims on decoded JWT identities.
2. **`convex/users.ts`** (and re-exports in `convex/functions.ts`)
   - `getCurrentUser` query (returns active user profile + role, or `null`).
   - `bootstrapSuperAdmin` / `upsertUserRole` / `setUserStatus` mutations guarded strictly by `assertAuthorizedUser(..., "users:manage")` (except initial 0-user bootstrap) and writing `audit_logs`.
3. **`convex/convex.config.ts`, `convex/auth.config.ts`, `convex/auth.ts`**
   - `@convex-dev/auth` v2 component registration, Email & Password setup, `signOut` / `refreshSession` / `isAuthenticated` exports, and JWT role claim callback.
4. **`src/proxy.ts`**
   - Next.js 16 proxy protecting `/` and `/dashboard(.*)`, redirecting unauthenticated browsers to `/sign-in` and signed-in browsers away from `/sign-in`, while passing `/api/sync` through untouched.

---

## UI Craft & States
- **Visual Direction (`context/ui-tokens.md`, `context/ui-rules.md` — Confirmed via `/design-system`):**
  - Dual-theme stepped neutral control plane (`--canvas` → `--canvas-soft` → `--surface`) inspired by `walma.ai` with **PROJECT B.E.S.T** Royal Blue (`#0033CC` light / `#295BFF` dark) and Golden-Orange (`#FF9900`) accents, `Familjen Grotesk` display/headings + `Inter` UI sans + `JetBrains Mono` tabular telemetry (`next/font/google`), `4px` spacing grid, `1px` hairlines, and the signature `2px` circuit-node status hairline.
  - **Zero Native Browser Controls:** Styled Email/Password inputs (`>= 16px` font on mobile, `>= 44px` tap targets), custom inline alert banner for validation/auth errors, press feedback (`active:scale-[0.97]` with `150ms` `cubic-bezier(0.23, 1, 0.32, 1)`), no `transition-all`, no `scale(0)`, no greeting fluff/emojis, and a custom theme switch (`dark` / `light`).
- **Required Screen States:**
  - `/sign-in`: `idle`, `submitting` (button pending state), `validation/error` (actionable message without leaking account existence), `authenticated redirect`.
  - `/` (Protected Workspace Shell): `loading` (persistent `64px` top shell + layout-matched KPI/card skeleton), `populated` (shows active user name, mono role badge, live telemetry strip, and Phase 3 placeholder card), `permission-limited / disabled` (clear revoked-access state with sign-out CTA).

---

## Observable Edge & Failure Cases
- **Disabled User Mid-Session:** Even with a valid JWT, `assertAuthorizedUser` sees `status === "disabled"` in `users` and rejects private queries/mutations.
- **Role Escalation Attempt:** `checkin_staff` or `admin` calling `upsertUserRole` or `setUserStatus` is rejected server-side (`AuthorizationError`), never merely hidden in UI.
- **Last Super Admin Protection:** Prevent disabling or demoting the final active `super_admin` so the workspace cannot lock itself out.
- **Apps Script Sync Preservation:** Requests to `POST /api/sync` without browser auth cookies still reach `src/app/api/sync/route.ts` and authenticate via HMAC.
- **Empty/Invalid Credentials:** Client and server validate email/password cleanly; failed sign-in displays safe non-enumerating error copy.
- **CI Build Without Live Cloud URL:** `next build` handles absent/placeholder `NEXT_PUBLIC_CONVEX_URL` cleanly during static build checks.

---

## Implementation Tasks

| ID | Task & Output | Depends On | Owned Scope / Forbidden Scope | CLI Acceptance Checks |
|---|---|---|---|---|
| **T1** | **Install Next.js 16, Tailwind v4, `@convex-dev/auth` v2 & Verify Live Types** (`package.json`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `eslint.config.mjs`, `.env.example`, `context/library-docs.md`, `context/architecture.md`) | — | Owns: root build/lint/TS configs & context doc updates. Leave untouched: `src/features/sync/`, `convex/sync.ts`, `apps-script/`. | `pnpm tsc --noEmit` & `pnpm lint` pass; installed `@convex-dev/auth` v2 `.d.ts` exports confirmed |
| **T2** | **Pure RBAC Domain & JWT Claim Helper** (`src/features/auth/rbac.ts`, `tests/auth-rbac.test.ts`) | T1 | Owns: `src/features/auth/rbac.ts`, `tests/auth-rbac.test.ts`. Leave untouched: `convex/`, `src/app/`. | `pnpm test` runs `auth-rbac.test.ts`: verifies all 3 role matrices, disabled-user denial, and JWT claim extraction |
| **T3** | **Convex Auth Component Config, `users` + `audit_logs` Schema & User/Role Functions** (`convex/convex.config.ts`, `convex/auth.config.ts`, `convex/auth.ts`, `convex/schema.ts`, `convex/users.ts`, `convex/functions.ts`, `tests/convex-auth-rbac.test.ts`) | T1, T2 | Owns: `convex/*`, `tests/convex-auth-rbac.test.ts`. Leave untouched: `convex/sync.ts` behavior, `src/app/`. | `pnpm test` runs `convex-auth-rbac.test.ts` via `convex-test`: verifies initial `super_admin` bootstrap, JWT role claim projection, role/status enforcement, last-super-admin guard, and `audit_logs` entries |
| **T4** | **UI Theme Tokens, Root Layout & Provider Setup** (`src/app/globals.css`, `src/app/layout.tsx`, `src/components/ConvexClientProvider.tsx`, `context/ui-tokens.md`) | T1 | Owns: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ConvexClientProvider.tsx`, `context/ui-tokens.md`. Leave untouched: `src/app/api/sync/route.ts`. | `pnpm tsc --noEmit` & `pnpm lint` pass |
| **T5** | **Next.js 16 Proxy, `/sign-in` Page & Protected Workspace Shell** (`src/proxy.ts`, `src/app/sign-in/page.tsx`, `src/app/page.tsx`, `tests/proxy-auth.test.ts`) | T2, T3, T4 | Owns: `src/proxy.ts`, `src/app/sign-in/page.tsx`, `src/app/page.tsx`, `tests/proxy-auth.test.ts`. Leave untouched: `src/app/api/sync/route.ts`. | `pnpm test` verifies proxy route matching (`/api/sync` unblocked, `/` protected, `/sign-in` redirect logic) & `pnpm build` succeeds |
| **T6** | **CI Workflow & Full Phase 2 Gate** (`.github/workflows/ci.yml`, `graphify-out/graph.json`) | T1–T5 | Owns: `.github/workflows/ci.yml` & running `graphify update .` + full CLI suite. Leave untouched: source files unless repairing a gate failure. | `pnpm tsc --noEmit`, `pnpm lint`, `pnpm test:coverage`, `pnpm build`, and `graphify update .` all pass |

---

## Verification Plan
Run all Phase 2 CLI verification commands after T6:
1. `pnpm tsc --noEmit` — strict TypeScript check passes across `src/`, `convex/`, and `tests/`.
2. `pnpm lint` — ESLint (`eslint-config-next` + `typescript-eslint`) passes cleanly.
3. `pnpm test:coverage` — all Phase 1 (`17`) + Phase 2 RBAC, Convex user/role, and proxy tests pass with `>= 80%` coverage.
4. `pnpm build` — Next.js 16 production build compiles cleanly.
5. `graphify update .` and `graphify query "assertAuthorizedUser"` — Graphify AST reflects all new Phase 2 modules.

---

## Open Decisions (Pause for Confirmation Before Execution)
1. **One-Time Visual Identity Check (`context/ui-tokens.md`):**
   - **Resolved via `/design-system` (`Confirmed`):** **PROJECT B.E.S.T** Royal Blue (`#0033CC` / dark `#295BFF`) + Golden-Orange (`#FF9900`), `walma.ai`-inspired stepped neutral control plane (`--canvas` → `--canvas-soft` → `--surface`), and `Familjen Grotesk` + `Inter` + `JetBrains Mono`.
2. **Sign-Up & Bootstrap Policy (Recommended Default):**
   - Disable open public sign-up for normal operations so only `super_admin` can invite/enable staff (`admin`, `checkin_staff`, `super_admin`), with first `super_admin` bootstrapped via `INITIAL_SUPER_ADMIN_EMAIL` (or a CLI-only bootstrap when `users` is empty).
