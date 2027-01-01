# Phase 4.9 — Visual Design Specification & Agent Implementation Prompt

> **Status:** Completed
> **Interactive Reference Board:** [`docs/design/phase-4.9-final-design-board.html`](../design/phase-4.9-final-design-board.html)
> **Previous 5-Concept Archive:** [`docs/design/phase-4.9-visual-identities.html`](../design/phase-4.9-visual-identities.html)
> **Design Identity:** **„Wohnzimmer × Magnettafel“** — warm residential typography & calm surfaces paired with tactile, laminated TEACCH magnetic-board cards, dotted work canvases, and Nordic low-cognitive-load layouts.

---

## 1. Agent Execution Brief & Scope Rules

This document is both the **living visual design specification** for Plan E and a **self-contained implementation prompt** for a coding agent executing Phase 4.9 across `client/`.

### 1.1 Mission
Refactor the Plan E frontend (`client/`) from its ad-hoc Tailwind utility styling into a cohesive, warm, tactile, non-technical design system built on reusable primitives in `client/src/components/ui/`. Preserve **100% of existing domain logic, API contracts, WebSocket projections, DSGVO guarantees, and TEACCH accessibility invariants** while elevating visual clarity, tactile feedback, and layout discipline across every Admin, Wizard, Modal, and Read-Only Display screen.

