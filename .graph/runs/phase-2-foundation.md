# Graph Run — Phase 2: Foundation

- **Blueprint:** `context/blueprints/phase-2-foundation.md`
- **Status:** `verified`
- **Confirmed Policy Decisions:**
  - Visual Identity: Confirmed via `/design-system` (`context/ui-tokens.md`, `context/ui-rules.md`) — PROJECT B.E.S.T Royal Blue (`#0033CC` light / `#295BFF` dark) + Golden-Orange (`#FF9900`), `walma.ai`-inspired stepped neutral control plane, `Familjen Grotesk` + `Inter` + `JetBrains Mono`.
  - Auth Policy: Invite-only / admin-managed staff accounts (`super_admin` creates/enables `admin`, `checkin_staff`, `super_admin`); first `super_admin` bootstrapped via `INITIAL_SUPER_ADMIN_EMAIL` (or CLI seed when `users` is empty).

## Task State Table

| ID | Task | State | Attempt | Notes |
|---|---|---|---|---|
| T1 | Install Next.js 16, Tailwind v4, `@convex-dev/auth` v2 & Verify Live Types | `verified` | 1 | `next@16.5.0`, `react@19.3.1`, `@convex-dev/auth@2.1.0`, `tailwindcss@4.3.5`, `@headlessui/react@2.2.10`, `lucide-react@1.88.0`; CLI checks passed |
| T2 | Pure RBAC Domain & JWT Claim Helper | `verified` | 1 | `src/features/auth/rbac.ts`, `src/features/auth/convexUrl.ts`, `tests/auth-rbac.test.ts` (5/5 tests) passed |
| T3 | Convex Auth Component Config, `users` + `audit_logs` Schema & User/Role Functions | `verified` | 2 | `convex/convex.config.ts`, `convex/auth.config.ts`, `convex/schema.ts`, `convex/users.ts`, `convex/auth.ts`, `convex/functions.ts`, `tests/convex-auth-rbac.test.ts` (2/2 tests incl. `seedSuperAdmin` & `admin` denial) passed |
| T4 | UI Theme Tokens, Root Layout & Provider Setup | `verified` | 2 | `src/app/globals.css` (`source("../")`), `src/app/layout.tsx`, `src/components/ThemeProvider.tsx`, `src/components/BrandMark.tsx` verified |
| T5 | Next.js 16 Proxy, `/sign-in` Page & Protected Workspace Shell | `verified` | 2 | `src/features/auth/authServer.ts`, `/auth/*`, `src/proxy.ts`, `/sign-in`, `/`, `src/components/WorkspaceShell.tsx`, `tests/proxy-auth.test.ts` (3/3) passed; `pnpm build` succeeded |
| T6 | CI Workflow, Graphify Update & Independent `/review` Gate | `verified` | 2 | `.github/workflows/ci.yml`, `tests/ui-craft-guard.test.ts`, `context/lessons.md`, `pnpm test:coverage` (28/28, 87.28% stmts), `graphify update .`, and independent `/review` PASS |
