# PROJECT B.E.S.T Event Hub

Internal event operations hub uniting **Google Sheets** registration sync, **Resend** transactional campaigns and timed automations, **Convex** real-time backend + RBAC, and live-floor **Check-in & Walk-in** operations.

---

## Core Architecture

- **Frontend:** Next.js `16.5` (App Router + Turbopack), React `19`, Tailwind CSS `v4`, `@headlessui/react`, `lucide-react`
- **Backend & Scheduling:** Convex (`convex/schema.ts`, `convex/functions.ts`, `convex/crons.ts`) + `@convex-dev/auth`
- **External Integrations:**
  - Google Apps Script bidirectional sync & walk-in write-back ([apps-script/Code.gs](./apps-script/Code.gs), `/api/sync`, `/api/checkin`)
  - Resend email delivery & Svix webhooks (`/api/email`, [docs/email-domain-setup.md](./docs/email-domain-setup.md))

### Workspace Modules
- `/` — Event Overview & Live Attendance Pulse
- `/participants` — Searchable & Filterable Directory with formula-safe CSV/JSON exports
- `/checkin` — Live-floor attendance desk, duplicate-match guard & walk-in Sheet write-back
- `/campaigns` — Reusable templates, audience preview, batched bulk sends & per-recipient retries
- `/automations` — Event-anchored and registration-triggered scheduled flows
- `/email` — Suppression management, test delivery & outbound/webhook logs
- `/sync` — Google Sheet sync history & row-level error inspector
- `/staff` — Super Admin workspace for staff invitations, role/disablement controls, Security Audit Trail & JSON backup/restore

---

## Local Development & Verification

```bash
pnpm install
npx convex dev --once
pnpm dev
```

Run the full verification suite:

```bash
pnpm tsc --noEmit
pnpm lint
pnpm test:coverage
pnpm build
```

---

## Operational Documentation

- [Operations & Production Runbook](./docs/ops-runbook.md)
- [Google Apps Script Setup](./apps-script/README.md)
- [Google Sheet Field Mapping](./docs/sheet-field-mapping.md)
- [Resend Domain & Shared Sender Setup](./docs/email-domain-setup.md)
