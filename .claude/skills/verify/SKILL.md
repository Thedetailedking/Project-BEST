---
name: verify
description: Standalone end-to-end real-app verification for B.E.S.T Event Hub (Web Application). Automatically keeps feature maps in sync and proves the booted application works end-to-end via fast terminal harnesses (or live visual window when requested).
---

# /verify — Real-App End-to-End Verification for B.E.S.T Event Hub

Prove that **B.E.S.T Event Hub** genuinely works end-to-end on the **real running application**—beyond *"it compiles"* and beyond isolated unit tests—with a single `/verify` command.

> **Hard Rigor Rule — Unit Tests Alone Never Count as `/verify`:** `/review` already runs `pnpm test`. `/verify` must exercise the **real booted runtime and public user entrypoints** (real routes, real auth/session boundaries, real persisted `Convex` / filesystem state, and zero uncaught runtime/`console.error`/server errors). By default, run headless E2E/CLI harnesses in the terminal so credit usage stays minimal; launch a live browser/simulator/desktop window **only** when the user explicitly asks to watch or inspect visually.

---

## 1. Auto-Sync Feature Map First (`.agents/skills/verify/features/README.md`)
Before running checks, reconcile `.agents/skills/verify/features/README.md` and its feature files against current routes/screens/commands (via `graphify query`):
- Add or update feature journey files inside `.agents/skills/verify/features/` (and mirror to `.claude/skills/verify/features/` when present) whenever new user-facing flows exist.
- **Never weaken expectations** to match broken code—if current code violates an intended feature flow, keep the expectation intact and flag a **Product Regression**.

## 2. Doctor (Read-Only Pre-Flight Check)
Verify the target is healthy before driving:
- Confirm dev port is reachable, environment variables are present, and `Convex` migrations/seed state are ready before driving.
- Refuse to double-drive or wipe a shared user session; use isolated test ports, temp directories, or test accounts.

## 3. Drive Real User Journeys
Execute the requested (or all) journeys in `.agents/skills/verify/features/README.md`:
- **Default Fast Terminal Harness:** Boot the real `Next.js` app on an isolated port and run headless Playwright CLI journeys (`npx playwright test --reporter=line` asserting visible ARIA controls, real clicks/form submits, zero `console.error`/`pageerror`, and state surviving a full page reload) plus real HTTP + `Convex` row checks—printing compact terminal pass/fail lines with **zero vision-screenshot token burn**.
- **When User Requests Live Visual Walkthrough:** Start `pnpm dev`, open a single isolated browser tab, drive controls via accessible ARIA roles/labels (never brittle pixel coordinates), and verify both dark and high-contrast light themes at mobile (375px) and desktop (1280px) widths.
- If a feature does not yet have an executable headless CLI/E2E journey script, author that reusable script as part of verification so every future `/verify` run executes it in seconds.
- Exercise the **real user path and public boundaries**—never internal test-only setters or mocked-out core logic.

## 4. Persistence Proof & Clean Teardown
- Collect redacted proof evidence (redact any tokens/keys as `<REDACTED>`): Headless Playwright/HTTP CLI output, zero uncaught console/page errors, HTTP status + JSON payload assertions, persisted database rows after reload, and (in interactive mode) saved screenshots.
- **Reload / Re-Query Proof:** Always verify that mutated state actually persisted (reload the page, re-query the database/API, or re-open the CLI/desktop store) and check logs for hidden errors.
- Tear down only the processes, scratch directories, or test records started by this run, confirming captured evidence remains intact.

## Completion Criterion
Done when the feature map is synced, every target journey has executed end-to-end against the booted runtime, cleanup is complete, and you report an explicit **`PASS`**, **`PASS + NOTES`**, or **`FAIL`** verdict citing exact command outputs and persistence checks.
