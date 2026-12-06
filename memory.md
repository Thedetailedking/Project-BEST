# Session Handoff — B.E.S.T Event Hub

- **Last Updated:** 2026-12-06
- **Active Branch:** `main`
- **Status:** Phase 7 (**Check-in & Walk-ins**) Complete, Verified & Synced to Convex (`moonlit-pika-99`)
- **Live URL:** `https://proect-best.vercel.app` (auto-deploys from `origin/main`)

## Completed Phases
- **Phase 1–6:** Foundation, Google Sheet Sync & Participant Directory, Auth & Permissions, Email Campaigns, WhatsApp & Webhook Automations (all complete & deployed).
- **Phase 7 — Check-in & Walk-ins:**
  - Pure check-in domain, duplicate match warning (`findPossibleWalkInMatches`), live stats (`computeAttendanceStats`), and HMAC write-back auth (`src/features/checkin/{schemas,matching,service,convexRef}.ts`).
  - Convex tables `attendance` and `walk_in_writebacks` (`convex/schema.ts`), server-authorized check-in/walk-in/correction functions (`convex/checkin.ts` via `convex/functions.ts`), and `"use node"` HMAC verification action (`convex/checkinActions.ts` invoked directly via `checkinActions`).
  - `POST /api/checkin` signed write-back endpoint (`src/app/api/checkin/route.ts`), `src/proxy.ts` bypass, and `apps-script/Code.gs` (`syncWalkInsWriteback_`, `syncWalkInsToSheet`).
  - Check-in Workspace (`/checkin`, `src/components/CheckInView.tsx`), Overview Live Attendance Pulse (`src/components/DashboardView.tsx`), and `"Check-in"` nav link (`src/components/AppShell.tsx`).

## Operational Reminder
- Paste updated `apps-script/Code.gs` into the Google Sheet Apps Script editor so walk-in write-back (`syncWalkInsWriteback_` / `syncWalkInsToSheet`) targets `POST /api/checkin`.

## Next Session
- Start **Phase 8** with `$graph start phase 8`.
