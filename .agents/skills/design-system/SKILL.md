---
name: design-system
description: Establish product-derived UI direction and extract deep 8-layer UI/UX craft from reference URLs, screenshots, mockups, or brand specs for B.E.S.T Event Hub (web). Automatically fills in missing motion, custom-control, skeleton, counterpart-theme, and mobile-native craft into context/ui-tokens.md and context/ui-rules.md.
---

# /design-system — Product Direction, Reference & Screenshot Craft Extractor

Use when the user shares 1–2 website/app URLs, pastes a **screenshot, mockup, or color palette image**, or asks to establish/upgrade the visual and interaction language of **B.E.S.T Event Hub**.
> **Why This Skill Exists:** Non-designers share links or screenshots expecting the *complete feel*—quiet chrome, deliberate spacing, crisp contrast, native-feeling motion, and real product character—not two copied hex colors pasted over stiff browser defaults.
>
> **Screenshot & Partial-Image Gap-Filling Rule:** A static screenshot or color swatch shows colors, layout, and mood—but **never** shows animations, dropdown physics, loading skeletons, press states, the opposite light/dark theme, or mobile touch behavior. Whenever given an image or partial spec, extract all **visible visual DNA** (palette, surface hierarchy, typography mood, 4px density, corner radii) **and automatically synthesize all missing invisible layers** (Layers 2, 3, 4, 5, and 7 below) so they match the image's exact character seamlessly.

---

## 0. Write the 5-Line Product Direction First (Before Tokens)
Derive five concrete lines from **B.E.S.T Event Hub** itself (ban empty filler words like *"clean, modern, sleek, minimal, premium"*):
1. **Product:** What it does and for whom in one plain sentence.
2. **Character:** 2–3 concrete adjectives (e.g., *calm, exact, warm* or *fast, editorial, tactile*).
3. **World / Material:** The real-world material palette it belongs to (sets neutral surface tint + accent).
4. **Rich Moments (1–2 max):** Where visual craft lives (e.g., a live data chart, rendered product object, or focused preview) while surrounding chrome stays quiet.
5. **Signature Detail (1 max):** One recognizable detail unique to this product (e.g., crisp keycaps, live status hairline, custom tabular receipt).

---

## 1. Inspect Reference Sources Deeply (All 8 UI/UX Craft Layers)
Analyze the provided URLs, screenshots, or brand tokens across **all 8 UI/UX Craft Layers**:

1. **Dual-Theme Surface & Contrast Architecture:**
   - Stepped neutral canvas vs. elevated card vs. floating popover surfaces, quiet hairline borders (6–10% opacity), WCAG AA+ secondary copy in **both** dark mode and high-contrast light mode, and zero hue gradients/glows/blobs on chrome.
2. **Custom Controls (Zero Browser/OS Default Widgets):**
   - Custom select/dropdown popovers (or mobile bottom sheets), custom checkboxes/switches, custom search inputs with clear buttons, custom dialogs, and slim themed scrollbars—eliminating every raw `<select>`, `<option>`, and default OS widget.
3. **Loading Choreography & Perceived Speed:**
   - Persistent navigation shell (keep mounted top/bottom bars solid during route transitions), layout-matched shimmer skeletons mirroring exact card/list/editor geometry, and `<16ms` press feedback.
4. **Interaction & Motion Physics:**
   - Never animate 100x/day keyboard actions; keep UI transitions **`<300ms`** using strong custom **`ease-out`** (`cubic-bezier(0.23, 1, 0.32, 1)`), **never `ease-in`**, **never `scale(0)`** (start from `scale(0.95) + opacity: 0`), origin-aware popovers (`transform-origin` at trigger; modals centered), `:active { transform: scale(0.97) }`, named transition properties (never `transition-all`), and `prefers-reduced-motion` compliance.
5. **Platform-True Ergonomics & Native Mobile Floor (WEB):**
   - Mobile/Web: `@media (hover: hover) and (pointer: fine)` (no stuck touch hover), `-webkit-tap-highlight-color: transparent`, `100dvh` app shells / `100svh` heroes, `overscroll-behavior: none` on root + `contain` on sheets, `viewport-fit=cover` + `env(safe-area-inset-*)`, `touch-action: manipulation`, `user-select: none` on controls only, fixed bottom nav/sheets, `>= 44px` targets, `>= 16px` mobile inputs. Desktop: keyboard-first navigation (`Escape`, arrows, focus rings) and balanced split-pane proportions.
6. **4px Rhythm, Nested Radii & Typography:**
   - Strict 4px spacing grid, nested radius math (`innerRadius = outerRadius - padding`, min `4px`), sentence-case labels (no wide-tracked ALL-CAPS everywhere), `tabular-nums`, one consistent line-icon set (zero raw emojis as icons), and no exclamation marks or `"Welcome back! 👋"` fluff.
7. **Complete Interactive States:**
   - Explicit visual treatment for `loading`, `empty`, `populated` (long-string truncation), `validation/error`, and `disabled`.
8. **Originality & Template Check:**
   - Translate craft, spacing ratios, contrast logic, and motion physics into **B.E.S.T Event Hub**—never copy proprietary logos, brand names, illustrations, or copy. Run the **Template Check:** *"If you swapped the product name for another product, would this screen still fit?"* If yes, sharpen the direction and signature detail.

## 2. Present Brief Synthesis & Codify Into Project Context
1. Present the 5-Line Product Direction + extracted tokens, control primitives, skeleton strategy, and motion rules for user confirmation (or apply directly when invoked with explicit user instructions).
2. Update `context/ui-tokens.md` (setting `Visual Identity Status` to `Confirmed`) and `context/ui-rules.md` so every future `/architect`, `/graph`, and `/review` run enforces all 8 layers automatically.
3. Build or align the foundational shared primitives (e.g., `Button`, `Card`, `CustomSelect`, `Skeleton`, `ThemeToggle`) and register proven patterns in `context/ui-registry.md` via `/imprint` once reviewed and approved.

## Completion Criterion
Done when `context/ui-tokens.md` and `context/ui-rules.md` encode the 5-Line Product Direction and all 8 craft layers with zero placeholder values, zero native browser dropdown/checkbox leftovers remain in shared UI primitives, and `graphify update .` + stack CLI checks pass.
