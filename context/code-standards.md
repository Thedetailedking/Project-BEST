# B.E.S.T Event Hub — Code Standards

Implementation rules and conventions for **TypeScript** / **Next.js**.

> **Ponytail Anti-Bloat Discipline:** Work up Ponytail's minimalist ladder (YAGNI → inspect & reuse adjacent project code → language stdlib → already-installed packages in `context/library-docs.md` → minimal, readable code). When project conventions here or in `context/ui-*` specify an approved library or pattern, this file takes precedence over generic minimalism.

---

## Engineering Mindset & CLI-Verifiable Seams
- Read the approved blueprint and inspect adjacent code before introducing new patterns.
- **Design for CLI Verifiability (Deep Modules):** Keep domain calculations, state transitions, validation schemas, and permission checks in pure functions or service modules callable directly from CLI tests—decoupled from UI click handlers—so 95% of behavior can be verified deterministically in seconds.
- **Idempotent Scripts & Migrations:** Make database migrations, seed scripts, and verification harnesses safe to run repeatedly without corrupting or duplicating state.
- Keep changes tightly scoped to the approved task; reuse single canonical types and helpers rather than introducing duplicates.

## Code Comments & Anti-Rationalization Discipline
- **Cut Narration & Slop Comments:** Write self-explanatory function, variable, and type names instead of comments that restate *what* the next line does (`// fetch user`, `// set loading`), commented-out dead code, or `// TODO` stubs masquerading as finished work.
- **Fix Root Causes Instead of Rationalizing:** If a block of code feels awkward enough to need an apology or workaround paragraph, refactor the underlying design instead of excusing it in a comment.
- **Write Load-Bearing `WHY` / Invariant Comments (Chesterton's Fence):** Add concise, high-signal comments **wherever types and names alone cannot express why a constraint exists**—security invariants, subtle ordering/race-condition guards, idempotency keys, performance bounds, or external SDK quirks—so future agent turns preserve critical safeguards.

## Naming & File Structure
- PascalCase for React components
- camelCase for functions/variables
- snake_case for DB fields

## Typing & Runtime Validation
- Use TypeScript strict mode
- Validate external input with Zod schemas

## UI vs. Domain Ownership
UI components should primarily own presentation, local interaction state, and composition. They must **never** become the authoritative owner of:
- authorization and permission rules;
- core domain invariants or multi-step state transitions;
- raw database/provider SDK queries that bypass `features/` or `services/`.

## Error Handling & Security
- Throw typed errors
- Central error middleware returns consistent JSON

## Testing Discipline (Test Behavior, Zero Falsification)
- Write Vitest unit tests for all functions
- Achieve 80% coverage
- Include integration tests for API routes
- **Test Behavior, Not Mocks:** Exercise real domain/service code paths and assert observable outputs, return values, and persisted side effects—avoid hollow tests that mock out the unit under test and only assert mock call counts.

## Exact Verification Commands

| Check | Command |
|---|---|
| Install | `pnpm install` |
| Dev Server | `pnpm dev` |
| Typecheck | `pnpm tsc --noEmit` |
| Lint | `pnpm lint` |
| Automated Tests | `pnpm test` |
| Production Build | `pnpm build` |

## Definition of Done
- All tests pass
- Lint passes
- Typecheck passes
- Documentation updated