### 1.2 Hard Engineering Constraints
1. **DDEV-Only Execution:** All `npm install`, `typecheck`, `build`, and `test` commands MUST run inside DDEV (`ddev exec ...`). Never run Node/npm on the host.
2. **100% Air-Gapped Fonts (No CDN Links in Production):** Do **not** load Google Fonts from `fonts.googleapis.com` in `client/index.html`. Bundle self-hosted WOFF2 font files (via `@fontsource-variable/fraunces`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource/ibm-plex-mono` or local `client/public/fonts/*.woff2` with `@font-face` declarations in `client/src/index.css`) so the app renders identically offline on an air-gapped residential LAN.
3. **Tailwind CSS v4 `@theme` + Semantic Tokens:** Define all color, typography, radius, border, and shadow tokens in `client/src/index.css` via Tailwind v4 `@theme` and CSS custom properties. Eliminate scattered hardcoded Tailwind slate/blue/indigo/amber colors in favor of semantic tokens and reusable UI components.
4. **Zero Broken Invariants:**
   - **Strict Staff vs. Client Colors & Shapes:** Staff = Emerald border + circular (`rounded-full`) portrait; Clients = Blue border + circular portrait; Due Clients (in Duty steps) = Teal border + circular portrait. Never randomize person colors; never add role/status/room badges to display person tiles.
   - **Square Geometry:** Person and Symbol tiles stay strictly `aspect-square`; text-only note cards stay `aspect-[2/1]` on read-only displays.
   - **Universal Delete Confirmation & Trashbin-Only Delete Icons:** Zero instant deletes anywhere — every destructive action routes through `<ConfirmDialog>`. Every delete or remove button across the entire app (including small corner remove buttons on `PersonTile`s, group delete buttons, and external card delete buttons) MUST use a **Trashbin icon (`<Trash2 />`)** and **never an `X` / `×`** (`✕` is strictly reserved for closing modals, popovers, or toasts).
   - **Zero-Scrollbar Displays:** `/display/:displayId` remains `fixed inset-0 h-dvh w-screen overflow-hidden` wrapped in `AutoFitContainer` with uniform `AdaptiveGroupCollection` scaling and centered 3-row group cards (`Staff` → `Activity + CloudRain + Alt` → `Clients`).
   - **Symbol Picker Layout Lock:** `SymbolPickerModal` keeps its **exact Phase 4.5 split-pane layout and interaction model** (toolbar, `248px` left category rail, `AlwaysVisibleScrollArea`, subcategory filter chips, 6-col default grid, note-card CTA, category link cards). Restyle tokens only—do not alter its layout structure.
   - **Anti-Clutter Rule:** No `border-l-4` stripe accents, no decorative pulsing dots, no pill-badge spam for static counts or metadata, and `font-variant-numeric: tabular-nums` on every clock, duration, and time field.

---

## 2. Visual Identity System („Wohnzimmer × Magnettafel“)

### 2.1 Multi-Layer Surface Architecture (From Magnettafel + Wohnzimmer Warmth)
Every screen relies on **distinct, readable surface elevation layers** rather than flat gray-on-white boxes. Workspaces and read-only displays sit on subtle dotted magnetic-board surfaces; primary containers sit on warm paper cards; TEACCH pictograms and portraits sit on crisp pure-white laminated tiles for maximum figure-ground contrast.

| Layer | Token | Hex | Pattern / Role | Where Used |
| :--- | :--- | :--- | :--- | :--- |
| **L0 — Canvas (Dotted)** | `--bg-canvas` / `--bg-canvas-dot` | `#F3EDE2` / `#DDD2C0` | `radial-gradient(var(--bg-canvas-dot) 1.25px, transparent 1.25px)` at `18px × 18px` | Page background across Admin, Wizard work areas, Modal live-preview pane, TV & Tablet read-only displays |
| **L0b — Quiet Canvas (Plain)** | `--bg-quiet` | `#F7F2E8` | Solid warm birch-linen (no dots) | Startseite (`/admin`) outer breathing space, quiet display sidebars, sub-menu framing |
| **L1 — Recessed Well / Rail** | `--bg-well` | `#EAE1D1` | Inset tray (`border: 1.5px solid #D7CCB7`) | Left vertical Client Pool rail in Activity DnD, recessed symbol trays, segmented-tab tracks, table/list headers |
| **L2 — Paper Surface (Card)** | `--bg-card` | `#FFFDF8` | Warm cream card + `1.5px solid #D9CEBC` + Magnettafel bottom lip | Main content cards, wizard containers, modals, group pinboard cards, sub-menu cards |
| **L3 — Laminated TEACCH Tile** | `--bg-tile` | `#FFFFFF` | Pure crisp white (`#FFFFFF`) for maximum pictogram/photo contrast | `PersonTile`, `SymbolTile`, `NoteTile`, active radio card inner emblem, text inputs |
| **L4 — Soft Semantic Tints** | `--tint-*` | See §2.2 | Gentle low-glare fills (`6–12%` perceptual tint) | Active states, Staff/Client drop bands, Info/Warning banners, active `RadioOptionCard` |

### 2.2 Color Palette Tokens

#### Brand & Warm Residential Accents
| Token | Hex | Hover / Deep | Soft Tint | Border | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--brand-petrol` | `#216778` | `#18505E` | `#E6F2F4` | `#9EC7D0` | Primary brand (matches `/client/public/plane.svg` tilted `e` tile), primary CTA buttons, active focus rings, active tabs |
| `--accent-honey` | `#CC7B18` | `#A9630E` | `#FDF3E3` | `#EBB96F` | Warm hero highlight ("Heute planen"), active `Bestimmter Zeitraum` radio card, `JETZT` display accent |
| `--accent-terracotta` | `#B85A3A` | `#944429` | `#FAEDE7` | `#E2B2A1` | Subtle residential greeting eyebrow, warm secondary emphasis |
| `--accent-endsday` | `#4F4698` | `#3D357C` | `#EFEEFA` | `#ABA5DE` | Exclusive to **„Beendet den Tag für Klienten“** mode card & active badge |

#### Ink & Neutrals (Warm Stone — Never Cold Slate)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--ink-primary` | `#23201B` | Primary headings, card titles, strong labels (WCAG AAA on `#FFFDF8` and `#FFFFFF`) |
| `--ink-secondary` | `#575046` | Body text, button hints, secondary labels (WCAG AA+ contrast `>= 6.8:1`) |
| `--ink-muted` | `#7A7164` | Captions, dividers (`-- ODER --`), timestamps, disabled hints (`>= 4.6:1`) |
| `--border-default` | `#D9CEBC` | Standard card, input, and tile borders |
| `--border-strong` | `#BFAF96` | Hover borders, Magnettafel bottom-lip shadow base (`--shadow-lip: #D4C8B3`), active input outlines |
| `--border-hairline` | `#E7DEC9` | Nordic hairline dividers between `ListActionRow` items and card sections |

#### Strict Semantic & TEACCH Domain Colors (Reserved — Never Repurposed)
| Domain Role | Primary | Deep / Lip | Soft Band Fill | Soft Border | Rule |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Staff (*Mitarbeiter*)** | `#187958` | `#105A41` | `#EAF6F1` | `#9ED4BF` | Exclusively Staff portraits, Staff drop bands, Staff tabs |
| **Client (*Klient*)** | `#2162A8` | `#184B82` | `#EAF2FB` | `#9EC1E8` | Exclusively Client portraits, Client drop bands, Client pools |
| **Due Client (*Fällig*)** | `#0F7B7F` | `#0A5C5F` | `#E6F5F5` | `#8FD0D2` | Exclusively Due Clients in Duty wizard steps |
| **Success / Done** | `#1E824C` | `#156339` | `#EBF7EF` | `#9DD6B4` | Published status, assigned checkmarks, save confirmations |
| **Warning / Partial Overlap** | `#B86D0B` | `#8E5306` | `#FEF5E4` | `#EBC27A` | Partial overlaps, unsaved drafts, missing template refs |
| **Danger / Delete / Blocked** | `#C53A34` | `#9B2823` | `#FCECEB` | `#E9A5A2` | Delete buttons, Trash Drop-Zone, „Weg“ / „Abwesend“ overlays |

#### Muted Low-Glare 7-Weekday Display Banner Palette (For Nordic Fokus-Fluss Displays)
Replaces harsh saturated Tailwind primaries (`bg-blue-700`, `bg-orange-600`, etc.) with calm, unmistakable, glare-free weekday tones that maintain `>= 7:1` contrast with `#FFFDF8` text on 24/7 wall TVs and bedroom tablets:

| Weekday | Token | Banner Fill | Subtle Lip / Border | Accent Pill BG |
| :--- | :--- | :--- | :--- | :--- |
| **Montag** | `--day-mon` | `#24557A` (Fjord Blue) | `#1B405D` | `#336991` |
| **Dienstag** | `--day-tue` | `#2B6A58` (Pine Green) | `#205143` | `#397E6A` |
| **Mittwoch** | `--day-wed` | `#B06A22` (Warm Ochre) | `#8B5218` | `#C47B30` |
| **Donnerstag** | `--day-thu` | `#63487C` (Heather Plum) | `#4B365F` | `#775A93` |
| **Freitag** | `--day-fri` | `#9E443B` (Brick Terracotta) | `#7B332C` | `#B5554B` |
| **Samstag** | `--day-sat` | `#2A6D75` (Deep Petrol) | `#1F545A` | `#38828B` |
| **Sonntag** | `--day-sun` | `#7A5E42` (Warm Walnut) | `#5E4731` | `#917253` |

### 2.3 Typography System (From Wohnzimmer & Tagebuch)
Self-hosted in `client/` (bundled WOFF2 — zero network requests):
- **Display / Editorial Headings:** `'Fraunces', Georgia, serif` (variable `opsz` & `SOFT` 40–60, weights `500`, `600`, `700`) — used sparingly for the Startseite greeting, page titles (`h1`), Hero CTA heading, Display weekday & `JETZT` headings, and Modal titles. Never used for dense labels or small metadata.
- **UI / Body / TEACCH Card Labels:** `'Plus Jakarta Sans', system-ui, sans-serif` (weights `400`, `500`, `600`, `700`, `800`) — high x-height, friendly open apertures, clear legibility for both staff on tablets and clients reading pictograms.
- **Tabular Numerals / Times / Slots:** `'IBM Plex Mono', ui-monospace, monospace` (weights `500`, `600`) with `font-variant-numeric: tabular-nums` — used for all time ranges (`14:00–16:00`), digital wall clocks, timeline ruler ticks (`:00`, `:15`, `:30`, `:45`), and durations (`+45 Min.`).

| Scale Role | Font | Size | Weight | Line-Height | Tracking |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-hero` | Fraunces | `clamp(1.75rem, 2.6vw, 2.25rem)` | `600` | `1.15` | `-0.02em` |
| `page-title` | Fraunces | `1.5rem` (`24px`) | `600` | `1.2` | `-0.015em` |
| `card-title` | Fraunces | `1.1875rem` (`19px`) | `600` | `1.25` | `-0.01em` |
| `section-label` | Plus Jakarta Sans | `0.75rem` (`12px`) | `700` | `1.2` | `+0.08em` (`uppercase`) |
| `body-default` | Plus Jakarta Sans | `0.9375rem` (`15px`) | `500` | `1.45` | `0` |
| `hint-text` | Plus Jakarta Sans | `0.84375rem` (`13.5px`) | `500` | `1.4` | `0` |
| `time-badge` | IBM Plex Mono | `0.8125rem` (`13px`) | `600` | `1.1` | `-0.01em` (`tabular-nums`) |

### 2.4 Tactile Geometry, Borders & Magnettafel Shadows
The tactile feel comes from **Magnettafel-Werkstatt**: cards and buttons look like physical laminated board pieces with a crisp border and a subtle solid bottom lip (`0 3px 0` / `0 2px 0`) instead of blurry SaaS drop shadows.

- **Border Radii:**
  - `--radius-card`: `18px` (major cards, modals, hero card, pinboard group cards)
  - `--radius-control`: `12px` (buttons, inputs, radio option cards, segmented controls)
  - `--radius-tile`: `12px` (square `PersonTile` & `SymbolTile` outer frames; inner circular portraits stay `9999px`)
  - `--radius-chip`: `9px` (compact time tags, quick-duration buttons, filter chips — intentionally squared-soft, avoiding generic pill spam)
- **Borders:** `1.5px solid var(--border-default)` for cards & secondary buttons; `2px solid` for semantic TEACCH tiles (`PersonTile`, `SymbolTile`) and active `RadioOptionCard`.
- **Laminated Tactile Shadows:**
  - `--shadow-card`: `0 3px 0 #D4C8B3, 0 8px 20px -12px rgba(35, 32, 27, 0.14)`
  - `--shadow-tile`: `0 2px 0 #D4C8B3`
  - `--shadow-btn-petrol`: `0 3px 0 #14434F`
  - `--shadow-btn-honey`: `0 3px 0 #94550A`
  - `--shadow-btn-secondary`: `0 2px 0 #CFC2AB`
  - `--shadow-btn-danger`: `0 3px 0 #8E2420`
  - `--shadow-modal`: `0 24px 60px -16px rgba(35, 32, 27, 0.28), 0 4px 0 #C7B9A2`
  - **Active Press State:** Interactive buttons & draggable tiles shift `transform: translateY(1.5px)` with a `1px` lip shadow on `:active`, giving crisp physical feedback on iPads without sluggish transitions (`transition: transform 90ms ease, background-color 140ms ease, border-color 140ms ease`).

---

## 3. Reusable UI Component System (`client/src/components/ui/`)

Implement all primitives in `client/src/components/ui/` (re-exported from `client/src/components/ui/index.ts`) and migrate every page/modal to compose them rather than repeating ad-hoc Tailwind classes.

### 3.1 `<Button>` (`ui/Button.tsx`)
All interactive buttons obey a minimum touch target of `44px × 44px` (`min-h-[44px]`).

| Variant | Visual Spec | Typical Use |
| :--- | :--- | :--- |
| `primary` | Petrol `#216778` fill, `#FFFDF8` bold text, `1.5px solid #18505E`, `--shadow-btn-petrol` | Primary saves, *Weiter*, *Veröffentlichen*, *Speichern & zurück* |
| `warm` | Honey `#CC7B18` fill, `#FFFDF8` bold text, `1.5px solid #A9630E`, `--shadow-btn-honey` | High-priority daily hero CTA (*Heute planen* / *Tagesplan anpassen*) |
| `secondary` | Warm paper `#FFFDF8` fill, `--ink-primary` text, `1.5px solid #CFC2AB`, `--shadow-btn-secondary` | Back buttons, *Abbrechen*, *Vorschau*, secondary actions |
| `ghost` | Transparent fill, `--ink-secondary` text, hover `#EDE5D7` (no bottom lip) | Header utility links, subtle close/clear triggers, inline expanders |
| `danger` | Danger `#C53A34` fill, `#FFFDF8` text, `--shadow-btn-danger` (or `danger-soft`: `#FCECEB` fill, `#9B2823` text, `#E9A5A2` border for card-external delete buttons) | Confirm delete CTA (`danger`) & external card delete triggers (`danger-soft`); **always paired with a Trashbin icon (`<Trash2 />`), never `X`** |
| `dashed` | Transparent / `#FAF6EE` fill, `2px dashed #BFB29A`, hover `--brand-petrol` border & `--tint-petrol` fill | *+ Neue Gruppe*, *+ Besonderer Termin*, *+ Eigenes Symbol*, *+ Hinzufügen* |

- **Sizes:** `sm` (`min-h-[40px] px-3.5 text-sm`), `md` (`min-h-[44px] px-4.5 text-[15px]`, default), `lg` (`min-h-[52px] px-6 text-base`).
- **Props:** `variant`, `size`, `iconLeft`, `iconRight`, `fullWidth`, `loading`, `disabled`.
- **Icon Rule:** Every destructive delete or tile-remove button MUST render `<Trash2 />` (Trashbin). Never use `<X />` or `×` for deletion or removal (`<X />` is reserved strictly for closing non-destructive overlays/modals/toasts).

### 3.2 `<Card>` Composition Model (`ui/Card.tsx`)
Use a strict, predictable **Card → Header → Subheader → Content → Footer** slot anatomy everywhere cards appear (Startseite Hero, Sub-menu sections, Wizard step cards, Template editor panels, People cards, Summary review cards).

```tsx
<Card variant="paper" | "well" | "hero" | "dashed" | "interactive">
  <CardHeader
    kicker="OPTIONAL UPPERCASE EYEBROW"
    title="Fraunces Card Heading"
    icon={<Icon />}
    action={<Button size="sm" variant="secondary">Ändern</Button>}
  />
  <CardSubheader>
    Ein kurzer, ruhiger Hinweistext in einer Zeile (keine überladenen Zählerketten).
  </CardSubheader>
  <CardContent padding="md" | "sm" | "none">
    {/* Primary body */}
  </CardContent>
  <CardFooter align="between" | "end">
    {/* Action bar */}
  </CardFooter>
</Card>
```

- **`Card` variants:**
  - `paper` (default): `bg-[var(--bg-card)] border-[1.5px] border-[var(--border-default)] rounded-[18px] shadow-[var(--shadow-card)]`.
  - `hero`: Warm cream `#FFFDF8` with subtle top-surface highlight (`border-[2px] border-[var(--accent-honey)]` or `--brand-petrol` when published) + prominent `--shadow-card`.
  - `well`: Recessed `bg-[var(--bg-well)] border-[1.5px] border-[#D7CCB7] rounded-[16px]` (no bottom lip shadow).
  - `interactive`: `paper` + hover border `--brand-petrol`, subtle `-translate-y-[1px]`, active press state, full keyboard focus ring.
