# PROJECT B.E.S.T Event Hub — UI Tokens

Foundational visual primitives for **PROJECT B.E.S.T Event Hub**. Reference this single token source across screens so colors, contrast ratios, radii, and type scales stay unified.

> **Visual Identity Status:** `Confirmed` — Established via `/design-system` from the **PROJECT B.E.S.T** logo (`#0033CC` Royal Blue + `#FF9900` Golden-Orange) and control-plane organization studied from `walma.ai/en`.

```text
context/ui-tokens.md   → 5-line product direction, visual primitives & dual-theme contrast
context/ui-rules.md    → zero-native-control rules, skeleton choreography, motion & mobile ergonomics
context/ui-registry.md → reusable patterns proven in implementation
```

---

## 0. Product Direction (5-Line North Star)

1. **Product:** Internal operations hub for PROJECT B.E.S.T staff to sync Google Sheets registrations, run Resend email campaigns and automations, and execute fast live-floor check-ins.
2. **Character:** Exact, structured, energetic.
3. **World / Material:** Matte carbon control boards (dark ops mode) and crisp registration ledger paper (high-contrast floor mode), accented with circuit royal blue (`#0033CC`) and signal amber (`#FF9900`).
4. **Rich Moments (2 max):** (1) Live Event Pulse & Check-in Telemetry Bar (tabular attendance counter, Sheet sync health, walk-in flag); (2) Campaign Audience Preview & Dispatch Drawer—while surrounding navigation, filters, and data tables stay quiet.
5. **Signature Detail (1 max):** Circuit-Node Hairline & Dual-Tone PB Emblem — a `2px` royal-blue/amber status hairline and geometric circuit-node indicator paired with `JetBrains Mono` tabular IDs, echoing the PROJECT B.E.S.T logo without decorative clutter.

---

## 1. Dual-Theme Surface & Contrast Architecture (Layer 1)

Inspired by `walma.ai`'s stepped neutral control plane while preserving full readability in both dark operations rooms and bright event registration desks:

- **Three Neutral Surface Tiers:** `canvas` (page base) → `canvas-soft` (inset panel, table header, sticky bar well) → `surface` (elevated card, popover, modal).
- **Quiet Hairlines:** Separate sections and rows with `1px` hairline borders (`--hairline`, `--hairline-strong`) rather than heavy shadows or glowing edges. Zero hue gradients, zero gradient text, and zero decorative color blobs on chrome.
- **Brand Color Discipline:** Use Royal Blue (`--primary`) strictly for primary actions, active navigation, and focus rings; use Golden-Orange (`--accent-warm`) strictly for live walk-in highlights, active telemetry accents, and the PB emblem.
- **Brand Logo Anchor:** `--brand-blue: #0033CC` and `--brand-gold: #FF9900` remain exact inside the PB monogram. On dark surfaces, mount the full-color PB mark inside a crisp `#FFFFFF` emblem badge (`border-radius: 8px`, `padding: 4px`) so both brand colors stay true to the official logo.

---

## 2. Color & Surface Tokens (WCAG AA+ Verified)

