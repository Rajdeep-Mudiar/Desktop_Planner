# LIFE OS — Design System (`DESIGN_SYSTEM.md`)

Extracted directly from the 5 visual reference images in `images/` (which remain unmodified):
1. **`Pastel Clay Dashboard Overview.jpg`** — Primary dashboard shell, soft lavender sidebar, warm cream canvas, pastel claymorphism cards, donut & spline charts, soft pill tags, sunshine motivation banner.
2. **`Durable Website Design Inspiration – Clean, Modern & User-Friendly.jpg`** ("Flowly") — Productivity dashboard composition: hero banner card, 4 tinted KPI sparkline cards, Today's Tasks list, Current Goals progress bars, Mini Calendar, Upcoming event date-badges, and Habit Cards row.
3. **`Baby Tracker FIgma Dashboard – Claymorphism 3D UI Concept.jpg`** — Recessed pill inputs, milestone checklist cards, dual-shadow clay geometry, coral/blush accent usage.
4. **`download.jpg`** — Typography balance, raised pastel circular icon wells, gentle button depth, warm whitespace rhythm.
5. **`A Bright World of Kids' Adventures!.jpg`** — Storybook warmth, sky/mint/butter/lavender harmony inspiring Goal Mountain, Achievements, and Learning roadmaps.

---

## 1. Visual Language

**Soft Pastel Claymorphism** — warm, calm, tactile, uncluttered desktop workspace.
- Warm ivory-cream canvas with a soft lavender navigation rail.
- Smooth matte surfaces raised gently using soft dual-layer shadows (no harsh black outlines, no glassmorphism overload, no neon dark gradients).
- Pastel-tinted semantic surfaces (lavender, peach, mint, butter, blush, sky) used deliberately to separate categories, KPI metrics, and habit cards while maintaining crisp dark slate-violet ink (`>= 4.5:1` contrast).

---

## 2. Color Tokens

### Core Surfaces
| Token | Hex | Role |
|---|---|---|
| `--bg-canvas` | `#FBF7F3` | Primary warm cream application background |
| `--bg-canvas-alt` | `#F5EFEA` | Recessed controls, search bar, subtle wells |
| `--bg-surface` | `#FFFFFF` | Standard elevated clay card |
| `--bg-surface-soft` | `#FFFDFB` | Active sidebar pill, elevated chips |
| `--bg-sidebar` | `#BFAFDF` | Signature soft pastel lavender sidebar |
| `--bg-sidebar-deep` | `#9F8BD4` | Sidebar subtle bevel / bottom shelf / hover |
| `--border-subtle` | `rgba(60, 48, 92, 0.08)` | Hairline dividers inside lists/tables only |

### Text / Ink Tokens (Verified High Contrast)
| Token | Hex | Contrast on `#FFFFFF` / `#FBF7F3` | Role |
|---|---|---|---|
| `--ink-primary` | `#231D36` | ~15.4:1 | Headings, KPI figures, primary labels |
| `--ink-secondary` | `#4E4668` | ~8.5:1 | Body text, descriptions, metadata |
| `--ink-muted` | `#6B6284` | ~5.6:1 | Helper labels, timestamps, placeholders |
| `--ink-on-accent` | `#FFFFFF` | ~5.1:1 on `#6B52D6` | Primary button text |
| `--ink-on-sidebar` | `#261E3D` | ~7.8:1 on `#BFAFDF` | Sidebar inactive nav text |
| `--ink-sidebar-active` | `#5B43C4` | ~6.9:1 on `#FFFDFB` | Active sidebar item text & icon |

### Primary Brand & Semantic Pastel Families
Each family defines a **Surface Tint**, **Icon Well**, and **Strong Ink/Accent** so text/icons stay crisp on colored tiles.

| Family | Tint (Card/Badge BG) | Mid (Icon Well / Chart Fill) | Accent (Stroke / Primary) | Text on Tint |
|---|---|---|---|---|
| **Lavender (Primary)** | `#EFEAFD` | `#DDD3FB` | `#6B52D6` | `#4832A8` |
| **Peach (Warm / Energy)** | `#FCEBE3` | `#F9D5C4` | `#E07A57` | `#8F3F24` |
| **Mint (Growth / Done)** | `#E6F6EC` | `#C7ECD5` | `#3DA56D` | `#1F6B43` |
| **Butter (Focus / Streak)** | `#FEF3D4` | `#FCE29F` | `#D89614` | `#7A5205` |
| **Blush (Goals / Mood)** | `#FCE8F0` | `#F7CEE0` | `#D85A8B` | `#8D2E55` |
| **Sky (Calendar / Learn)** | `#E8F2FE` | `#C9E0FC` | `#3B82D6` | `#1E5394` |

### Status Colors
- **To Do / Planned**: Lavender (`#EFEAFD` bg / `#4832A8` text)
- **In Progress / Active**: Butter (`#FEF3D4` bg / `#7A5205` text)
- **Upcoming / Scheduled**: Sky (`#E8F2FE` bg / `#1E5394` text)
- **Completed / On Track**: Mint (`#E6F6EC` bg / `#1F6B43` text)
- **Overdue / Alert**: Peach-Coral (`#FDE6E4` bg / `#A32D27` text)

---

## 3. Typography