- **`CardHeader`:** Flex row with optional `40px` soft-tinted rounded-square icon tile (`rounded-[11px]`), `kicker` (`section-label` in `--ink-muted` or `--accent-terracotta`), `title` (`Fraunces` `19px`–`21px`), and trailing `action` slot.
- **`CardSubheader`:** Optional calm hint strip directly under `CardHeader` (either subtle `#FAF5EB` band with hairline bottom border or plain `hint-text` paragraph depending on `bordered?: boolean`). **Rule:** Keep to 1–2 concise sentences explaining *what you can do here*—never dump raw DB counters unless directly needed for an active task.
- **`CardContent`:** Clean internal rhythm (`p-5` default, `p-4` compact, `p-0` for edge-to-edge lists).
- **`CardFooter`:** Hairline top border (`border-t border-[var(--border-hairline)]`), soft warm background `#FAF6EE`, rounded bottom corners, hosting action buttons (`min-h-[44px]`).

### 3.3 `<ListActionRow>` (`ui/ListActionRow.tsx`)
Adopted from **Nordic Fokus-Fluss** for Startseite secondary navigation, sub-menus, and expandable template lists.
- **Anatomy:** Full-width interactive `<button>` or `<Link>` (`min-h-[68px] px-5 py-4`) arranged inside a hairline-divided `<Card variant="paper" padding="none">` or standalone stacked rows.
  - Left: `44px × 44px` warm stone/tinted icon badge (`rounded-[12px]`, crisp stroke Lucide icon — no loud rainbow `border-4` boxes).
  - Middle: Bold `Plus Jakarta Sans` `16px` title (`--ink-primary`) + **one concise, useful hint line** (`13.5px`, `--ink-secondary`) explaining the action's purpose (e.g., *„Team, Klienten, Abwesenheiten und feste Dienste pflegen“*).
  - Right: Subtle right chevron (`ChevronRight`) that nudges `+2px` on hover (plus optional quiet status indicator only when actionable, e.g., an amber unresolved-template dot).

### 3.4 `<RadioOptionCard>` & `<OrDivider>` (`ui/RadioOptionCard.tsx`)
Preserves the exact clarity of the user's screenshot for binary/exclusive mode choices (especially **Special Appointment Mode**):
- **`RadioOptionCard`:** Full-width `<label>` (`min-h-[68px] rounded-[14px] border-2 px-4 py-3.5 flex items-start gap-3.5 cursor-pointer transition-all`):
  - **Radio indicator:** Custom `22px` circle (unselected: `2px solid #A89E8E` on `#FFFFFF`; selected: accent border + centered `11px` solid accent dot).
  - **Icon:** Crisp `20px` Lucide icon aligned with title (`Clock` for timeframe, `LogOut` for ends-day).
  - **Text stack:** Bold `15.5px` title (`--ink-primary`) + parenthesized muted helper line (`13.5px`, `--ink-secondary`).
  - **Tones:**
    - `tone="amber"` (active): `border-[#CC7B18] bg-[#FFF8EB] shadow-[0_2px_0_#E6BE80]`
    - `tone="indigo"` (active): `border-[#4F4698] bg-[#F3F2FC] shadow-[0_2px_0_#B8B2E3]`
    - `inactive`: `border-[var(--border-default)] bg-[#FAF7F1] hover:border-[#BFAF96]`
- **`OrDivider`:** Horizontal hairline (`1px solid var(--border-hairline)`) with centered uppercase `-- ODER --` label (`11.5px`, `font-bold`, `tracking-[0.12em]`, `--ink-muted`) on transparent/card backdrop.

### 3.5 `<ModalShell>` & `<ConfirmDialog>` (`ui/ModalShell.tsx`, `ui/ConfirmDialog.tsx`)
- **`ModalShell`:**
  - Backdrop: `bg-[#23201B]/45 backdrop-blur-[3px]` with body scroll-lock.
  - Surface: `bg-[var(--bg-card)] border-[1.5px] border-[var(--border-strong)] rounded-[22px] shadow-[var(--shadow-modal)]`.
  - Sizes: `sm` (`max-w-md` for ConfirmDialog), `md` (`max-w-2xl`), `lg` (`max-w-4xl` for 2-col Card-Builder & PersonDetail), `xl` (`max-w-[1060px]` for Display Preview / Picker).
  - Standard structure: Pinned `ModalHeader` (Fraunces title + optional subtitle + `44px` close `✕` button), scrollable body (`AlwaysVisibleScrollArea` when needed), pinned `ModalFooter` (`Abbrechen` left/secondary, primary CTA right).
  - Supports **2-Column Builder Variant** (`splitPreview`): left column (`320px–360px` on `md+`) sits on **L0 Dotted Canvas** (`--bg-canvas`) displaying a live physical wall-card preview; right column (`flex-1`) sits on L2 Paper (`--bg-card`) with structured form fields.
- **`ConfirmDialog`:** Standardized universal delete / discard-changes confirmation modal (`ModalShell size="sm"`): warm danger/warning icon tile, Fraunces heading, clear plain-German consequence sentence naming the exact target item, `Abbrechen` (`secondary`) + destructive action (`danger`).

### 3.6 Form Controls, Navigation & Feedback Primitives
- **`FormField` (`ui/FormField.tsx`):** Label (`13.5px` bold `--ink-primary`) + optional right hint + input slot + inline validation message. Inputs (`TextInput`, `TimeInput`, `SelectField`) share `min-h-[44px] bg-[#FFFFFF] border-[1.5px] border-[var(--border-default)] rounded-[11px] px-3.5 focus:border-[var(--brand-petrol)] focus:ring-2 focus:ring-[var(--brand-petrol)]/20`. `TimeInput` enforces `font-mono tabular-nums text-[15px]`.
- **`SegmentedTabs` (`ui/SegmentedTabs.tsx`):** Sits on an L1 recessed well (`bg-[var(--bg-well)] p-1 rounded-[13px] border border-[#D7CCB7]`); active tab pops up as an L2 crisp paper card (`bg-[#FFFDF8] text-[var(--ink-primary)] shadow-[0_2px_0_#CFC2AB]`), `min-h-[44px]` per segment. Used on People pages (*Stammteam / Nachbargruppe / Besuch*), Template Editor (*Tagesverlauf / Ganztags-Infos & Dienste / Ansichten*), and `+` Quick-Add Popovers.
- **`NoticeBanner` (`ui/NoticeBanner.tsx`):** Calm rounded notice (`rounded-[13px] border-[1.5px] px-4 py-3 flex items-center gap-3`) with `tone="info" | "warning" | "danger" | "success"`. Never uses `border-l-4` stripes; uses full soft perimeter border + tint.
- **`FloatingToast` (`ui/FloatingToast.tsx`):** Bottom-centered tactile dark warm charcoal pill-card (`#23201B` with `#FFFDF8` text, optional action button & `✕`) for non-blocking feedback (e.g., `< 15 min` timeline hint, saved draft feedback).

