# Smart Networking design system

Smart Networking uses the Product Studio palette and typography from the [Breaklock brand guide](https://github.com/volodymyr-khomichenko/breaklock/blob/d111014/BRAND.md). Its QR mark, avatars, and viewfinder give the product its own identity.

---

## 1. Design concept

**Metaphor:** a conference badge. Use a flat, single-column interface with clear grouping and touch-friendly controls.

**Principles:**
- Mobile-first, single column, max width 28rem (`max-w-md`), centered.
- Use one blue accent for actions, selections, and focus.
- Use white cards on a light mist background.
- Use the Smart Networking mark and viewfinder corners around QR codes.
- Plain-spoken microcopy. No "unlock", "supercharge", "revolutionize".
- Nothing is animated unless it clarifies. Respect `prefers-reduced-motion`.

---

## 2. Color tokens

```css
@theme {
  --color-paper: #f4f6fa;        /* page background */
  --color-card: #ffffff;         /* card surfaces */
  --color-ink: #111827;          /* primary text, dark buttons */
  --color-ink-soft: #526071;     /* secondary text, hints */
  --color-lanyard: #2449d8;      /* THE accent — lanyard blue */
  --color-lanyard-soft: #e9eeff; /* accent background, hover, active */
  --color-line: #dce1ea;         /* surfaces and dividers */
  --color-control-line: #8793a5; /* input and control outlines */
  --color-danger: #b42318;       /* errors and destructive actions */
}
```

**Usage rules:**
- `lanyard` = interactive intent: active tabs, focus rings, primary buttons, brand icon on hover, pinned/starred state.
- `ink` = strong neutral actions (Close, Save on dark), never as a second accent color.
- Use muted ink for unselected icons and stronger outlines for interactive fields.
- Keep the existing QR foreground `#14161a` on `#ffffff` and preserve its quiet zone.

---

## 3. Typography

```css
--font-display: "Roboto Variable", Arial, sans-serif; /* headings, labels, buttons */
--font-body: "Roboto Variable", Arial, sans-serif; /* body, hints, inputs */
```

- Load via `@fontsource-variable/*` npm packages, NOT Google Fonts CDN (offline support, no external requests).
- Use weight 700 for page headings and 600 for action labels.
- Section labels: 0.72rem, 600, uppercase, letter-spacing `0.14em`, color `ink-soft`.
- Body: 0.875rem, line-height 1.6. Hints: 0.75rem, `ink-soft`.

---

## 4. Shape & depth

- Use 12px cards, 6px inputs, 4px buttons, and circular avatars.
- Use a 1px border to define surfaces. Use the shared `.surface`, `.field` and `.button` classes.
- Spacing rhythm: 0.75rem between list items, 1.5–2rem between sections, 1rem–1.5rem card padding.

---

## 5. Component patterns (reuse these)

**Profile card** — actions have their own row so names and company details can wrap. The accent-tinted avatar and labeled share and copy buttons keep the profile easy to scan.

**List row** — white card, 44px circular icon holder in paper gray (turns `lanyard-soft`/`lanyard` on hover), title + truncated hint stacked, action affordance on the right. Whole row is one button; secondary actions (star, delete) are separate buttons inside the same bordered container.

**Segmented tabs** — bordered white container, `p-1.5`, equal-width buttons; active = lanyard fill + white text; inactive = ink-soft text with `lanyard-soft` hover.

**Pills row** — compact rounded-full buttons with a small icon chip, used for pinned/shortcut items above the main list.

**Full-screen modal** — solid `card` background (not a dim overlay), centered column, `max-w-sm`, title + subtitle, content, then a full-width blue primary button at the bottom. Closes on Escape, on backdrop click, and locks body scroll while open.

**Viewfinder frame** — four L-shaped corners (`h-7 w-7`, `border-4`, lanyard, rounded outer corner) around any scannable/focal content. Signature element — reuse it.

**Editor screen** — full-screen `paper` background, sections as white cards, sticky bottom bar with Cancel (ghost) + Save (lanyard, flex-2). Keep the action bar within the visible viewport when the keyboard opens.

**Floating hint bar** — fixed bottom, white card with icon chip + one-line copy + action + dismiss ✕. Dismissal is remembered. Never covers open modals.

---

## 6. Iconography

- Brand icons: 24×24 SVG paths from `simple-icons`, extracted into a local `icons.tsx` map (no runtime dependency). Some brands (LinkedIn, Amazon) are missing from the set — hand-draw or substitute a semantic glyph.
- Generic glyphs for user content: `link`, `email`, `website` (globe), `app`, `play`, `doc`, `chat`, `star` — Material-style paths.
- Icons inherit `currentColor`, sized `h-5 w-5` in rows, `h-4 w-4` in compact controls.
- App icon: Smart Networking’s dark square QR mark, with standard, maskable, Apple touch, and multi-size favicon variants.

---

## 7. Technical baseline

- Next.js App Router + React + TypeScript + Tailwind CSS v4 (`@theme` tokens in `globals.css`).
- Profiles use versioned local storage and optional authenticated Supabase sync. Public metadata and social imagery use product copy and fictional examples.
- PWA by default: `manifest.webmanifest` (standalone, paper theme color), cache-first service worker with a bumped cache name per release, `RegisterSW` client component (production only).
- `<html suppressHydrationWarning>` — browser extensions inject attributes otherwise.
- Deploy: GitHub → Vercel, custom subdomain of khomichenko.com.
- Accessibility: visible focus rings (`focus-visible:outline-2 outline-lanyard`), `aria-label` on icon-only buttons, `aria-pressed` on toggles, real `role="dialog"` + Escape on modals, 44px minimum touch targets.
- Footer: `© {year} Volodymyr Khomichenko` linking to khomichenko.com. MIT license with the copyright notice.

---

## 8. Voice & copy rules

- Second person, present tense, concrete verbs: "Tap a card to show its QR code".
- Explain the honest trade-off rather than hiding it: "Saved only in this browser on this device — nothing is uploaded anywhere."
- No feature promises, no roadmap in product UI.
- Section labels are instructions, not nouns ("Tap a card to show its QR code", not "Contacts").
- Product tagline: All Your Links. Ready to Share.
