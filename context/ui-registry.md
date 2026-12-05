# B.E.S.T Event Hub — UI Registry

> **Living Ledger — Starts Empty on Day 0 (Managed Exclusively by `/imprint`)**
>
> Living record of reusable UI patterns that have **actually been implemented, reviewed, and approved** in **B.E.S.T Event Hub**.
> Keep unbuilt or speculative component ideas out of this file.

---

## How to Use
1. Check whether an active pattern below already solves your UI need before creating a new shared component.
2. Reuse or extend existing registered patterns rather than introducing competing variants.
3. Build new components from `context/ui-tokens.md` and `context/ui-rules.md`.
4. Run `/imprint` after implementation passes `/review` and user approval if the component is reused across multiple screens (`No imprint needed` for one-off screens).

## Entry Format (Used by `/imprint`)

```markdown
### [Pattern Name]

**Status:** Active | Experimental | Deprecated
**Implementation:** `path/to/Component.tsx`
**Introduced:** [Phase or Feature]

| Property | Implementation |
|---|---|
| Surface & Border | [classes / tokens] |
| Typography & Spacing | [classes / layout] |
| Interactive States | [hover, focus, loading, empty, disabled] |
| Responsive Behavior | [desktop vs. mobile adaptation] |

**Use for:** [Where this pattern should be reused]
**Notes:** [Important accessibility or composition constraints]
```

---

## Registered Patterns

_No patterns registered yet (Day 0 — pre-implementation). Populate via `/imprint` once the first reusable UI components are implemented, reviewed, and approved._