- **Primary Font Stack**: `"Nunito", "Plus Jakarta Sans", "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif` (friendly rounded geometric proportions matching the reference images, bundled locally via `@fontsource/nunito` & `@fontsource/plus-jakarta-sans` so zero external requests happen offline!).
- **Monospace Font Stack**: `"JetBrains Mono", "Cascadia Code", Consolas, monospace` (for code blocks, financial tabular numbers, timestamps, and AI markdown output).
- **Scale**:
  - Page Title: `26px` / `800` weight / line-height `1.2` / letter-spacing `-0.02em`
  - Hero Display: `30px` / `800` weight / line-height `1.15` / letter-spacing `-0.02em`
  - Section Heading: `16px–18px` / `700` weight / line-height `1.3`
  - KPI Figure: `28px` / `800` weight / `font-variant-numeric: tabular-nums`
  - Card Title: `15px` / `700` weight
  - Body: `13.5px–14px` / `500` weight / line-height `1.5`
  - Label / Badge: `11.5px–12px` / `600` weight
  - Tiny Caption: `11px` / `600` weight (never below 11px)

---

## 4. Spacing Scale, Radius & Clay Shadows

### Spacing Scale
4px base grid: `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `28px`, `32px`, `40px`.
- Standard page padding: `24px` (`px-6 py-5`).
- Card internal padding: `18px–22px`.
- Grid gap between cards: `16px–20px`.

### Border Radius
- Cards & Panels: `20px` (`rounded-[20px]`) — Hero banner & outer shell frames `24px`.
- Squircle Icon Wells: `14px` (`rounded-[14px]`).
- Standard Buttons & Inputs: `14px` (`rounded-[14px]`).
- Search Bar, Status Badges, Nav Active Pill, Tags: `9999px` (`rounded-full`).

### Claymorphism Shadows (No Heavy 1px Borders Paired With Wide Shadows)
- `--shadow-clay-card`: `0 8px 20px -6px rgba(74, 58, 112, 0.10), 0 2px 6px rgba(74, 58, 112, 0.04), inset 0 2px 2px rgba(255, 255, 255, 0.90)`
- `--shadow-clay-tinted`: `0 8px 18px -6px rgba(74, 58, 112, 0.09), inset 0 2px 3px rgba(255, 255, 255, 0.72)`
- `--shadow-clay-hover`: `0 12px 26px -8px rgba(74, 58, 112, 0.16), 0 4px 10px rgba(74, 58, 112, 0.06), inset 0 2px 2px rgba(255, 255, 255, 0.95)`
- `--shadow-clay-icon`: `0 4px 10px -2px rgba(74, 58, 112, 0.16), inset 0 2px 3px rgba(255, 255, 255, 0.65)`
- `--shadow-clay-inset`: `inset 0 2px 6px rgba(74, 58, 112, 0.09), inset 0 -1px 2px rgba(255, 255, 255, 0.75)`
- `--shadow-clay-btn`: `0 6px 14px -3px rgba(107, 82, 214, 0.36), inset 0 2px 2px rgba(255, 255, 255, 0.35)`

---

## 5. Core Components

### Sidebar Navigation
- Soft pastel lavender (`#BFAFDF` vertical soft gradient `#C8B9E8 -> #B5A4DC`) full-height left rail (`244px` expanded, `76px` collapsed, persisted in SQLite `app_settings`).
- Top brand emblem: raised clay squircle logo mark + "LIFE OS" wordmark + collapse toggle.
- Grouped navigation sections: `OVERVIEW`, `TRACKING`, `GROWTH`, `INSIGHTS`, `SYSTEM`.
- Active route item: raised white clay pill (`#FFFDFB`) with `--shadow-clay-card` and violet icon/text (`#5B43C4`).
- Bottom local-privacy status pill (`Local Only · Offline Ready`) + subtle quick-capture CTA.

### Top Bar
- Sticky warm translucent-cream header (`#FBF7F3` with crisp bottom blend on scroll).
- Left: active page title & concise date/subtitle.
- Center: recessed clay pill search bar (`Ctrl+K` global command/search across tasks, goals, notes, projects, events, journal, finances).
- Right: Quick-Add `+` pill button, Notifications bell with blush count badge, AI Assistant shortcut icon, Profile/Level chip.

### Cards, Buttons, Inputs & Modals
- **Cards**: `20px` radius, clay shadow, zero heavy dark outline. Optional tinted pastel backgrounds for KPI / Habit / Motivation cards.
- **Buttons**:
  - Primary: solid `#6B52D6` with `--shadow-clay-btn`, pill or `14px` radius, soft hover lift.
  - Secondary: `#FFFFFF` raised clay button with `#4832A8` text.
  - Ghost/Quiet: hover tint `#EFEAFD`.
  - Danger: `#D94F4F` soft clay button with confirmation modal.
- **Inputs**: recessed clay well (`#F3EDE7`, `--shadow-clay-inset`), `14px` radius, clear violet focus ring (`0 0 0 3px rgba(107, 82, 214, 0.22)`).
- **Modals & Drawers**: centered elevated clay surface (`24px` radius) over soft dimmed warm-violet backdrop (`rgba(35, 29, 54, 0.28)`), Escape to close, focus trapped.
- **Icons**: Lucide icons exclusively (`strokeWidth={2}`), housed inside colorful pastel raised squircle icon tiles where appropriate. No emoji replacing UI icons.
- **Motion**: Framer Motion with gentle ease-out curves (`[0.22, 1, 0.36, 1]`), respecting `prefers-reduced-motion` and user setting in Appearance.

---

## 6. Responsive Desktop Behavior
- Target window sizes: `1100×700` minimum comfortable desktop size, `1280×800` default, scaling cleanly up to `1920×1080+` ultrawide.
- Grids use fluid CSS grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-4`) so cards never clip or trigger horizontal overflow.
- Sidebar auto-collapses smoothly when window width drops below `1024px` or when toggled manually.
- Optional **Quiet Warm** & **Soft Lavender** theme accents + font size scale (`Compact`, `Default`, `Large`) + `Reduced Motion` toggle in Settings → Appearance. All stay strictly faithful to the reference design language.