### 3.7 TEACCH Domain Tiles (`PersonTile` & `SymbolTile` / `NoteTile`)
Upgrade `PersonAvatar.tsx` and `SquareSymbolCard.tsx` to carry the Magnettafel laminated aesthetic without breaking any existing size/scaling contracts:
- **`PersonTile` (`PersonAvatar`):**
  - Outer frame: `aspect-square rounded-[12px] bg-[#FFFFFF] border-2` with strict role border (`#187958` Staff, `#2162A8` Client, `#0F7B7F` Due Client) + laminated bottom lip (`0 2px 0` in the role's subtle shade on interactive wizard cards; clean crisp shadow on read-only displays).
  - Portrait: Full-bleed circular (`rounded-full`) centered portrait/initials.
  - Name overlay: High-contrast edge-to-edge bottom banderole (`inset-x-0 bottom-0`, `bg-[#FFFFFF]`, thick `border-t-2` matching the card's outer role border color, no bottom border so it merges directly into the card's bottom border) layered cleanly over the portrait inside a clipped inner frame with `FittedCardLabel` hyphenation (`max 2 lines`) — zero cut-off rounded pills.
  - Interactive overlays (Wizard/Admin only — never on Displays):
    - Assigned check badge (top-left, `#1E824C` solid circle with white check)
    - Remove/delete corner trigger on assigned tiles (top-right, soft danger rounded-square with **Trashbin `<Trash2 />` icon — never `X`**)
    - Partial appointment notice badge (compact warm amber `IBM Plex Mono` time range pill `14:45–15:15` showing start and end time)
    - Full-slot „Verplant“ / „Weg“ overlay (translucent warm wash over portrait with legible time + label chip)
- **`SymbolTile` (`SquareSymbolCard`):**
  - Outer frame: `aspect-square rounded-[12px] bg-[#FFFFFF] border-[1.5px] border-[#D9CEBC]` with laminated lip (`0 2px 0 #D4C8B3`), square inner pictogram container filling maximum area, bottom `FittedCardLabel` (hidden & image enlarged when `showCardLabels === false` on displays).
- **`NoteTile`:** Pure text-only note card (`kind === 'note'`) with subtle warm paper tint `#FFF9EC` and soft ochre border `#E4C796`; compact square in Wizard, double-width `aspect-[2/1]` on Read-Only Displays.

---
## 4. Core Screen Specifications (The 5 Primary Screens)

### 4.1 Startseite (`/admin` — `AdminDashboard.tsx`)
**Blend:** **Nordic Fokus-Fluss** single-axis calm layout + **Wohnzimmer** warm greeting & Fraunces typography + **Magnettafel** hero card & tactile buttons.

#### Layout & Visual Hierarchy
1. **Top Brand Strip (`AdminHeader`):** Compact `64px` bar on `--bg-card` with bottom hairline (`--border-hairline`). Left: official Plan E logo (`/plane.svg` — dark brush *Plan* + tilted `#216778` `e` tile). Right: quiet current weekday + date in `IBM Plex Mono` (`Dienstag, 12. Mai`) — no redundant chrome or decorative badges.
2. **Centered Single-Axis Column (`max-w-[780px] mx-auto px-5 py-8 sm:py-10`):** Rests on calm dotted birch-linen canvas (`--bg-canvas`) with generous breathing room so the eye goes straight to today's primary task.
3. **Warm Residential Greeting Block (Wohnzimmer):**
   - Eyebrow (`section-label` in `--accent-terracotta`): `WOHNGRUPPE · HEUTE` (or localized weekday).
   - Fraunces `display-hero` greeting: *„Guten Morgen“* / *„Guten Tag“* (time-of-day aware) paired with a short calm status line (e.g., *„Für heute ist noch kein Tagesplan veröffentlicht.“* or *„Der heutige Tagesplan läuft auf den Displays.“*).
4. **Prominent Primary Hero Card (`<Card variant="hero">` — Magnettafel tactile surface):**
   - **No Step Trail!** Explicitly **remove** `"1. Anwesenheit → 2. Termine → 3. Angebote → 4. Dienste → 5. Ausspielen"`.
   - **Unplanned State (`todayPlan === null`):**
     - `CardHeader`: Kicker `TÄGLICHE PLANUNG`, Fraunces title `Heute planen`, leading warm Honey icon tile (`CalendarPlus`).
     - `CardSubheader` (plain hint text, no border box): *„Tagesablauf wählen, Anwesenheit festlegen und Angebote für heute auf alle Displays ausspielen.“*
     - `CardFooter`: Prominent full-width or right-aligned `<Button variant="warm" size="lg">Jetzt planen →</Button>` (with subtle helper note underneath only if an unfinished draft exists: *„Entwurf von heute vorhanden — du kannst nahtlos weitermachen.“*).
   - **Published State (`todayPlan !== null`):**
     - `CardHeader`: Kicker `HEUTE AKTIV`, Fraunces title `Tagesplan für heute bearbeiten`, leading Petrol/Emerald icon tile (`CheckCircle2`).
     - `CardSubheader`: Concise hint text *„Öffnet die Tagesübersicht zum schnellen Ändern einzelner Punkte oder für eine Display-Vorschau.“* (Optional single calm info line naming the active template, e.g., *Vorlage: Basis-Tagesplan* — no noisy metadata pill clusters).
     - `CardFooter`: Primary `<Button variant="primary" size="lg">Übersicht öffnen & anpassen →</Button>` + secondary quiet `<Button variant="danger-soft" size="md">Heutigen Plan zurücksetzen</Button>` (guarded by `<ConfirmDialog>`).
   - **Active Phase 5 Override Strip (only rendered when overrides exist):** Single calm `<NoticeBanner tone="warning">` directly under the Hero Card linking to `/admin/displays` (*„Manuelle Display-Anpassung aktiv — beim erneuten Ausspielen wird sie zurückgesetzt.“*).
5. **Secondary Management Section (`<Card variant="paper" padding="none">` with Nordic `<ListActionRow>` items):**
   - Subtle section eyebrow above the card: `EINRICHTEN & VERWALTEN` (with right-aligned muted hint *„Nicht Teil der täglichen Planung“*).
   - **No overloaded count lists!** Explicitly **remove** `"5 Mitarbeiter · 8 Klienten · 3 Dienste · Urlaube & Serientermine"` and similar multi-counter strings.
   - **Row 1 → `/admin/people-duties`:**
     - Title: `Personen & Dienste`
     - Concise Useful Hint: *„Mitarbeiter, Klienten, Urlaube, Serientermine und feste Dienste pflegen.“*
   - **Row 2 → `/admin/system` (guarded by `AdminAreaGuard` confirmation modal):**
     - Title: `Administratorbereich`
     - Concise Useful Hint: *„Nur für Technik / Leitung (nicht für den Alltag): Tagesabläufe, Symbolbibliotheken und Plan-Displays einrichten.“*
     - Clicking opens a confirmation modal explaining that this setup area is not needed during normal daily operations (also enforced on direct navigation to `/admin/system`, `/admin/libraries`, `/admin/templates`, and `/admin/displays`).

---

### 4.2 Besonderer Termin Modal (`SpecialAppointmentModal` in `PlanningWizardPage.tsx`)
**Blend:** **Magnettafel-Werkstatt** 2-column Card-Builder + **exact existing stacked `RadioOptionCard` mode selector with `-- ODER --` divider**.

#### Layout (`<ModalShell size="lg" splitPreview>`)
- **Desktop / Tablet Landscape (`md+`):** Two columns inside the modal body:
  - **Left Pane (`w-[310px] lg:w-[340px] shrink-0`, L0 Dotted Canvas `#F3EDE2`, right hairline border):**
    - Section label: `VORSCHAU AUF DEM PLAN`.
    - Live laminated wall-card mockup showing how the appointment will actually look on the display:
      - Selected `SymbolTile` — or a one-time `NoteTile` chosen via `SymbolPickerModal` when no pictogram fits (or inviting dashed placeholder *„Symbol oder Notiz wählen“* with `+` icon). Clicking either the preview tile or the button below opens `SymbolPickerModal`.
      - Live time badge in `IBM Plex Mono` (`14:00–14:45` or `Ab 15:00 · Tag beendet` in Indigo tint when `endsDay === true`).
      - Mini circular portraits of currently selected clients (`border-[#2162A8]`).
    - Directly below the live preview card: `<Button variant="secondary" fullWidth>` **„Symbol / Notiz wählen“** + concise hint *„Öffnet die Symbolauswahl (inkl. einmaliger Text-Notizkarte).“*
  - **Right Pane (`flex-1`, L2 Paper `#FFFDF8`, scrollable via `AlwaysVisibleScrollArea`):**
    - **No `Bezeichnung` text input!** The appointment label always comes directly from the selected symbol (or from a one-time text note card selected in `SymbolPickerModal`), keeping the form fast, visual-first, and clutter-free.
    1. **Art des Termins (Exact Screenshot Pattern via `<RadioOptionCard>` + `<OrDivider>`):**
       - **Option 1 (`tone="amber"`, active by default):** Radio + `<Clock />` + **Bestimmter Zeitraum** + `(Klient ist für diesen Zeitraum mit dem Termin beschäftigt und kommt danach wieder zurück)`
       - **`<OrDivider label="-- ODER --" />`**
       - **Option 2 (`tone="indigo"`):** Radio + `<LogOut />` + **Beendet den Tag für Klienten** + `(Klient ist ab diesem Zeitpunkt weg und wird ab dann nicht mehr im Tagesverlauf eingeplant)`
    2. **Uhrzeit & Dauer (Contextual to Mode):**
       - When **Bestimmter Zeitraum**: Side-by-side native `<TimeInput step={300}>` for **Beginn** (required) & **Ende** (optional) + quick-duration Magnettafel chips (`+30 Min.`, `+45 Min.`, `+1:00 h`, `+1:30 h`) in `IBM Plex Mono`.
       - When **Beendet den Tag für Klienten**: Single prominent `<TimeInput step={300}>` for **Ab Uhrzeit** + concise indigo hint explaining that the client is automatically hidden on displays and marked *„Weg“* in subsequent activity slots from this time onward.
    3. **Betroffene Klienten:** Compact responsive grid (`grid-cols-3 sm:grid-cols-4`) of square `PersonTile` buttons (`border-[#2162A8]` + emerald checkmark badge top-left when selected; gently desaturated `opacity-55` when unselected) with clear selection count in the field label (`Klienten (2 ausgewählt)`).
    4. **Wiederholung (Optional):** Clean single toggle card (`Als Serientermin speichern`) that expands smoothly to show `Täglich` vs. `Wöchentlich` + 7 tactile weekday buttons (`Mo`–`So`).
- **Narrow Portrait (`< md`):** Stacks cleanly into 1 column with a compact horizontal preview strip at the top (symbol button + live preview summary) followed by the exact same form stack.
- **Unsaved-Changes Guard & Footer:** Pinned `ModalFooter` with `Abbrechen` (`secondary`) on left and `Termin speichern` (`primary`) on right; clicking outside, Escape, or `Abbrechen` with dirty state triggers `<ConfirmDialog>` (*„Ungespeicherte Änderungen verwerfen?“*).

---

### 4.3 Aktivitäts-Zuordnung (`Activity` DnD Wizard Step)
**Blend:** **Magnettafel-Werkstatt** Left Vertical Magnetic Client Rail + Right Responsive Pinboard Group Grid, preserving the **dynamic floating bottom Trash Drop-Zone** (visible *only* while dragging an assigned person or symbol) and defining complete, rock-solid **overflow behavior**.

#### Two-Pane Workspace Layout (`md+` Tablet Landscape & Desktop — Strictly Zero Scrollbars on DnD Pools)
Because touch/tablet drag-and-drop conflicts directly with scrollable containers (touching a tile to scroll hijacks drag gestures and makes dragging across scroll boundaries error-prone), **neither the Client Pool nor the Group Pool uses scrollbars (`overflow: hidden`)**. The step fills the available viewport height cleanly below `AdminHeader` + `WizardStepInfoBar` (`calc(100dvh - headerHeight - footerHeight)`):

- **Left Pane — Vertical Magnetic Client Pool Rail (`L1 Recessed Well`, `#EAE1D1`, zero scrollbar):**
  - Pinned Rail Header: Title `Klienten` + single compact status counter (`3 offen` in `--brand-petrol` when unassigned clients remain, or `Alle geplant` in `--success` when `0` remain).
  - Adaptive Zero-Scroll Grid: Automatically adapts column density and tile size so **all** clients remain simultaneously visible without scrolling:
    - `1–8 clients`: `2` columns (`w-[216px]`, generous `76–82px` square tiles)
    - `9–15 clients`: `3` columns (`w-[248px]`, crisp `64–68px` square tiles)
    - `16+ clients`: `3` columns (`58–62px` tiles) + crisp bottom touch pagination (`◀ Seite 1 / 2 ▶`, `min-h-[44px]`, unassigned clients always sorted onto Page 1 first) — **never a scrollbar**.
  - Tile states: Assigned clients keep top-left emerald checkmark + soft dim (`opacity-60`, still draggable for multi-group assignment); full-slot/ends-day blocked clients display `Verplant`/`Weg` overlay and sort cleanly to the end; partial overlaps display the compact amber bottom time pill (`14:15`).
  - Drop-back target: Dragging an assigned client from any group back onto the Client Rail highlights the rail in soft blue (`--tint-client`, dashed `#2162A8` ring) and removes them on drop.

- **Right Pane — Magnetic Pinboard Group Grid (`flex-1`, L0 Dotted Canvas `#F3EDE2`, zero scrollbar):**
  - Renders activity groups in a responsive **Pinboard Grid** (`grid-cols-1 xl:grid-cols-2`, `items-start`, `gap-5 p-5`) with generous outer padding so out-of-flow corner delete buttons never clip.
  - **Each Group Card (`<Card variant="paper">` — Exact Aligned 2-Row Magnettafel Layout):**
    Clean rounded warm paper card (`#FFFDF8`, `rounded-[18px]`, `p-3.5`, laminated bottom lip) with **no noisy header bar**, **no green box around staff**, and **strict horizontal optical alignment across both rows**:
    - **Shared Horizontal Grid Alignment (`12px` inner gutter on BOTH rows):**
      - Top Row (`px-3`, `12px`) and Bottom Blue Client Well (`p-3`, `12px`) use the **exact same horizontal inset** so the left edge of Staff Tile 1 aligns **pixel-for-pixel** with Client Tile 1 below it, and the right edge of the last Activity tile aligns **pixel-for-pixel** with the inner right edge of the Client Well.
      - Pool Client tiles, group Staff tiles, group Client tiles, Activity symbol tiles (primary & rain alternative), and `+` quick-assign tiles all share one uniform `92px × 92px` square geometry (`PersonAvatar size="sm"` with `78px` circular portrait and tight `18px` bottom name banderole; partial-overlap appointment time pills render inside the client tile).
    - **Out-of-Flow Group Delete Button (Trashbin `<Trash2 />` — Never `X`):**
      - Mounted **outside the card's internal content flow** as a tactile laminated corner button overlapping the outer top-right corner of the card (`position: absolute; top: -11px; right: -11px; z-10`, `34px × 34px` with `44px` touch hit-area, soft-danger `#FFFDF8` fill, `#E4A19D` border, `<Trash2 />` icon turning solid `#C53A34` on hover/active).
      - Keeps the card's internal layout 100% undistorted (no right-padding push on the Rain-Alternative tile!) while remaining unmistakably bound to the whole group card and separated from individual tiles (`<ConfirmDialog>` if modified, immediate if empty/untouched).
    - **Row 1 (Top Row — `flex flex-wrap items-center justify-between gap-3 px-3`):**
      - **Left Cluster (Staff — directly on warm paper, no green box):** Assigned emerald-bordered square `PersonTile`s (each with top-right **Trashbin `<Trash2 />`** remove button) + inline dashed square `+` quick-add tile.
      - **Right Cluster (Activity + optional Rain Alternative):** Primary square `SymbolTile` + circular warm-stone `<CloudRain />` connector badge (`32px`, `#EAE2D3`) + secondary square `SymbolTile` (Regen-Alternative, or dashed `+ Regen-Alt.` tile).
    - **Row 2 (Bottom Row — Full-Width Soft Blue Client Well):**
      - Full-width rounded sky-blue inset strip (`bg-[#EAF3FD] border border-[#D8E8FA] rounded-[14px] p-3 flex flex-wrap items-center gap-2.5`).
      - Holds blue-bordered square Client `PersonTile`s (each with top-right **Trashbin `<Trash2 />`** remove button, and partial-overlap times rendered as a crisp amber `IBM Plex Mono` bottom-edge pill `14:15`) + trailing dashed square `+` quick-add tile.
    - **Unified Card Drop Target:** Dragging a Staff or Client tile anywhere over the group card highlights the whole card border (`--brand-petrol`) AND tints the exact target zone (soft emerald halo around the top-left Staff area for employees; deepened sky-blue ring on the bottom Client Well for clients).
  - **Trailing `+ Neue Gruppe` Card:** Sits as the last item on the final pinboard page (`<Card variant="dashed">`, `min-h-[196px]`), functioning both as a click-to-create button and a drop target.

#### Dynamic Trash Drop-Zone (Preserved — Never Permanently Visible)
- **Hidden at rest** — zero permanent screen real estate lost in the left rail or bottom bar.
- **Appears immediately when dragging** an *already-assigned* Staff tile, Client tile, or Activity Symbol: floats centered above the Wizard bottom navigation bar (`fixed bottom-[76px] left-1/2 -translate-x-1/2 z-40`), styled as a tactile Magnettafel danger drop pad (`bg-[#FCECEB] border-2 border-dashed border-[#C53A34] rounded-[16px] px-7 py-3.5 shadow-[0_6px_24px_rgba(197,58,52,0.22)]`) with a prominent **Trashbin (`<Trash2 />`)** icon, expanding and inverting to solid `#C53A34` with white text when hovered (`isOver`).

#### Explicit Zero-Scrollbar Overflow Behavior (3 Independent Levels)
No drag-and-drop pool may ever display a scrollbar. Overflow across all 3 zones is solved cleanly with **adaptive density + touch-friendly pagination (with drag-hover auto-flip)**:

| Overflow Zone | Desktop & Tablet Landscape (`md+`, `>= 768px`) | Narrow / Portrait Viewport (`< md`) |
| :--- | :--- | :--- |
| **1. Client Pool Overflow** (e.g. 10–20+ clients) | **Zero scrollbar (`overflow: hidden`).** Automatically steps from 2 columns (`1–8` clients, `76–82px` tiles) to **3 compact columns** (`9–15` clients, `64px` tiles, rail widens smoothly from `216px` → `248px`) so all clients stay simultaneously visible on screen. Only beyond `15–18` clients (if vertical viewport height is tight) does a pinned bottom **Touch Page Bar (`◀ 1 / 2 ▶`, `min-h-[44px]`)** appear, keeping unassigned clients prioritized on Page 1. | Collapses into a **pinned multi-row auto-wrapping top tray** (`flex-wrap` / 5–6 compact `58px` tiles per row — **zero horizontal scrollbar!**), with a compact `◀ 1 / 2 ▶` toggle only if `> 12` clients. |
| **2. Group Pool Overflow** (e.g. 5–10 groups) | **Zero scrollbar (`overflow: hidden`).** Up to 4 normal groups (2×2) fit simultaneously on one page with zero controls. Whenever groups exceed the visible pinboard area, a tactile **Pinboard Page Bar** appears pinned at the bottom of the pinboard (`◀ Seite 1 / 2 ▶` + direct page buttons `Seite 1`, `Seite 2` + quick `+ Neue Gruppe` drop button, all `min-h-[44px]`). **Drag-Hover Auto-Flip:** Holding a dragged tile over another page button for `450ms` automatically flips to that page so clients/staff/symbols can be dropped onto any group on any page without scrolling! | Single-column paginated pinboard stack (`1–2` groups per page depending on height) with the same large `◀ Seite 1 / 2 ▶` touch pagination bar and drag-hover page flip — **zero scrollbars**. |
| **3. Within-Group Overflow** (e.g. 4 staff or 8 clients in 1 group) | Group cards use **`height: auto` (natural vertical expansion)** — **never** clip or put scrollbars inside a card! **Top Row:** Left Staff tiles (`flex-wrap`) and Right Activity + Rain Alt cluster (`shrink-0`) align cleanly on the shared `12px` inner gutter; if 3+ staff fill the row, Staff wraps cleanly or the Activity cluster steps onto its own aligned line above the blue Client Well. **Bottom Row (Soft Blue Client Well):** Auto-wrapping tile row (`flex-wrap gap-2.5`) wraps naturally into 2nd/3rd rows; if a tall 8-client group consumes more vertical space, the pinboard paginator simply places fewer groups on that page (e.g., 3 on Page 1, remaining on Page 2) so nothing ever overflows or triggers a scrollbar. | Same natural vertical growth (`height: auto`), exact `12px` horizontal alignment, zero inner scrollbars. |

- **Unassigned Staff Warning:** Rendered cleanly as a calm inline `<NoticeBanner tone="warning">` pinned directly above the Wizard footer (only when `> 0` present staff have no group), never obstructing group cards.

---

### 4.4 Symbol Picker (`SymbolPickerModal.tsx`) — Layout Preserved 100%
**Explicit User Decision:** Keep the **exact Phase 4.5 split-pane layout, geometry, and interaction model** already in `client/src/components/SymbolPickerModal.tsx`. **Do not** change its structure into a bottom sheet, drawer, tabbed dialog, or horizontal-only browser.

#### Allowed Changes (Token & Surface Harmonization Only)
Apply the „Wohnzimmer × Magnettafel“ visual tokens strictly onto the existing Phase 4.5 DOM skeleton:

| Existing Phase 4.5 Element | Preserved Layout / Behavior | Updated Phase 4.9 Visual Token Styling |
| :--- | :--- | :--- |
| **Modal Container & Backdrop** | Centered modal (`max-w-5xl`, `h-[86dvh]`), scroll-locked dimmed backdrop | `bg-[var(--bg-card)] border-[1.5px] border-[var(--border-strong)] rounded-[22px] shadow-[var(--shadow-modal)]`; backdrop `bg-[#23201B]/45` |
| **Top 1-Row Toolbar** | Search input (`flex-1`), `+ Eigenes Symbol`, Density menu (`4–8` cols, default `6`), `✕` | Warm `#FAF5EB` toolbar background with bottom `--border-hairline`; `<TextInput>` search with `--brand-petrol` focus; `<Button variant="secondary" size="sm">` for `+ Eigenes Symbol` and density picker |
| **Left Category Rail (`248px` on `md+`, horizontal pills `< md`)** | Fixed `⭐ Häufig hier` top item + all non-empty categories with color dot (`resolveCategoryAppearance`) & count | L1 Recessed Well (`bg-[var(--bg-well)]` with right hairline `#D7CCB7`); active category renders as an L2 crisp paper card (`bg-[#FFFDF8] border-[1.5px] border-[var(--brand-petrol)] shadow-[0_2px_0_#C9BCA7]`); inactive rows hover `#E2D8C6` |
| **Right Content Pane (`AlwaysVisibleScrollArea`)** | Reserved scrollbar gutter, 6-col tight square grid, `FittedCardLabel` (max 2 lines), subcategory filter chips | L0 Dotted Canvas (`--bg-canvas` subtle dots) or soft `#FAF6EE` backdrop making crisp `#FFFFFF` laminated `SymbolTile`s (`border-[1.5px] border-[#D9CEBC] shadow-[0_2px_0_#D4C8B3]`) pop with high figure-ground contrast |
| **Subcategory Filter Chips** | `Alle` + subcategory buttons when inside a category | Rounded-square `radius-chip` (`9px`) tactile chips; active in `--brand-petrol` fill + `#FFFDF8` text |
| **Note-Card CTA (`+ Einmalige Text-Notizkarte`)** | Appears under the top 2 rows in `⭐ Häufig hier` and at the bottom of search results | Tactile `<Button variant="dashed" fullWidth>` in soft warm ochre wash (`#FFF9EC`, border `#DFC08A`) |
| **Category Link Cards (in `⭐ Häufig hier`)** | Multi-column rectangular cards tinted with category color + category image, ordered by slot usage | Retain category tint & image; apply Magnettafel `1.5px` border + subtle `0 2px 0` tactile bottom lip and `Plus Jakarta Sans` bold titles |
| **Floating Upload Sheet (`+ Eigenes Bild`)** | Library vs. *„Nur für diesen Tag“* toggle, category & subcategory selectors | Uses `<ModalShell>` / `<FormField>` / `<SegmentedTabs>` / `<Button>` primitives |

---

### 4.5 Fertiger Tagesplan (`DisplayViewRenderer.tsx` — Read-Only Displays)
**Blend:** **Nordic Fokus-Fluss** spatial hierarchy & calm focus proportions + **Wohnzimmer** warm editorial `Fraunces` titles & muted low-glare weekday palette + **Magnettafel** dotted canvas & laminated white TEACCH tiles.

#### A. Speisesaal-TV (`group_overview` / `tv_landscape` 16:9)
1. **Top Weekday Header Bar (`h-[68px]–[76px]`):**
   - Full-width banner using the **Muted 7-Weekday Display Palette** (§2.2, e.g. `#24557A` Montag, `#2B6A58` Dienstag, `#B06A22` Mittwoch) with a crisp `3px` deeper bottom lip (`--day-*-lip`).
   - Left: Fraunces bold weekday & localized date (`Dienstag, 12. Mai` in `#FFFDF8`).
   - Right: High-contrast digital clock in `IBM Plex Mono` (`14:15`, `tabular-nums`) — zero admin buttons, zero connection status dots, zero chrome.
2. **Main Split Stage (Locked `h-dvh w-screen overflow-hidden`, wrapped in `AutoFitContainer`):**
   - **Left Quiet Sidebar (`w-[21%] min-w-[210px] max-w-[270px]`):**
     - Surface: Plain L0b Quiet Canvas (`#F7F2E8`) separated by a clean vertical hairline (`#DED4C2`).
     - Stacks **Tagesinfo** (`info` slots) and **Plan-Info Dienste** (e.g., *Küchendienst*: laminated square `SymbolTile` + circular blue `PersonTile`s) vertically with generous whitespace and **no section heading text** — calm peripheral anchor that never steals attention from `JETZT`.
   - **Right Primary Focus Area (`flex-1`, L0 Dotted Canvas `#F3EDE2`):**
     - **Content-Aware 2-Slot Height Allocation (`computeTvSlotSplitLayout`):**
       - **Primary `JETZT` / `ALS NÄCHSTES` Zone:** Warm L2 Paper stage (`bg-[#FFFDF8] border-2 border-[#D9CEBC] rounded-[22px] shadow-[0_4px_0_#D4C8B3]`). Header row inside stage carries the tactile Honey (`JETZT`) or Petrol (`ALS NÄCHSTES`) badge, Fraunces slot title, and `IBM Plex Mono` time range. Whenever the primary slot has intrinsically compact content (e.g., a `meal` without extra appointments, a single personless `info` card, or empty) and the upcoming secondary slot has rich content (e.g., `activity` groups with staff & clients), the primary zone shrinks cleanly to its natural content height (`fit-content`, zero wasted vertical whitespace) so the secondary slot receives the remaining height. When the primary slot is rich and the secondary slot is compact (or absent on the final slot), the primary zone expands to fill all remaining height.
       - Body: Existing `AdaptiveGroupCollection` rendering uniformly scaled, centered **3-row group cards**:
         - **Normal activity groups:** Row 1: square laminated Activity `SymbolTile` (`w-36`) + compact circular `<CloudRain />` + Rain Alt `SymbolTile` (`w-36`); Row 2: circular emerald Staff `PersonTile`s; Row 3: circular blue Client `PersonTile`s (staying on a single row whenever possible — up to 6 clients in 3+ card slots, 7 in 2-card slots, 8 in 1-card slots — with partial-overlap appointment chips directly beneath the respective client).
         - **Special appointment cards:** Row 1: square laminated Appointment `SymbolTile` matching normal activity tile size (`w-36`); Row 2: crisp `IBM Plex Mono` time range badge (`14:00 – 16:00`, no *„Besonderer Termin“* label); Row 3: circular blue Client `PersonTile`(s). When overlapping a `meal` slot, the meal card and overlapping appointment cards sit **side-by-side first** inside the same `AdaptiveGroupCollection` (`rowAlign="center"`) and only wrap onto a second row when horizontal space runs out.
         - Zero inner green/blue container boxes and zero *"Begleitung"* / *"Teilnehmer"* text headers.
     - **Between-Slot Appointment Strip (only when applicable):** Compact warm amber strip tucked between Primary and Secondary (`15:45 Arzttermin · Max`), never pushing a main slot off screen.
     - **Secondary `ALS NÄCHSTES` / `DANACH` Zone:**
       - Gently recessed L1/L0b soft card (`bg-[#FAF5EB]/90 border-[1.5px] border-[#DFD5C3]`) so residents immediately distinguish what is upcoming from the primary white paper stage.
       - **Rich slots (e.g., `activity` groups, multi-card slots, special appointments, or meals with overlapping appointments):** Render their **full normal contents** in a vertical card (compact single-row header with `ALS NÄCHSTES`/`DANACH` badge, Fraunces title, and `IBM Plex Mono` time range, followed by full-width `AdaptiveGroupCollection` with soft-white `bg-[#FFFDF8]/90` group cards showing all activity/rain tiles, staff, clients, and embedded appointments). When paired with a compact primary slot, it takes all remaining vertical space (`flex-1`); when paired with another rich primary slot, both share vertical space proportionally to their estimated vertical demand (`35%–65%`, gently favoring the primary slot).
       - **Compact slots (e.g., `meal` without extra appointments, single personless `info` card, `Freie Zeit`, or empty):** Render as a tight `shrink-0` horizontal strip (left-aligned eyebrow + time + Fraunces title alongside all meal/food or info tiles + optional label) taking only the minimal height needed.
       - During the final slot of the day, the secondary zone disappears smoothly and the primary zone expands to 100% of the stage.

#### B. Harmonized Klienten-Zimmeransicht (`single_client` — Portrait Tablet)
Applies the exact same „Wohnzimmer × Magnettafel“ + Nordic calm tokens to the portrait client view:
- **Muted Weekday Header** + client's circular blue portrait + Fraunces client name (`Max Mustermann`) + `IBM Plex Mono` clock.
- **Compact Quiet Info Strip (`bg-[#F7F2E8]`):** General *Tagesinfo* tiles + client's own duties highlighted calmly as *„Dein Dienst“* (if assigned).
- **Personal Full-Day Timeline (L0 Dotted Canvas `#F3EDE2`):**
  - Past slots: Gently compressed, warm desaturated (`opacity-50`), cleanly recessed so the eye locks onto `JETZT`.
  - Current `JETZT` slot: Elevated L2 Paper card (`border-2 border-[#CC7B18] shadow-[0_4px_0_#E6BE80]`) with large square activity pictogram(s), staff & co-participant circular portraits (no self-duplication), and boundary-trimmed or inline special appointments.
  - Upcoming slots: Crisp L2 Paper cards with clear `IBM Plex Mono` times; unassigned activity slots show a calm warm-stone *„Freie Zeit“* card.
  - Absent screen (*„Heute abwesend“*): Serene centered warm card with muted weekday header and clear pictogram.

#### C. Focus Detail (`current_item_focus`), Custom Sections (`custom_sections`), Waiting & Feierabend
- **`current_item_focus`:** Full-canvas L0 Dotted backdrop with a single maximized L2 Paper card (`JETZT` or pinned slot) centered via `AutoFitContainer`.
- **`custom_sections`:** Clean balanced grid of L2 Paper cards on L0 Dotted Canvas matching the weekday header.
- **Waiting (*„Tagesplan wird vorbereitet“*) & Feierabend (*„Tag abgeschlossen“*):** Muted weekday header + centered calm L2 Paper card on dotted canvas with warm illustration/icon, Fraunces heading, and large `IBM Plex Mono` clock — zero harsh white glare.

---

## 5. Extrapolation to All Remaining Screens

Every screen not explicitly discussed above must follow the exact same **„Wohnzimmer × Magnettafel“ + Nordic clarity** principles:

| Screen / Route | Layout & Component Extrapolation |
| :--- | :--- |
| **`AdminHeader` (Global Shell)** | Consistent `64px` L2 Paper bar (`#FFFDF8`) with bottom hairline. Left: Plan E logo (`/plane.svg`) or back link (`← Startseite` / `← Personen & Dienste` / `← Administratorbereich`) styled as a clean `<Button variant="ghost" size="sm">`. Right: compact contextual action only (never crowded toolbars). |
| **Sub-Menus (`/admin/people-duties` & `/admin/system`)** | Centered `max-w-[780px]` single-axis Nordic layout matching Startseite! Page header with Fraunces title + 1-line calm `<NoticeBanner tone="info">` (*„Einrichtungsbereich — Änderungen wirken sich auf künftige Tagespläne aus.“*), followed by `<Card variant="paper" padding="none">` containing 3 clean `<ListActionRow>` items with useful 1-line functional hints (replacing big `border-4` colored tile boxes and raw entity counts). |
| **Wizard Shell & `WizardStepInfoBar`** | Pinned `64px` top header on `#FFFDF8`: Home button (triggers unsaved-draft `<ConfirmDialog>` if dirty) + `IBM Plex Mono` leading time badge (when timed slot) + Fraunces/bold step title + step-switcher dropdown (`<Button variant="secondary" size="sm">`) + quick-save button during mid-day edits. Directly below: ultra-clean single-line `#FAF5EB` info strip with concise step hint + quiet `Mehr erfahren` ghost button opening a calm `<ModalShell size="md">` explainer. Pinned bottom nav bar (`#FFFDF8`, top hairline) with `← Zurück` (`secondary`) and `Weiter →` (`primary`) — or single centered `Speichern & zurück zur Übersicht` (`primary`) when jumped from Review. |
| **Wizard: Tagesablauf-Auswahl** | Centered `max-w-[780px]` expandable `<Card>` list on dotted canvas. Selected template carries `border-2 border-[var(--brand-petrol)]` + checkmark tile; clicking chevron expands a clean 2-column summary (Chronologie with `IBM Plex Mono` times + Plan-Infos) inside L1 recessed `#FAF5EB`. |
| **Wizard: Anwesenheit (Mitarbeiter & Klienten)** | Centered work canvas (`max-w-5xl`). Present pool sits in a crisp L2 Paper `<Card>` (emerald header accent for Staff, blue for Clients) with square `PersonTile`s toggleable in 1 tap; below sits a calm L1 Recessed `<Card variant="well">` labeled *„Abwesend / Springer“* (with vacation dates if planned). Right column (`w-[164px]` stacked vertically whenever multiple rows exist) holds the two `<Button variant="dashed">` add tiles (*Nachbargruppe* & *Einmaliger Gast / Mitarbeiter*) in warm neutral stone (never clashing blue/green). |
| **Wizard: Mahlzeit (`meal`) & Tagesinfo (`info`)** | Centered `max-w-3xl` L2 Paper `<Card>` on L0 Dotted Canvas. `meal`: locked primary meal `SymbolTile` on left + interactive food/drink `SymbolTile` tray (`+ Speise / Getränk hinzufügen` dashed tile) on right — zero person pools. `info`: large centered selectable `SymbolTile` + optional short `<TextInput>` note. |
| **Wizard: Dienst-Zuordnung (`duty`)** | Mirrors Magnettafel's clarity: Top compact control bar with `<Button variant="secondary" size="sm">` quick actions (`Fällig vorschlagen` / `Zufällig`). Below: Left L1 Well holds the **„Fällig“-Spezialpool** framed in Teal (`#0F7B7F`, `#E6F5F5` fill) paired with remaining blue clients sorted by last duty date (with compact `IBM Plex Mono` clock tag: `11. Nov.` / `Noch nie`); Right L2 Paper card displays the Duty `SymbolTile` + target drop zone for assigned client(s) + `+` quick picker. |
| **Wizard: Prüfen & Ausspielen (`review`) & `DisplayPreviewModal`** | Centered `max-w-4xl` summary stack of interactive `<Card variant="interactive">` blocks (each clickable anywhere to jump & edit, plus explicit `Ändern` secondary button). Activity summary keeps the 2-row Staff (soft emerald tint) / Client (soft blue tint) preview. Sticky footer pairs `<Button variant="secondary">` **„Display-Vorschau“** (opening `<ModalShell size="xl">` with simulated `TimeInput` + display selector + live Nordic Fokus-Fluss preview) with prominent `<Button variant="warm" size="lg">` **„Auf alle Displays ausspielen“**. |
| **Personenverwaltung (`/admin/staff`, `/admin/clients`) & Modals** | Top header (`Fraunces` title + `<Button variant="primary">+ Mitarbeiter / + Klient</Button>`), `<SegmentedTabs>` (*Stammteam / Nachbargruppe / Besuch*), responsive card grid of `<Card variant="paper">` person cards: circular portrait in emerald/blue ring, clear schedule/absence hint line, full-width Magnettafel action buttons (`Foto` with split trash trigger + `Bearbeiten`), top-right `danger-soft` delete icon button (`ConfirmDialog`). `AddPersonModal` and `PersonDetailModal` compose `<ModalShell size="md|lg">`, `<FormField>`, `<SegmentedTabs>`, and `<RadioOptionCard>` for Zugehörigkeit & Anwesenheit. |
| **Dienste (`/admin/duties`)** | Clean stacked `<Card variant="paper">` list showing each duty's square `SymbolTile`, Fraunces title, capacity (`1–N`), concise hint, and external `Bearbeiten` + `danger-soft` `Löschen` buttons. Edit view highlights eligible clients with emerald checkmarks & clear toggle states plus a calm collapsible assignment history table (`IBM Plex Mono` dates). |
| **Tagesabläufe Builder (`/admin/templates`)** | **Overview:** Clean `<Card>` grid with `Heute aktiv` badge, unresolved-issues `<NoticeBanner tone="warning">`, `Duplizieren`, and equal-height external `Bearbeiten` (`primary`) + `Löschen` (`danger-soft`) buttons, plus `+ Neuer Tagesablauf` & `Aus Datei laden (.json)`. **Editor:** `<SegmentedTabs>` (*Tagesverlauf / Ganztags-Infos & Dienste / Ansichten*). The **15-min Timeline (`chronology`)** sits on **L0 Dotted Canvas** with crisp `IBM Plex Mono` `:00/:15/:30/:45` ruler ticks, Magnettafel laminated draggable/resizable slot cards (left tactile grip rail, top/bottom resize handles, external edit/delete), and `<FloatingToast>` for the `< 15 Min.` zoom suggestion. The **4-Tile Add Modal** uses 4 clean `<Card variant="interactive">` tiles (Mahlzeit, Aktivität, Dienst, Info) with warm stone borders and clear 1-line hints. |
| **Symbolbibliotheken (`/admin/libraries`)** | Drag/arrow priority-ordered `<Card variant="paper">` list with `.zip` Import/Export `<Button>`s, collapsible category appearance editor (swatch + category image), and clean 6-col symbol browser reusing the exact laminated `SymbolTile` style. |
| **Plan-Displays (`/admin/displays`) & PWA Guide** | `<Card variant="paper">` list of registered displays showing view type, display language, target client (if single-client), live online indicator (text-backed, never pulsing), `Öffnen`, `Bearbeiten`, `2D-Anpassung (Phase 5)`, and `Installationshilfe` (`AppInstallGuideModal` rendered in `<ModalShell size="md">` with numbered step cards). |
| **Phase 5 — 2D Override Stage (`/admin/displays/:id/override`)** | Dotted L0 Canvas around the aspect-locked live stage (showing the muted Nordic weekday header on top + free-move laminated tiles below); clean L2 Paper right inspector panel & top toolbar (`Undo`, `Redo`, `Zurücksetzen`, and prominent `Speichern & auf Display ausspielen` `<Button variant="warm">`). |

---

## 6. Contradictions & Superseding Decisions (Audit vs. Existing Docs)

Implementing Phase 4.9 intentionally supersedes several earlier styling and layout decisions documented in `big_picture.md`, `implementation_plan.md`, and earlier phase files. Every contradiction is listed explicitly below so there is zero ambiguity during implementation:

| # | Area | Previous Specification (Docs / Code) | New Phase 4.9 Specification | Affected Docs |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Startseite (`/admin`) & Sub-Menu Layout** | 2-column grid of large `border-4` category-colored tiles (`indigo-400`, `violet-400`) with count badges / multi-item metadata summaries (`5 Mitarbeiter · 8 Klienten · 3 Dienste · …`) and step-by-step subheader trails. | **Nordic Fokus-Fluss** centered single-axis hub (`max-w-[780px]`): warm Wohnzimmer greeting + single tactile Magnettafel Hero card (`Heute planen`) + hairline-divided `<ListActionRow>` management rows. **Removes** step trails and overloaded count summaries; shows one concise, useful action hint per button/row instead. | `big_picture.md` (L17), `implementation_plan.md` (L32), `AdminDashboard.tsx`, `PeopleDutiesMenuPage.tsx`, `AdminAreaMenuPage.tsx` |
| **2** | **Aktivitäts-Zuordnung (`Activity` DnD) Layout** | Top sticky horizontal Client Pool bar + single horizontal scrolling row of fixed-width groups with left/right blue scroll arrows and right-pinned `+` drop card (`HorizontalGroupsTrack`). | **Magnettafel** 2-pane **strictly zero-scrollbar** DnD workspace on `md+`: **Left Vertical Client Rail** (auto-adapting 2→3 col grid + touch page fallback only for 16+ clients) + **Right Pinboard Grid** of pixel-aligned 2-row group cards (Staff left + Activity/Rain right on Row 1, full-width sky-blue Client well on Row 2, out-of-flow outer-corner Trashbin delete button) with **touch pagination + drag-hover page auto-flip** when groups overflow. Collapses to a compact auto-wrapping top Client tray on `< md`. Dynamic bottom Trash Drop-Zone during drag is **kept unchanged**. | `big_picture.md` (L36, L106), `implementation_plan.md` (L29), `phase-2.md`, `PlanningWizardPage.tsx` |
| **3** | **Special Appointment Modal Layout** | Single-column vertical modal (`max-w-3xl`) with a small symbol trigger button inline next to the mode cards. | **Magnettafel 2-Column Card-Builder** (`md+`): Left pane on dotted canvas renders a **live physical wall-card preview** + symbol/note selector button; Right pane removes any separate `Bezeichnung` field (label comes from symbol or one-time note card) while **strictly preserving** the existing stacked `Bestimmter Zeitraum -- ODER -- Beendet den Tag für Klienten` radio option cards. | `big_picture.md` (L94), `phase-3.md`, `PlanningWizardPage.tsx` |
| **4** | **Speisesaal-TV Final Plan Visual Framing** | Equal-weight / symmetric vertical `JETZT` & `ALS NÄCHSTES` cards on cool `bg-slate-50` with saturated Tailwind weekday banners (`bg-blue-700`, `bg-emerald-700`, `bg-orange-600`, etc.). | **Nordic Fokus-Fluss** primary L2 paper stage + recessed `ALS NÄCHSTES`/`DANACH` secondary stage with **content-aware height allocation** (`computeTvSlotSplitLayout`: compact primary slots shrink to fit when a rich secondary slot needs vertical room; rich/activity secondary slots render all contents normally; compact secondary slots stay a tight strip), warm dotted birch-linen canvas (`#F3EDE2`), **muted glare-free 7-weekday banner palette**, quiet plain-linen left sidebar, and `Fraunces` editorial headings. (`AdaptiveGroupCollection`, uniform scaling, centered 3-row group cards, and zero-scroll `AutoFitContainer` remain 100% preserved.) | `phase-3.5.md`, `DisplayViewRenderer.tsx`, `adaptiveGroupLayout.ts` |
| **5** | **Typography & Color Discipline** | Default system sans (`Roboto` / `system-ui`), cold Tailwind `slate-*` grays, and multiple decorative colored borders (`indigo`, `violet`, `amber`, `blue`) on admin menus. | Self-hosted **`Fraunces` + `Plus Jakarta Sans` + `IBM Plex Mono`** (tabular numerals), warm birch/stone neutrals (`#F3EDE2` / `#FFFDF8` / `#23201B`), Plan E Petrol (`#216778`) + Honey (`#CC7B18`) brand accents, and Magnettafel laminated bottom-lip shadows (`0 3px 0`). Strong green/blue/teal borders are strictly reserved for Staff, Clients, and Due Clients. | `client/src/index.css`, `phase-1.md` |

### Preserved Domain Invariants (Zero Contradictions Allowed)
- **Symbol Picker (`SymbolPickerModal`):** 100% identical Phase 4.5 split-pane layout, toolbar, `⭐ Häufig hier`, category rail, reserved scroll gutter, subcategory filter chips, 6-col default grid, note-card CTA, and category link cards.
- **Person Role Colors & Shapes:** Emerald Staff (`#187958`), Blue Clients (`#2162A8`), Teal Due Clients (`#0F7B7F`); circular portraits inside square `aspect-square` cards; no extra role/status/room badges on displays.
- **Universal Delete Confirmation & Trashbin Icons:** Every delete across the entire app uses a Trashbin icon (`<Trash2 />`, never `X`) and opens `<ConfirmDialog>`.
- **Zero-Scrollbar Displays & 3-Row Group Cards:** Strict `AutoFitContainer` + `AdaptiveGroupCollection` + `Activity(+CloudRain+Alt) → Staff → Clients` (or `Appointment Symbol → Time Range → Clients` for special appointments).
- **100% Air-Gapped LAN Operation:** All fonts, icons, and assets bundled locally inside the build.

---

## 7. Implementation Plan & Verification Checklist (For Executing Agent)

Follow this exact order when implementing Phase 4.9 inside DDEV:

### Step 1: Bundle Self-Hosted Fonts & Define Global Tokens
1. Inside DDEV, install font packages (`ddev exec npm install -w @plan-e/client @fontsource-variable/fraunces @fontsource-variable/plus-jakarta-sans @fontsource/ibm-plex-mono`) and import them in `client/src/main.tsx` (verify zero external font URLs in `client/index.html`).
2. Update `client/src/index.css` with all `@theme` tokens, CSS variables (§2.1–§2.4), `.bg-magnet-dots` utility class, laminated shadow utilities, and `tabular-nums` helper.

### Step 2: Build Reusable Primitive Library (`client/src/components/ui/`)
Create and export from `client/src/components/ui/index.ts`:
- `Button.tsx`, `Card.tsx` (`Card`, `CardHeader`, `CardSubheader`, `CardContent`, `CardFooter`), `ListActionRow.tsx`, `RadioOptionCard.tsx` (`RadioOptionCard`, `OrDivider`), `ModalShell.tsx`, `ConfirmDialog.tsx`, `FormField.tsx` (`FormField`, `TextInput`, `TimeInput`, `SelectField`), `SegmentedTabs.tsx`, `NoticeBanner.tsx`, `FloatingToast.tsx`.
- Update `PersonAvatar.tsx`, `SquareSymbolCard.tsx`, and `AlwaysVisibleScrollArea.tsx` to adopt the laminated tile borders, warm ink, Trashbin-only tile-remove buttons, and `#F3EDE2`/`#EAE1D1` compatible scrollbar styling (for non-DnD scrollable lists such as `SymbolPickerModal` and modals).

### Step 3: Migrate Core 5 Screens
1. **Startseite & Sub-Menus:** `AdminHeader.tsx`, `AdminDashboard.tsx`, `PeopleDutiesMenuPage.tsx`, `AdminAreaMenuPage.tsx`. Verify zero step trail and zero count-list spam.
2. **Special Appointment Modal:** Refactor `SpecialAppointmentModal` inside `PlanningWizardPage.tsx` (or extract to `client/src/components/SpecialAppointmentModal.tsx`) into `<ModalShell size="lg" splitPreview>` with live dotted-canvas wall-card preview on left (supporting both symbols and one-time note cards, no separate `Bezeichnung` input) and `<RadioOptionCard>` + `<OrDivider label="-- ODER --" />` on right.
3. **Aktivitäts-Zuordnung (DnD):** Refactor the activity step in `PlanningWizardPage.tsx` into the strictly **zero-scrollbar** Magnettafel Left Vertical Client Rail (adaptive 2→3 col grid + touch page fallback only for 16+ clients) + Right Pinboard Grid of pixel-aligned 2-row Magnettafel group cards (out-of-flow outer-corner Trashbin delete button, exact shared `12px` inner gutter aligning Staff, Activity, and Client tiles) + touch Pinboard Page Bar with drag-hover auto-flip + dynamic floating bottom Trash Drop-Zone + `< md` zero-scrollbar auto-wrapping top Client tray.
4. **Symbol Picker (`SymbolPickerModal.tsx`):** Apply token colors, warm paper/well surfaces, and laminated `SymbolTile` borders strictly without altering Phase 4.5's split-pane DOM geometry or interaction behavior.
5. **Fertiger Tagesplan (`DisplayViewRenderer.tsx` & `DisplayPreviewModal.tsx`):** Apply Nordic Fokus-Fluss content-aware 2-slot TV layout (full normal rendering for rich/activity secondary slots + tight fit-content sizing for compact primary/secondary slots), muted 7-weekday header palette, quiet left sidebar, dotted warm canvas, `Fraunces` headings, `IBM Plex Mono` clock/times, and harmonized Portrait Client Tablet / Focus / Custom / Waiting / Feierabend screens.

### Step 4: Migrate Remaining Admin & Wizard Screens
Apply the UI primitives across Wizard Shell (`WizardStepInfoBar`, Template selector, Attendance, Meal, Info, Duty, Review), `PeoplePage.tsx` + `AddPersonModal` + `PersonDetailModal`, `DutiesSetupPage.tsx`, `TemplatesPage.tsx` (15-min dotted magnetic timeline + 4-tile modal), `LibrariesPage.tsx`, and `DisplaysPage.tsx` + `AppInstallGuideModal`.

### Step 5: Verification Gate (Inside DDEV)
1. Run `ddev exec npm run typecheck && ddev exec npm run build && ddev exec npm test` — all must pass with zero errors.
2. Verify offline/air-gapped operation: inspect `client/dist/index.html` and DevTools Network tab to confirm **zero** external font or CDN requests.
3. Manual Visual & Overflow QA:
   - Startseite (`/admin`) at `1280×800`, `1024×768` (iPad landscape), and `768×1024` (iPad portrait): no step trail, no count-list spam, clear hints.
   - Special Appointment Modal: no `Bezeichnung` field; live preview updates instantaneously on symbol/note/mode/time/client change; `-- ODER --` radio cards switch cleanly; dirty-close triggers `<ConfirmDialog>`.
   - Activity DnD stress test with **12+ clients, 5+ groups, and 1 group containing 8 clients**: **zero scrollbars** on both Client Pool and Group Pool; Staff, Activity, and Client tiles share pixel-perfect horizontal alignment; out-of-flow outer-corner Trashbin delete button never pushes card contents; all tile remove triggers use Trashbin icons (never `X`); Trash Drop-Zone appears *only* during drag; touch Pinboard Page Bar & drag-hover page flip work smoothly.
   - Symbol Picker: exact Phase 4.5 split-pane layout preserved, zero layout shift on scrollbar, 1-tap category switch and search intact.
   - Read-only Displays (`/display/:id`): 16:9 TV & Portrait Tablet verified at multiple viewports with zero scrollbars, crisp 3-row group cards, `showCardLabels: false` tested, and all 7 muted weekday banners checked for contrast.
