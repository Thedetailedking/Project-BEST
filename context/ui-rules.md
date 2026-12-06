# B.E.S.T Event Hub — UI Rules

Mandatory composition, custom-control, loading-choreography, motion, and responsive rules for **PROJECT B.E.S.T Event Hub**. Sits above `ponytail` and external design skills in authority so approved UI foundations (Tailwind CSS v4 + Headless UI primitives + `context/ui-tokens.md` tokens) stay consistent across every screen.

---

## 1. Screen Clarity & Control-Plane Reading Order
Inspired by `walma.ai`'s unified operations hub layout, every screen must immediately answer four questions:
1. *Where am I?* (persistent left scrollable sidebar + compact top utility bar on desktop `md:`/`lg+`; compact top bar + 4-slot bottom bar + `More` bottom drawer on mobile `< 768px`)
2. *What matters here?* (4-column KPI telemetry row or primary status header → inset workspace panel → scannable table/list)
3. *What is the primary action?* (one solid `--primary` CTA per view; secondary actions use `--surface` + `--hairline-strong`)
4. *What happens next?* (immediate `<16ms` visual press feedback and explicit pending/confirmation state)

---

## 2. Anti-AI-Slop & Quiet Chrome Craft (Layers 1, 6, 8)
Keep navigation, surfaces, borders, and copy quiet so event data, participant records, and sync telemetry carry the screen:
- **4px Spacing Grid & Nested Radius Math:** Keep all margins, paddings, and gaps on a `4px` rhythm (`gap-2`, `gap-3`, `gap-4`, `p-4`, `p-6`; never `mt-[13px]`). Compute nested radii cleanly (`innerRadius = outerRadius - padding`, minimum `4px`: e.g., `12px` card with `4px` inset padding → `8px` nested items; `16px` modal → `8px` inputs).
- **Quiet Surfaces & Hairlines:** Use stepped neutrals (`--canvas` → `--canvas-soft` → `--surface`) with `1px` hairline borders (`--hairline`). Never use hue gradients on surfaces, gradient text, glowing borders/cards, or decorative color blobs.
- **Signature Brand Restraint:** Keep `#0033CC` (`--primary`) and `#FF9900` (`--accent-warm`) purposeful—never splash large bright blue/orange backgrounds across full sections. Use the `2px` circuit-node status hairline or dual-tone PB emblem for brand presence.
- **Icons & Crisp Copy:** Use `lucide-react` (`strokeWidth={1.75}`) exclusively—never raw emojis as UI icons. Use sentence-case labels everywhere (reserve uppercase `11px` tracking strictly for table column headers, eyebrow tags, and KPI micro-labels). Use `tabular-nums` (`JetBrains Mono`) on all metrics/IDs/dates. Ban exclamation marks, `"Welcome back!"` fluff, and `"New"` hype badges.
- **Originality Check:** Never reuse Walma AI copy, EU trust badges, or AI-gateway widgets—every screen must belong unmistakably to **PROJECT B.E.S.T Event Hub**.

---

## 3. Custom Design-System Controls (Layer 2 — Zero Browser/OS Defaults)
Build every interactive control to match `context/ui-tokens.md` using `@headlessui/react` and custom primitives:
- **Selects & Menus:** Replace every native `<select>` / `<option>` with a custom accessible `Listbox` popover (desktop) or bottom action sheet (mobile) supporting keyboard `Escape`, arrow-key navigation, outside-click dismissal, and active checkmark indicators.
- **Toggles, Checkboxes & Search:** Replace raw browser checkboxes, radios, and `type="search"` native clear icons with custom styled controls (`4px` radius checkboxes, pill switches, search inputs with custom `X` clear button and `44px` tap hit area).
- **Dialogs & Confirmations:** Replace `window.alert()`, `window.confirm()`, and `window.prompt()` with themed `@headlessui/react` `Dialog` overlays (explicitly required before bulk campaign sends and destructive role/status edits).
- **Theme Color-Scheme & Scrollbars:** Set `color-scheme: dark` / `light` on `html[data-theme]` and style slim `6px` scrollbars using `--canvas-soft` track and `--hairline-strong` thumb.

---

