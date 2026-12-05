---
name: imprint
description: Record implemented, /review-verified, user-approved reusable UI patterns in context/ui-registry.md, or run Audit Mode to consolidate drifted UI components.
---

# /imprint — UI Pattern Registry & Consistency Steward

Maintain `context/ui-registry.md` from **proven production code** in **B.E.S.T Event Hub**. Keep unbuilt or one-off UI out of the registry.

---

## Normal Mode (Recording a Proven Pattern)
1. Read `context/ui-tokens.md`, `context/ui-rules.md`, and `context/ui-registry.md`, then inspect the implemented component file.
2. **Binary Eligibility Gate — Require ALL Four:**
   - Implemented in real project source code
   - Passed `/review` (including zero native browser-default controls)
   - Approved by the user
   - Reused across two or more screens/flows
   *(For one-off feature UI, stop and report: **`No imprint needed — implementation is feature-specific.`**)*
3. **Deduplicate & Record:** Update an existing entry or add one concise entry using `context/ui-registry.md`'s exact table format (filepath, surface/border, typography/spacing, interactive states, responsive adaptation). Surface any token conflict rather than enshrining drift.

---

## Audit Mode (Consolidating Existing UI)
1. Query implemented components across the codebase (via `graphify query`).
2. Flag duplicate/drifted UI variants or leftover native browser controls (`<select>`, raw checkboxes, unstyled scrollbars).
3. Recommend a single canonical component per pattern and wait for user confirmation before normalizing files.
