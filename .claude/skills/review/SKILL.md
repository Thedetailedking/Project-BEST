---
name: review
description: Read-only independent assessor for B.E.S.T Event Hub. Audits CLI verification commands, domain risks, comment hygiene, UI craft, and Anti-Falsification rules, returning bounded failed-unit repair packets.
---

# /review — Independent Verification & Anti-Falsification Audit

Verify whether the implementation genuinely satisfies the approved `/architect` blueprint, `context/*` invariants, and `context/lessons.md`.

> **Read-Only Assessor Boundary:** Inspect code, run CLI verification checks, and report structured findings. Leave application source files, `context/progress-tracker.md`, and `context/ui-registry.md` untouched during `/review`.

## Communication Style (Emerging / Intermediate Developer)
Balances clear plain-English summaries with concise architectural reasoning and file-level pointers.

---

## 1. Establish Scope & Graphify Code Truth
1. Read `AGENTS.md`, the approved blueprint in `context/blueprints/`, active `.graph/runs/` state, `context/lessons.md`, and only the `context/*` files relevant to the diff. (Consult `context/source-spec.md` selectively only when auditing milestone requirement completeness or resolving a requirement ambiguity.)
2. Inspect the actual Git diff and run `graphify query` (when `graphify-out/graph.json` exists) to verify claimed modules, seams, and wiring exist on this branch.

## 2. Run Exact Stack CLI Verification Commands
Execute and observe real CLI output (passing isolated unit tests alone does not prove end-to-end integration works; keep routine review credit-fast without launching interactive browsers):
- Typecheck: `pnpm tsc --noEmit`
- Lint: `pnpm lint`
- Automated Tests: `pnpm test`
- Production Build: `pnpm build`

## 3. Audit B.E.S.T Event Hub Domain Risks, Seams & Comment Hygiene
Check every applicable project-specific risk invariant:
- **Authorization:** _Failure mode:_ Role leakage across endpoints → _Required check:_ Verify JWT role before each operation
- **Webhook Security:** _Failure mode:_ Resend webhook replay attack → _Required check:_ Validate HMAC signature and nonce
- **Idempotency:** _Failure mode:_ Duplicate automation emails → _Required check:_ Check stored idempotency key before send
- **Check‑in:** _Failure mode:_ Concurrent duplicate attendance records → _Required check:_ Atomic upsert with unique participant‑event key
- **Sync Integrity:** _Failure mode:_ Overwriting newer Sheet data → _Required check:_ Compare timestamps before Convex upsert

Also verify:
- **Server-Side Auth & Tenant Scope (`context/architecture.md`):** Reject UI-only permission hiding or unscoped queries as **Critical**.
- **CLI-Verifiable Seams & Adapter Boundaries:** Business logic lives in testable domain/service modules; external SDKs sit behind adapters (`context/library-docs.md`).
- **Comment Hygiene (`context/code-standards.md`):** Flag noisy AI narration/rationalization comments (`// fetch user`, workaround excuses, `TODO` stubs) for removal, and verify load-bearing **`WHY` / invariant comments** are present on subtle security, concurrency, or external-API constraints.

## 4. UI Craft, Zero-Native-Controls & Anti-Slop Audit
Audit modified UI files against `context/ui-tokens.md`, `context/ui-rules.md`, and `context/ui-registry.md`:
- **Zero Native Browser Controls:** Flag raw `<select>`/`<option>`, native checkboxes/radios, browser `type="search"` cancel icons, or `window.alert()`/`confirm()` as defects—require custom themed components.
- **Anti-Slop & Interaction Physics:** Flag hue-gradient surfaces, gradient text, glowing cards, raw emojis as UI icons, `transition-all`, `scale(0)` entrances, or `ease-in` dropdowns as defects.
- **Persistent-Shell Skeletons & Contrast:** Confirm route loading states keep mounted top/bottom navigation solid while rendering layout-accurate shimmer skeletons, and verify contrast in both dark and light modes.
- **States & Ergonomics:** Verify `loading`, `empty`, `populated` (long text on narrow mobile widths), `validation/error`, and `>= 44px` touch targets.

## 5. Mandatory Anti-Falsification & Behavioral Test Audit
Inspect modified code and tests for:
- Hardcoded return values or branch shortcuts written solely to pass a test
- Hollow or mock-only assertions (e.g., `expect(true).toBe(true)`, or mocking the unit under test instead of asserting real behavioral outcomes)
- Stubbed, `TODO`, or no-op handlers masquerading as completed workflows
- Skipped/muted tests (`skip`, `only`) or suppressed type/lint errors hiding defects
- Claims of passing builds, migrations, or flows that were never actually executed

## 6. Evidence Labels & Actionable Output Report
Label every check **`Confirmed`** (executed & observed), **`Likely`** (inspected, not executed), or **`Not Verified`**. Return **`PASS`**, **`PASS WITH ISSUES`**, or **`BLOCKED`**:

```markdown
# Review — [Feature or Task Scope]

## Result
PASS | PASS WITH ISSUES | BLOCKED

## Task Assessment (for `/graph`)
- `T1`: verified | failed | not verified — brief reason

## Findings (Actionable Repair Packets)
### [Critical | Major | Moderate | Minor] — [Short Title]
- **Failed Unit:** `path/to/file` (Task ID)
- **Reproducible Condition:** [Exact input, viewport, state, or CLI command]
- **Expected:** [Blueprint / context invariant]
- **Found:** [Observed behavior]
- **Permitted Repair Scope:** [Smallest file/module boundary]
- **Required Recheck:** [Local check + integration check]

## Compounding Ratchet Candidate ("Who Catches This Tomorrow?")
- **Structural Guard + Lesson:** [Type, lint rule, structural test, or `context/lessons.md` entry to lock in]

## Verification Evidence
- Commands run & observed results (`Confirmed` / `Likely` / `Not Verified`)
- Graphify & Anti-Falsification audit status
```
