# B.E.S.T Event Hub — Architecture

This document defines structural boundaries, data ownership, workspace/authorization rules, shared-resource contention zones, and critical invariants. Exact package notes live in `context/library-docs.md`; feature-specific designs belong in `context/blueprints/`.

---

## 1. Selected Stack

| Layer | Choice |
|---|---|
| Language | TypeScript |
| Framework | Next.js |
| UI & Styling | Tailwind CSS |
| Database | Convex |
| Authentication | Convex Auth (email & password) |
| Hosting / Deployment | Vercel |
| Additional Services | Google Apps Script, Resend |

## 2. Architectural Style & Directory Ownership

**Style:** Modular serverless with thin API layer

Next.js UI calls Convex serverless functions; Convex stores data and runs scheduled jobs; Apps Script pushes Sheet changes; Resend handles email.

**Preferred Module Layout:**
- `src/app/` (Next.js 16 App Router pages & thin route handlers: `(workspace)/` authenticated persistent shell wrapping `/`, `/participants`, `/checkin`, `/campaigns`, `/automations`, `/email`, `/sync`, `/staff`, plus public `/sign-in`, `/auth/*`, `/api/sync`, `/api/email`, `/api/checkin`)
- `src/proxy.ts` (Next.js 16 proxy route guard — replaces deprecated `middleware.ts`, passes `/api/sync`, `/api/email`, `/api/checkin` through for signed webhook/Apps Script callers)
- `src/features/` (pure domain logic, RBAC, sync, participants, email, campaigns, automations, check-in & `ops/` backup/restore domain modules)
- `src/components/` (custom design-system UI components on `@headlessui/react` + `lucide-react`, including scrollable desktop sidebar `AppShell.tsx`, `StaffManagementView.tsx`, and route-accurate `PageSkeleton.tsx`)
- `convex/` (schema, `convex.config.ts` mounting `@convex-dev/auth` `auth` + `authPassword` components, `auth.config.ts`, `auth.ts`, `users.ts`, `sync.ts`, `participants.ts`, `email*.ts`, `campaigns*.ts`, `automations*.ts`, `checkin*.ts`, `ops.ts`, `crons.ts`, `functions.ts`)
- `convex/migrations/` (data migrations)
- `public/` (static assets)

> **Starting Convention (Verify Before Scaffolding):** Treat suggested folder paths, entrypoints, and config filenames as starting guidance rather than rigid literals. Before scaffolding Phase 1 or wiring a new integration, verify the current official conventions of **Next.js** (router/layout structure, config files, and SDK setup). If the official ecosystem has moved to a newer standard, adopt the current official convention and update `context/architecture.md` in the same task.

Business rules, state transitions, and authorization checks belong in domain/feature services—never primarily inside UI components or raw transport handlers.

## 3. Workspace, Identity & Authorization Model

`@convex-dev/auth` v2 mints session-scoped JWTs (`sub` = session ID, `aud` = `"convex-auth"`); Convex resolves the user via `getAuthUserId` and enforces live `role` (`super_admin`, `admin`, `checkin_staff`) and `status === "active"` from the `users` table on every server read and write (`src/features/auth/rbac.ts`). Disabling a user revokes all sessions immediately and fails live RBAC checks before token expiry.

- Never treat hidden buttons, client-side route guards, or client role flags as security enforcement.
- Where multi-user, organization, or role-scoped data exists, scope every read and write explicitly on the server (`authenticated user_id` alone does not grant cross-tenant or cross-role access).

## 4. System Boundaries
### Frontend
- **Responsibility:** Render UI, collect input
- **Owns Data:** view only
- **Forbidden Dependencies:** direct DB access

### Convex Backend
- **Responsibility:** Business logic, data storage, scheduling
- **Owns Data:** participants, campaigns, logs
- **Forbidden Dependencies:** client secrets

### Google Apps Script
- **Responsibility:** Detect Sheet changes, call backend
- **Owns Data:** raw Sheet rows
- **Forbidden Dependencies:** frontend

## 5. Core Data Model & Ownership
### users
- **Purpose:** Auth subjects with role and profile
- **Key Fields:** `authId`
- **Ownership & Access Rule:** Managed by Convex Auth

### participants
- **Purpose:** Event registrants synced from Sheet
- **Key Fields:** `sheetId`, `email`
- **Ownership & Access Rule:** Owned by workspace, immutable except walk‑ins

### campaigns
- **Purpose:** Manual email blasts
- **Key Fields:** `campaignId`
- **Ownership & Access Rule:** Created by Admin/Super Admin

### emailTemplates
- **Purpose:** Reusable email bodies
- **Key Fields:** `templateId`
- **Ownership & Access Rule:** Managed by Admins

### automations
- **Purpose:** Scheduled email triggers
- **Key Fields:** `automationId`
- **Ownership & Access Rule:** Configured by Admins

### automationExecutions
- **Purpose:** Run records for automations
- **Key Fields:** `executionId`
- **Ownership & Access Rule:** System generated

### attendance
- **Purpose:** Check‑in records per participant
- **Key Fields:** `attendanceId`
- **Ownership & Access Rule:** Created by Check‑in Staff

### syncLogs
- **Purpose:** Results of each Sheet sync
- **Key Fields:** `logId`
- **Ownership & Access Rule:** System generated

### auditLogs
- **Purpose:** Sensitive action trail
- **Key Fields:** `auditId`
- **Ownership & Access Rule:** System generated

## 6. Security & Data Integrity Invariants
- All API routes validate JWT and role before action
- Resend webhook signature verified
- Idempotency keys stored and checked
- Secrets never exposed to client bundle

## 7. External Provider Boundaries
- **Google Sheets** → Source of registration data _(Isolated behind adapter: `src/app/api/sync/route.ts`)_
- **Resend** → Transactional email delivery _(Isolated behind adapter: `src/app/api/email/route.ts`)_
- **Vercel** → Frontend hosting _(Isolated behind adapter: `vercel.json`)_

## 8. Shared-Resource & Parallel Contention Hotspots
When `/graph` schedules parallel tasks, two workers must **never** concurrently modify these shared resources without settling interfaces first or sequencing execution:
- src/app/api/sync/route.ts
- src/app/api/email/route.ts
- src/app/api/checkin/route.ts
- convex/functions.ts
