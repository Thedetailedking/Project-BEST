# B.E.S.T Event Hub — Production & Operations Runbook

Operational handbook for running **PROJECT B.E.S.T Event Hub** on Vercel + Convex + Resend + Google Sheets.

---

## 1. Required Environment Variables Matrix

| Variable | Next.js / Vercel | Convex Env (`npx convex env set`) | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | Required | — | Target Convex deployment URL |
| `CONVEX_URL` | Optional (falls back to `NEXT_PUBLIC_CONVEX_URL`) | — | Used by server route handlers |
| `SYNC_SHARED_SECRET` | **Required** | **Required** | Must match identically across Vercel, Convex (`handleSignedWritebackAction`), and Apps Script `Script Properties` |
| `EXPECTED_SHEET_NAME` | Optional | — | Restricts `/api/sync` to an exact tab name |
| `INITIAL_SUPER_ADMIN_EMAIL` | — | **Required** | Allows bootstrapping the first `super_admin` while `users` table is empty |
| `SITE_URL` | — | **Required** | Base HTTPS origin (`https://proect-best.vercel.app`) for password reset links |
| `RESEND_API_KEY` | — | **Required** | Resend API key for campaigns, automations, and password recovery |
| `RESEND_WEBHOOK_SECRET` | — | **Required** | Svix signing secret from Resend webhook pointing to `/api/email` |
| `RESEND_FROM_ADDRESS` | — | Recommended | Authenticated sender in production (see [email-domain-setup.md](./email-domain-setup.md)) |

---

## 2. Deployment & Schema Migration Checklist

1. **Sync Convex functions & schema first:**
   ```bash
   npx convex dev --once   # or npx convex deploy for dedicated production deployment
   ```
2. **Verify Convex cron & environment variables:**
   - Confirm `process-due-automations` (`1 minute` interval in `convex/crons.ts`) is active in Convex Dashboard.
   - Confirm `npx convex env list` includes `INITIAL_SUPER_ADMIN_EMAIL`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SITE_URL`, and `SYNC_SHARED_SECRET`.
3. **Verify Vercel deployment (`origin/main`):**
   - Run `pnpm tsc --noEmit && pnpm lint && pnpm test && pnpm build` locally before pushing.
   - After push, verify unauthenticated probes return clean JSON (not HTML `307` redirects):
     - `POST /api/sync` → `401` JSON
     - `POST /api/checkin` → `401` JSON
     - `POST /api/email` → `401` JSON

---

## 3. Google Sheets Sync & Walk-in Write-back

- Client code lives in [apps-script/Code.gs](../apps-script/Code.gs).
- Use **B.E.S.T Sync → Full Resync Now** after initial setup, then click **Install 5-Minute Auto Trigger** once.
- **Why 5 minutes:** Google Apps Script caps consumer `@gmail.com` accounts at `90 minutes/day` cumulative trigger runtime. A 5-minute trigger (`288` runs/day) stays around ~12% of consumer Google runtime quota and `<1%` of Vercel Hobby / Convex Free monthly invocations (`1,000,000`).
- Walk-ins added on `/checkin` enter `walk_in_writebacks` and automatically append to the Google Sheet on the next 5-minute sweep (or immediately via **B.E.S.T Sync → Sync Walk-ins to Sheet**).

---

## 4. Backup & Disaster Recovery

1. **Dashboard Export / Idempotent Restore (`/staff`, Super Admin only):**
   - Click **Export backup** (or **Download JSON** in the Disaster Recovery panel) to save `best-hub-backup-YYYY-MM-DD.json`.
   - Backups export participants, suppressions, email templates, event settings, automations, attendance records, and sanitized audit/staff metadata—**excluding** password hashes and `password_reset_tokens`.
   - To recover missing records after accidental deletion, click **Restore JSON**, upload the snapshot, inspect record counts in the confirmation modal, and confirm **Run restore**. Existing keys (`sheet_id`, `normalized_email`, template name, `attendance_key`) are preserved idempotently.
2. **Database-Level Snapshot (Optional CLI):**
   ```bash
   npx convex export --path ./backup-convex.zip
   ```

---

## 5. Role-Based Access Control Matrix

| Capability | `super_admin` | `admin` | `checkin_staff` |
|---|---|---|---|
| Overview & Directory search | Full | Full | Minimal redacted (`email` + `phone` redacted `raw_fields` excluded) |
| Check-in & Walk-in creation | Yes | Yes | Yes |
| Reverse attendance correction | Yes | Yes | **Denied** (`attendance:correct`) |
| Campaigns, Templates & Email Logs | Yes | Yes | **Denied** |
| Automations & Schedule Settings | Yes (incl. event schedule) | Rules only (`automations:manage`) | **Denied** |
| Sheet Sync Logs | Yes | Yes | **Denied** |
| Staff Invite/Disable, Backups & Audit Trail (`/staff`) | Yes | **Denied** | **Denied** |

---

## 6. Event-Day Venue Checklist

- Before doors open, run **Full Resync Now** in Google Sheets, verify live counts on `/`, and confirm a `checkin_staff` login on `/checkin` on mobile/tablet (`360px+`).
- During spotty venue Wi-Fi, keep **Manual Check-in** (`Mark as Attended`) focused on one tap per attendee; Convex blocks concurrent duplicate check-ins atomically via `attendance_key`.
- Keep `/staff` **Audit Trail** filtered to `Attendance & Walk-ins` or `Sheet Sync` if reviewing reversals or failed write-backs during the event.