## 4. Loading Choreography, Skeletons & Interaction Physics (Layers 3 & 4)
- **Persistent App Shell (`(workspace)/layout.tsx` + `AppShell.tsx`):** Keep the desktop `w-64` scrollable sidebar (`overflow-y-auto`), compact top utility bar, and mobile bottom bar mounted across route switches—only skeletonize the dynamic `<main>` content region (`flex-1 md:overflow-y-auto`) using route-matched shapes (`resolveRouteSkeletonVariant(pathname)` in `PageSkeleton.tsx`) that mirror the exact target screen.
- **Layout-Accurate Shimmer Skeletons:** Match each route's exact geometry (`kpi-row` 4-card strip, `mtbl` table rows, detail drawer) using `--canvas-soft` blocks so transitions happen with zero layout shift (CLS = 0).
- **Interaction & Motion Physics (Strict Rules):**
  - **Zero Animation on 100x/Day Keyboard Actions:** Search input filtering, table row focus movement, and quick check-in keystrokes must respond instantaneously with no entrance transition.
  - **Duration Ceiling:** Keep all interactive UI transitions **`<300ms`** (`120–160ms` for button presses/toggles, `180–240ms` for popovers/drawers/dialogs).
  - **Custom `ease-out` Only:** Use `cubic-bezier(0.23, 1, 0.32, 1)` for all entrances, popovers, and sheets. **Never use `ease-in`** (which feels sluggish).
  - **Never `scale(0)`:** Start dropdowns, popovers, and dialogs from `scale(0.95)` + `opacity: 0` → `scale(1)` + `opacity: 1`.
  - **Origin-Aware Surfaces:** Anchor popovers and select menus with `transform-origin` at the trigger edge; keep modal dialogs centered (`origin-center`).
  - **Immediate Tactile Press:** Give pressable buttons and action chips `:active { transform: scale(0.97); }`.
  - **Named Transitions & Reduced Motion:** Specify exact transition properties (`transition-[transform,opacity]`, `transition-colors`)—**never `transition-all`**, never animate `width` or `height`, and disable motion/shimmer under `@media (prefers-reduced-motion: reduce)`.

---

## 5. Required Interactive States (Layer 7)
Every data-driven view, table, drawer, or form must implement all five states explicitly:
1. **`loading`:** Layout-matched skeletons inside the content pane while keeping navigation chrome mounted; inline pending spinner/label (`min-width` preserved to prevent button jitter) on form submit.
2. **`empty`:** Plain-language explanation of why no items appear (e.g., *"No participants match the current filter."*) plus one clear reset or primary action button.
3. **`populated`:** Clean `truncate` / `min-w-0` handling on long participant names, email addresses, and sheet sync error messages so horizontal overflow never breaks mobile or table layout.
4. **`validation / error`:** Inline field-level guidance (`--err` text + hairline) and safe retry banner—never leak raw stack traces or expose account existence on auth errors.
5. **`disabled / permission-limited`:** Gracefully hide or lock unauthorized controls in UI (`checkin_staff` cannot view campaign send controls) backed unconditionally by server-side RBAC in Convex.

---

## 6. Platform-True Ergonomics & Native Mobile Floor (Layer 5)
- **Responsive Breakpoints:** `640px` (`sm`), `768px` (`md`), `1024px` (`lg`), `1280px` (`xl`).
- **Native Mobile CSS Floor (Required in `src/app/globals.css`):**
  - Gate hover rules behind `@media (hover: hover) and (pointer: fine)` so touch devices never suffer stuck hover states.
  - Apply `-webkit-tap-highlight-color: transparent` and `touch-action: manipulation` on interactive controls (eliminating double-tap delay).
  - Apply `user-select: none` on buttons, tabs, and navigation controls—never on participant names, emails, or log content so staff can copy details freely.
  - Use `100dvh` for app shells and full-height drawers (`100svh` for centered auth screens); configure `viewport-fit=cover` + `env(safe-area-inset-bottom)` padding on fixed mobile bars.
  - Set `overscroll-behavior: none` on `html, body` and `overscroll-behavior: contain` inside scrollable modals/drawers.
  - Enforce **`>= 44px` minimum tap target** on all mobile buttons/inputs/row actions and **`>= 16px` font size** on mobile `<input>`/`<textarea>` elements to prevent iOS Safari auto-zoom.
  - On mobile (`< 768px`), render a fixed bottom navigation bar capped at up to 3 primary tabs plus a **`More`** trigger opening a bottom-sheet `@headlessui/react` `Dialog` drawer (`items-end`, `rounded-t-2xl`) for secondary modules and staff controls—never cramming 5+ tabs side-by-side.
  - Keep every button, nav link, pill, badge, and status tag single-line (`whitespace-nowrap shrink-0` + `@layer base { button, [role="button"] { white-space: nowrap; } }`), wrapping whole items via parent `flex-wrap` rather than splitting text inside controls onto two lines.
- **Desktop Ergonomics:** Keyboard-first navigation (`Escape` closes active popover/drawer, `Tab` order logical, visible `2px solid var(--primary-ink)` focus rings with `3px` offset), screen-reader-friendly `<th scope="col">` tables with horizontal scroll wrapper (`mtbl-wrap`), and balanced split-pane proportions for campaign preview drawers.

---

## 7. Design System & Registry Lifecycle
1. Visual identity tokens (`context/ui-tokens.md`) are **Confirmed** (`#0033CC` + `#FF9900` + `walma.ai`-inspired neutral control plane). All `/architect`, `/graph`, and `/review` runs enforce Layers 1–8 automatically.
2. Check `context/ui-registry.md` before creating a new shared UI primitive.
3. Build functional features first (`/architect` → `/graph` → `/review`), run `/ui-refine` for post-functional polish, and record proven reusable components via `/imprint`.