### Dark Theme (`[data-theme="dark"]` — Carbon Control Plane)
| Token | Value | Role & Contrast Guard |
|---|---|---|
| `--canvas` | `#0B0D12` | App background canvas (`color-scheme: dark`) |
| `--canvas-soft` | `#13161E` | Inset KPI wells, table header row, bottom/top bar fill |
| `--surface` | `#1A1E28` | Elevated cards, popovers, drawers, modals |
| `--surface-hover` | `#222734` | Hover state on interactive rows and menu items |
| `--ink` | `#F3F5F8` | Primary headings & primary copy (`16.5:1` on `--surface`) |
| `--body` | `#BCC3D0` | Secondary body & table cell copy (`9.6:1` on `--surface`) |
| `--muted` | `#8B94A7` | Metadata, eyebrow labels, timestamps (`5.5:1` on `--surface`, `6.1:1` on `--canvas-soft`) |
| `--hairline` | `rgba(255, 255, 255, 0.09)` | Default `1px` card, divider, and table row borders |
| `--hairline-strong` | `rgba(255, 255, 255, 0.16)` | Input borders, secondary button borders, floating popovers |
| `--primary` | `#295BFF` | Solid primary CTA fill (`#FFFFFF` ink = `5.1:1`), luminous cobalt tuned for dark surfaces |
| `--primary-hover` | `#3D6BFF` | Hover fill for solid primary buttons |
| `--primary-ink` | `#7094FF` | Text links, active icon tint, focus outlines on dark surfaces (`6.2:1` on `--surface`) |
| `--primary-surface` | `rgba(41, 91, 255, 0.16)` | Active tab/nav tint and selected row highlight |
| `--on-primary` | `#FFFFFF` | Foreground on `--primary` |
| `--accent-warm` | `#FF9900` | Official PROJECT B.E.S.T Gold — live walk-in marker, active indicator (`8.3:1` on `--surface`) |
| `--accent-warm-ink` | `#FFAD33` | Warm amber inline status text (`9.8:1` on `--surface`) |
| `--accent-warm-surface` | `rgba(255, 153, 0, 0.14)` | Walk-in pill & attention callout background |
| `--ok` | `#34C78B` | Checked-in / synced success status |
| `--err` | `#F06A59` | Sync failure / validation error status |

### Light Theme (`[data-theme="light"]` — Registration Desk Paper)
| Token | Value | Role & Contrast Guard |
|---|---|---|
| `--canvas` | `#EAEDF3` | App background canvas (`color-scheme: light`), clearly stepped behind `--surface` cards |
| `--canvas-soft` | `#DFE4EC` | Inset KPI wells, table header row, recessed filter bar |
| `--surface` | `#FFFFFF` | Elevated cards, sticky bars, popovers, drawers, modals |
| `--surface-hover` | `#F3F6FB` | Hover state on interactive rows and menu items |
| `--ink` | `#0F141E` | Primary headings & primary copy (`18.4:1` on `--surface`) |
| `--body` | `#283244` | Secondary body & table cell copy (`12.88:1` on `--surface`, `10.09:1` on `--canvas-soft`) |
| `--muted` | `#4B5568` | Metadata, eyebrow labels, timestamps (`7.50:1` on `--surface`, `5.88:1` on `--canvas-soft`) |
| `--hairline` | `rgba(15, 20, 30, 0.16)` | Default `1px` card, divider, and table row borders |
| `--hairline-strong` | `rgba(15, 20, 30, 0.28)` | Input borders, secondary button borders, floating popovers |
| `--primary` | `#0033CC` | Official PROJECT B.E.S.T Royal Blue (`#FFFFFF` ink = `10.1:1`) |
| `--primary-hover` | `#002699` | Hover fill for solid primary buttons |
| `--primary-ink` | `#0033CC` | Text links, active icon tint, focus outlines (`8.95:1` on `--surface`) |
| `--primary-surface` | `rgba(0, 51, 204, 0.10)` | Active tab/nav tint and selected row highlight |
| `--on-primary` | `#FFFFFF` | Foreground on `--primary` |
| `--accent-warm` | `#FF9900` | Official PROJECT B.E.S.T Gold — badge fills with `--ink` (`9.2:1`) and progress markers |
| `--accent-warm-ink` | `#8A4C00` | Accessible amber status text on light surfaces (`6.74:1` on `--surface`, `5.28:1` on `--canvas-soft`) |
| `--accent-warm-surface` | `rgba(255, 153, 0, 0.16)` | Walk-in pill & attention callout background |
| `--ok` | `#096E49` | Checked-in / synced success status (`6.29:1` on `--surface`, `4.93:1` on `--canvas-soft`) |
| `--err` | `#B83222` | Sync failure / validation error status (`5.97:1` on `--surface`, `4.68:1` on `--canvas-soft`) |

