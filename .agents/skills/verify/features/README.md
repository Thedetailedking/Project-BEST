# B.E.S.T Event Hub — Real-App Feature Verification Map

Automatically kept in sync whenever you run `/verify`. Each file defines a real user-facing journey, how to prove it against the **real booted runtime**, and edge-case gotchas.

## How `/verify` Runs
- **Default (Fast Terminal Runtime Proof):** Drives the **real booted app / headless E2E runner** via terminal commands (Playwright CLI, Maestro CLI, real HTTP/IPC/binary scripts) for full runtime proof at near-zero AI credit cost.
- **Visual Walkthrough (On Request):** If you say *"open it in the browser/window so I can watch"*, `/verify` launches the live web application for visual inspection.

## Mapped Features
- [`01-sheet-sync.md`](./01-sheet-sync.md) — **Sheet Sync**
- [`02-email-campaign.md`](./02-email-campaign.md) — **Email Campaign**
- [`03-automation-dispatch.md`](./03-automation-dispatch.md) — **Automation Dispatch**
- [`04-check-in.md`](./04-check-in.md) — **Check‑in**
- [`05-walk-in-registration.md`](./05-walk-in-registration.md) — **Walk‑in Registration**
