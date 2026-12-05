# B.E.S.T Event Hub — Project Overview

> **Event registration, email automation, and attendance management hub**

This document owns durable product meaning, roles, business rules, observable workflows, edge cases, and scope boundaries. It scales dynamically to preserve every requirement in your specification. Full verbatim product wording, granular field lists, pricing, and locked discovery Q&A live in `context/source-spec.md` (consult selectively during `/architect` blueprinting or milestone `/review` rather than every routine turn). Feature-level implementation tasks belong in approved blueprints under `context/blueprints/`.

---

## 1. Product Purpose
Lightweight internal app syncing Google Sheets to Convex, managing participants, campaigns, automations, and check‑ins.

## 2. Problem Statement
Teams need reliable, auditable event operations while preserving the existing Sheets workflow.

## 3. Target Users & Roles
### Super Admin
Full control over workspace, users, settings, and all data.

**Primary Goals:**
- Manage team
- Configure automations
- View audit logs

### Admin
Day‑to‑day management of participants, campaigns, and attendance.

**Primary Goals:**
- Run campaigns
- Edit participants
- Export reports

### Check‑in Staff
Mark attendance and add walk‑ins at the event.

**Primary Goals:**
- Search participants
- Record check‑in
- Add walk‑ins

## 4. Core Product Workflows & Observable Acceptance Contracts
### 1. Sheet Sync
- **Trigger:** Apps Script scheduled push
- **Steps:**
  1. Validate payload
  2. Map fields
  3. Upsert participant
  4. Log outcome
- **Expected Outcome:** Convex reflects latest Sheet rows
- **Observable Edge & Failure Cases:**
  - Missing IDs
  - Invalid email
  - Duplicate rows
- **Testable Acceptance Checks:**
  - [ ] All rows upserted
  - [ ] Idempotent on repeat
  - [ ] Sync log created

### 2. Email Campaign
- **Trigger:** Admin clicks Send
- **Steps:**
  1. Validate template
  2. Resolve audience
  3. Confirm bulk send
  4. Batch send via Resend
  5. Record results
- **Expected Outcome:** Eligible participants receive email, outcomes stored
- **Observable Edge & Failure Cases:**
  - Invalid addresses
  - Duplicate recipients
  - Resend rate limit
- **Testable Acceptance Checks:**
  - [ ] Recipient count matches estimate
  - [ ] No duplicate sends
  - [ ] All outcomes logged

### 3. Automation Dispatch
- **Trigger:** Convex scheduled function
- **Steps:**
  1. Select due automations
  2. Build idempotency key
  3. Send email via Resend
  4. Record execution
  5. Retry on transient error
- **Expected Outcome:** Timed messages sent once per participant
- **Observable Edge & Failure Cases:**
  - Timezone change
  - Already sent
  - Webhook failure
- **Testable Acceptance Checks:**
  - [ ] Idempotency key prevents duplicate
  - [ ] Failed jobs retried
  - [ ] Execution log present

### 4. Check‑in
- **Trigger:** Staff searches and clicks Attend
- **Steps:**
  1. Authorize staff
  2. Find participant
  3. Verify not already checked in
  4. Create attendance record
  5. Return confirmation
- **Expected Outcome:** Attendance saved with staff metadata
- **Observable Edge & Failure Cases:**
  - Concurrent check‑in
  - Missing participant
  - Walk‑in flag
- **Testable Acceptance Checks:**
  - [ ] Duplicate check‑in blocked
  - [ ] Staff ID recorded
  - [ ] Walk‑in flagged when used

### 5. Walk‑in Registration
- **Trigger:** Staff adds new walk‑in
- **Steps:**
  1. Capture minimal data
  2. Check for possible matches
  3. Create Convex record
  4. Write back to Sheet
  5. Log audit entry
- **Expected Outcome:** Walk‑in appears in participant list and Sheet
- **Observable Edge & Failure Cases:**
  - Match found
  - Sheet write failure
  - Duplicate walk‑in
- **Testable Acceptance Checks:**
  - [ ] Match warning shown
  - [ ] Sheet write succeeds or retries
  - [ ] Audit log created

## 5. Domain & Business Rules
- Google Sheet is source of truth; Convex must not overwrite newer Sheet data.
- All backend actions enforce role‑based permissions.
- Resend emails use the default shared domain; no custom DNS required.
- Attendance records are immutable except by authorized correction.
- Idempotency keys prevent duplicate automation or campaign sends.

## 6. Explicit Assumptions & Open Questions (Confirm Before Locking In)
- Stable participant ID exists in Sheet for deduplication.
- Event date/timezone will be provided before automation config.
- Convex Auth will be configured with email/password provider.
- Walk‑in write‑back policy will stay enabled for MVP.
- Volume will stay within Convex function limits.

## 7. Scope Boundaries

### In Scope (v1)
- Google Sheets sync via Apps Script
- Participant dashboard with search and filters
- Role‑based access (Super Admin, Admin, Check‑in Staff)
- Resend‑powered email campaigns
- Automation configuration and scheduled execution
- Check‑in UI with duplicate protection
- Walk‑in capture and Sheet write‑back
- Audit logs for sensitive actions

### Explicit Non-Goals (Out of Scope for v1)
- QR‑code tickets
- Multi‑event workspaces
- AI‑generated email content
- Drag‑and‑drop email builder
- Custom domain verification for Resend

> Do not invent product features outside the approved scope above without an explicit user decision.