### Immutable Brand Tokens (Shared Across Both Themes)
- `--brand-blue`: `#0033CC`
- `--brand-gold`: `#FF9900`
- `--brand-ink-on-gold`: `#0F141E`

---

## 3. Typography & Operational Scale (Layer 6)

Load all three families via `next/font/google` in `src/app/layout.tsx`:
- **Display & Section Headings (`--font-display`):** `Familjen Grotesk` (`400`, `500`, `600`) — geometric warmth with tight display tracking (`text-wrap: balance`).
- **Operational UI & Body (`--font-sans`):** `Inter` (`400`, `500`, `600`) — `-0.011em` default tracking, sentence-case UI labels.
- **Telemetry, IDs & Timestamps (`--font-mono`):** `JetBrains Mono` (`400`, `500`) — `font-variant-numeric: tabular-nums` on every count, sheet row ID, sync latency, and audit timestamp.

| Role | Font Family | Size | Weight | Line Height | Tracking |
|---|---|---:|---:|---:|---|
| Eyebrow / Table Header / KPI Label | `Inter` (or `JetBrains Mono`) | `11px` | `600` | `16px` | `0.06em`–`0.088em` (uppercase) |
| Caption / Mono ID / Timestamp | `JetBrains Mono` | `12px` | `400`–`500` | `16px` | `0` |
| Compact Operational UI (Buttons, Cells) | `Inter` | `14px` | `400`–`500` | `20px` | `-0.011em` |
| Body & Mobile Input Floor | `Inter` | `16px` | `400` | `24px` | `-0.011em` |
| Card Title / Subheading | `Familjen Grotesk` | `18px`–`20px` | `500`–`600` | `1.28` | `-0.01em` |
| Page Heading | `Familjen Grotesk` | `24px`–`28px` | `500`–`600` | `1.18` | `-0.02em` |
| Hero / Auth Focus Display | `Familjen Grotesk` | `32px`–`40px` | `500` | `1.08` | `-0.025em` |

---

## 4. 4px Spacing Rhythm, Layout Grid & Nested Radii

- **Container Max Width:** `1200px` (`--maxw: 1200px`), horizontal gutter `32px` desktop (`>= 768px`) / `16px` mobile (`< 768px`).
- **Sticky Navigation Shell:** `64px` (`h-16`) top header (`backdrop-filter: saturate(120%) blur(10px)`) with 3-zone balance (Brand mark left, workspace links center, role chip + theme toggle + account menu right).
- **Spacing Grid:** Strict `4px` increments (`4, 8, 12, 16, 20, 24, 32, 48`). Never use arbitrary off-grid pixel margins.
- **Nested Radius Scale (`innerRadius = outerRadius - padding`, minimum `4px`):**
  - `--radius-lg`: `16px` (`1rem`) — Modals, slide-over campaign drawers, primary auth container
  - `--radius-md`: `12px` (`0.75rem`) — Elevated cards, table wrappers, dropdown menus
  - `--radius-sm`: `8px` (`0.5rem`) — Inset KPI wells, buttons, text inputs, menu items inside `12px` popovers (`12px - 4px = 8px`)
  - `--radius-xs`: `4px` (`0.25rem`) — Checkboxes, compact inline keycaps, inner table tags
  - `--radius-pill`: `9999px` — Status pills, role chips, theme switch pill

---

## 5. Foundation Stack & Iconography

- **CSS Engine:** Tailwind CSS v4 (`@tailwindcss/postcss`, `@import "tailwindcss";`, `@theme inline` mapped to CSS custom properties in `src/app/globals.css`).
- **Accessible Primitives:** `@headlessui/react` (`Menu`, `Listbox`, `Dialog`, `Switch`, `Popover`) styled strictly with the tokens above.
- **Line Icons:** `lucide-react` exclusively (`strokeWidth={1.75}`, `size={16}`–`20`, inheriting `currentColor`). Never use emojis as UI icons.
