---
name: ui-refine
description: Post-functional 5-pass UI refinement & anti-slop polish workflow for B.E.S.T Event Hub (Information Architecture -> Screen Composition -> Mobile-Native Ergonomics -> Dual-Theme Tokens, Quiet Chrome & Custom Controls -> States & Motion Physics).
---

# /ui-refine — Post-Functional UI Refinement & Anti-Slop Polish for B.E.S.T Event Hub

Run **after** a feature is functionally complete and verified:
`/graph (functional work complete) → /ui-refine → refinement plan → user approval → implementation → /review → /imprint`

---

## 1. Scope & Product Boundary Protection
Read `AGENTS.md`, the feature's blueprint in `context/blueprints/`, `context/ui-tokens.md`, `context/ui-rules.md`, `context/ui-registry.md`, and `context/lessons.md`.
- **In Scope:** Hierarchy, decluttering, removing AI-slop tells (gradients/glows/emojis/random spacing), custom non-native controls, persistent-shell skeletons, dual-theme contrast, interaction physics, and mobile-native CSS polish.
- **Requires `/architect`:** New product features, permission/auth rule changes, domain state-machine changes, or database schema edits.

## 2. Execute the 5 Refinement Passes in Order (Structure Before Polish)
1. **Pass 1 — Information Architecture & Copy:** Group related controls, keep one primary CTA per screen, cut greeting fluff (`"Welcome back! 👋"`), exclamation marks, and `"New ✨"` hype badges, and move secondary options behind progressive disclosure.
2. **Pass 2 — Screen Composition & 4px Rhythm:** Establish instant reading order (*Where am I? What matters? What next?*), enforce a 4px spacing scale + nested radius math (`innerRadius = outerRadius - padding`), and cut redundant breadcrumbs or nested card borders.
3. **Pass 3 — Mobile-Native & Desktop Ergonomics:** Apply the Native Mobile CSS Floor (`@media (hover: hover) and (pointer: fine)`, `-webkit-tap-highlight-color: transparent`, `100dvh`/`100svh`, `overscroll-behavior`, `env(safe-area-inset-*)`, `touch-action: manipulation`, fixed bottom nav/sheets, `>= 44px` targets, `>= 16px` inputs).
4. **Pass 4 — Quiet Chrome, Dual-Theme Tokens & Custom Controls:** Strip hue gradients on surfaces, gradient text, glowing borders, and emoji-as-icons; enforce high-contrast light + dark tokens from `context/ui-tokens.md`, sentence-case labels, `tabular-nums`, and custom non-native controls.
5. **Pass 5 — Complete States, Motion Physics & Template Check:** Verify persistent-shell shimmer skeletons (`loading`), `empty`, `populated`, `validation/error`; enforce `<300ms` custom `ease-out` (never `ease-in`), `scale(0.95)` entrances (never `scale(0)`), origin-aware popovers, `:active scale(0.97)`, no `transition-all`, `prefers-reduced-motion`, and the **Template Check** (*would this screen still fit an unrelated product?*).

## 3. Approval Gate (`Before / After / Why` Table) & Completion Criterion
Present a concise **`# UI Refinement — [Scope]`** plan including a **`| Before | After | Why |`** markdown table of concrete changes and **pause for explicit user approval** before editing code. Done when approved edits pass `/review` and `graphify update .`.
