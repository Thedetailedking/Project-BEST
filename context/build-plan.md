# B.E.S.T Event Hub — Build Plan

This file records the **intended** delivery sequence across all project milestones. Actual verified progress belongs exclusively in `context/progress-tracker.md`.

> **Important Rule:** Future phase descriptions in this file are **not** line-by-line implementation specifications. Start each phase via `/graph` (which invokes `/architect` to produce an approved blueprint in `context/blueprints/`, coordinates task execution, and runs `/review`).

> **Day-0 Graphify Bootstrap:** Because this repository starts with zero application source files, **Phase 1** must run initial zero-credit Graphify AST indexing (`graphify update .`) right after scaffolding the first source files so `graphify-out/graph.json` exists for all subsequent work.

---

## Delivery Sequence Overview

| Phase | Milestone | Prerequisites | Intended Outcome | Initial Status |
|---|---|---|---|---|
| **1** (`phase-1`) | **Source / Integration** | — | Map Sheet fields, create Apps Script push, implement sync endpoint | Planned |
| **2** (`phase-2`) | **Foundation** | `phase-1` | Scaffold Next.js, Tailwind, Convex, and Convex Auth | Planned |
| **3** (`phase-3`) | **Registration Module** | `phase-2` | Dashboard with participant table, search, filters, and sync status | Planned |
| **4** (`phase-4`) | **Email Foundation** | `phase-3` | Integrate Resend, verify shared domain, handle webhook events | Planned |
| **5** (`phase-5`) | **Campaigns & Templates** | `phase-4` | Create, preview, test, and send manual email campaigns | Planned |
| **6** (`phase-6`) | **Automations** | `phase-5` | Configure timed email automations using Convex scheduled functions | Planned |
| **7** (`phase-7`) | **Check‑in & Walk‑ins** | `phase-6` | Staff check‑in UI, duplicate guard, walk‑in capture and Sheet write‑back | Planned |
| **8** (`phase-8`) | **Production & Ops** | `phase-7` | Finalize permissions, backup strategy, Vercel deployment, documentation | Planned |

---

## Standard Phase Delivery Checklist

Every phase and feature must satisfy this checklist before passing `/review`:
- [ ] **Domain & Data Truthfulness:** Metrics, statuses, and responses reflect real persisted state—never synthetic placeholders or hardcoded pass values.
- [ ] **Server-Side Authorization:** Every private query and mutation enforces identity and ownership/role scope on the server.
- [ ] **Complete UI States:** Loading, empty, populated, validation, and recoverable error states work cleanly without layout shift.
- [ ] **Responsive & Accessible:** Verified across mobile and desktop viewports with keyboard navigation and semantic labels.
- [ ] **Technical & Graphify Verification:** Required commands in `context/code-standards.md` pass cleanly and `graphify update .` reflects the new code.

---

## Detailed Milestone Scope

### Phase 1 — Source / Integration (`phase-1`)
- **Goal:** Map Sheet fields, create Apps Script push, implement sync endpoint
- **Intended Deliverables:**
  - Field mapping doc
  - Apps Script code
  - Convex sync function
  - Initial sync log
- **Phase Acceptance Criteria:**
  - [ ] All sample rows upserted
  - [ ] Idempotent repeat sync
  - [ ] Log entry created
- **Verification Gate:** pnpm test

### Phase 2 — Foundation (`phase-2`)
- **Depends On:** `phase-1`
- **Goal:** Scaffold Next.js, Tailwind, Convex, and Convex Auth
- **Intended Deliverables:**
  - Repo scaffold
  - Auth flow
  - Role schema
  - Basic CI script
- **Phase Acceptance Criteria:**
  - [ ] User sign‑in works
  - [ ] Roles returned in JWT
  - [ ] Lint and typecheck pass
- **Verification Gate:** pnpm test

### Phase 3 — Registration Module (`phase-3`)
- **Depends On:** `phase-2`
- **Goal:** Dashboard with participant table, search, filters, and sync status
- **Intended Deliverables:**
  - Dashboard page
  - Search API
  - Filter UI
  - Sync status component
- **Phase Acceptance Criteria:**
  - [ ] Pagination works
  - [ ] Filters reflect Sheet columns
  - [ ] Sync status shows last run
- **Verification Gate:** pnpm test

### Phase 4 — Email Foundation (`phase-4`)
- **Depends On:** `phase-3`
- **Goal:** Integrate Resend, verify shared domain, handle webhook events
- **Intended Deliverables:**
  - Resend send function
  - Webhook endpoint
  - Suppression storage
  - Domain verification doc
- **Phase Acceptance Criteria:**
  - [ ] Test email delivered via Resend
  - [ ] Webhook signature verified
  - [ ] Suppressed address blocked
- **Verification Gate:** pnpm test

### Phase 5 — Campaigns & Templates (`phase-5`)
- **Depends On:** `phase-4`
- **Goal:** Create, preview, test, and send manual email campaigns
- **Intended Deliverables:**
  - Campaign UI
  - Template editor
  - Batch send logic
  - Campaign outcome log
- **Phase Acceptance Criteria:**
  - [ ] Preview matches template
  - [ ] Recipient count matches filter
  - [ ] No duplicate sends
- **Verification Gate:** pnpm test

### Phase 6 — Automations (`phase-6`)
- **Depends On:** `phase-5`
- **Goal:** Configure timed email automations using Convex scheduled functions
- **Intended Deliverables:**
  - Automation config UI
  - Cron scheduler
  - Idempotency key logic
  - Execution logs
- **Phase Acceptance Criteria:**
  - [ ] Automation fires at correct time
  - [ ] Duplicate execution prevented
  - [ ] Failed jobs retried
- **Verification Gate:** pnpm test

### Phase 7 — Check‑in & Walk‑ins (`phase-7`)
- **Depends On:** `phase-6`
- **Goal:** Staff check‑in UI, duplicate guard, walk‑in capture and Sheet write‑back
- **Intended Deliverables:**
  - Check‑in page
  - Walk‑in form
  - Sheet write‑back endpoint
  - Attendance audit log
- **Phase Acceptance Criteria:**
  - [ ] Duplicate check‑in blocked
  - [ ] Walk‑in appears in Sheet
  - [ ] Staff ID recorded
- **Verification Gate:** pnpm test

### Phase 8 — Production & Ops (`phase-8`)
- **Depends On:** `phase-7`
- **Goal:** Finalize permissions, backup strategy, Vercel deployment, documentation
- **Intended Deliverables:**
  - Deployed Vercel site
  - Backup scripts
  - Ops README
  - Final acceptance report
- **Phase Acceptance Criteria:**
  - [ ] All role restrictions enforced
  - [ ] Backup restores data
  - [ ] Performance benchmarks met
- **Verification Gate:** pnpm build && pnpm test
