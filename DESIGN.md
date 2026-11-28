# Scentplus Creative Studio — TypeUI Design System (DESIGN.md)

Canonical design specification for `@scentplus` Creative Intelligence Dashboard, following TypeUI standards.

## 1. Brand & Surface
- **Product:** Scentplus Creative Intelligence Dashboard
- **Brand Identity:** High-End Fragrance Creative Studio & Revenue Intelligence (`@scentplus`)
- **Audience:** Creative Director, Video Editors, Content Strategists, Brand Operations
- **Product Surface:** High-density analytics workspace & visual video reels curation

## 2. Style Foundations

### Typography
- **Primary / UI Sans:** `Plus Jakarta Sans`, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif
- **Tabular / Metrics Mono:** `JetBrains Mono`, ui-monospace, Menlo, monospace
- **Scale:**
  - Display Metric / Hero: `2.25rem` – `3rem` (`36px` – `48px`), tracking `-0.03em`, font-bold
  - Section Headings: `1.25rem` – `1.5rem` (`20px` – `24px`), tracking `-0.02em`, font-semibold
  - Card Titles: `0.875rem` – `1rem` (`14px` – `16px`), tracking `-0.01em`, font-medium
  - Body & Table Cells: `0.8125rem` (`13px`) / `0.75rem` (`12px`), regular / medium
  - Meta / Caps Labels: `0.6875rem` (`11px`), tracking `0.04em`, uppercase, medium
- **Rhythm:** Mandatory 24–32px margin bottom on section titles; 8px label-to-input gap.

### Color Tokens (Modern High-Contrast Studio)
- **Canvas / Background:** `#FAFAFA` (zinc-50 neutral base)
- **Card / Surface:** `#FFFFFF` (pure white surface with subtle shadow)
- **Subtle Fill / Row Hover:** `#F4F4F5` (zinc-100)
- **Border Default:** `#E4E4E7` (zinc-200 1px hairline border)
- **Border Strong:** `#D4D4D8` (zinc-300)
- **Text Primary (Ink):** `#09090B` (zinc-950 high contrast)
- **Text Secondary (Muted):** `#52525B` (zinc-600)
- **Text Faint (Meta):** `#71717A` (zinc-500)
- **Brand Accent (Obsidian + Crisp Emerald):** `#059669` (emerald-600) / Hover `#047857` (emerald-700)
- **Brand Accent Soft:** `#ECFDF5` (emerald-50)
- **Semantic Warning (Remake / Attention only):** `#D97706` / Soft: `#FEF3C7`
- **Semantic Danger (Weak Content):** `#E11D48` / Soft: `#FFE4E6`

### Spacing Scale (4pt / 8pt Baseline)
- `xs`: 4px (badge padding, icon gap)
- `sm`: 8px (inner-group gap, button padding-y)
- `md`: 12px (form gap, compact cell padding)
- `lg`: 16px (card padding, default sibling gap)
- `xl`: 24px (section padding, card-to-card gap)
- `2xl`: 32px (major block gap, heading-to-content)

### Border Radius
- Outer Cards & Drawers: `12px` (`rounded-xl`)
- Inner Cards / Sub-elements: `8px` (`rounded-lg`)
- Badges / Small Pills: `6px` (`rounded-md`)
- Nested Radius Rule: `outerRadius = innerRadius + distance`

## 3. Component Standards (Anti-Slop & TypeUI Laws)
- **Badges:** Never full width; strictly inline content-sized. Dose cap: maximum 1–2 status badges per card. No decorative pulsing dots.
- **Data Tables & Lists:** Linear/GitHub style. Deciding metric (GMV / Orders) anchor the right edge with large tabular font; video title + metadata line separated by interpuncts (`·`) on the left.
- **Visual Reels 9:16:** Clean poster aspect ratio `9:14` / `9:16`, crisp dark gradient scrim for WCAG AA text legibility, instant TikTok modal playback.
- **Action Buttons:** Minimum 32px height, clear hover/focus-visible states, no pill-shaped buttons on rectangular grids.
- **Contrast:** Every text element must meet WCAG 2.2 AA (minimum 4.5:1 for body, 3:1 for large display headers).
