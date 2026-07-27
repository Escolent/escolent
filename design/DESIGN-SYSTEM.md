# Escolent — Design System

> Owned by `product-designer`. This is the single source of truth for what Escolent's
> **product** looks and feels like — colour, type, spacing, motion, components, the four
> states, mobile rules, accessibility minimums, copy tone. `landing/` (the marketing site)
> has its own established language; this document is the product's translation of that
> language, not a copy of it. Where the two genuinely diverge, the divergence is explained,
> never silent.

**Status:** v1.1 — updated 2026-07-27 after a full mobile/AI-native/component-states audit
found this document had drifted from shipped code within days of v1.0. Every pattern below
now carries a one-word tag: **SPEC** (designed, not built) or **BUILT → `path`** (shipped —
the code is the source of truth; this doc points to it rather than re-describing markup that
will drift again). See [§13 Changelog](#13-changelog) for what changed in this revision.

v1.0 (2026-07-21) covered: the shared app shell (`web/app/(app)/layout.tsx`) and the
dashboard (`web/app/(app)/dashboard/page.tsx`) — see
[§8 The dashboard + shell redesign spec](#8-the-dashboard--shell-redesign-spec). v1.1 adds:
a mobile-first responsive shell (§3, §8.4), a real shared component library under
`web/components/ui/` with full interactive states (§6), and corrects §7's AI-native section,
which this revision found was **already built** and simply never marked as such.

## How this document is maintained

Per `.claude/agents/product-designer.md`: when a screen introduces a genuinely new pattern
(not a one-off), the pattern graduates into this document, the same way a proven code
pattern graduates into a Skill. Read it before designing anything new. Update it when a
recommendation changes what "the system" is.

When a screen is about to ship with an ad hoc colour, spacing, radius, or motion value
instead of a token defined here, or without all four states specified, that must be flagged
in writing before the screen is called done — `product-designer` has no authority to block
the ship, only to make sure the flag exists on the record. The Architect decides.

## Contents

1. [Brand relationship to `landing/`](#1-brand-relationship-to-landing)
2. [Colour](#2-colour)
3. [Type](#3-type)
4. [Spacing & radius](#4-spacing--radius)
5. [Motion](#5-motion)
6. [Components](#6-components)
7. [AI-native translation](#7-ai-native-translation)
8. [The dashboard + shell redesign spec](#8-the-dashboard--shell-redesign-spec)
9. [The four states — the standard every screen is held to](#9-the-four-states--the-standard-every-screen-is-held-to)
10. [Accessibility minimums](#10-accessibility-minimums)
11. [Copy tone](#11-copy-tone)
12. [Open questions flagged, not decided](#12-open-questions-flagged-not-decided)
13. [Changelog](#13-changelog)

---

## 1. Brand relationship to `landing/`

The product must feel like the same company as the marketing site — same fonts, same
radius scale, same accent-token discipline. But the product is not the marketing site. Two
concrete differences, both deliberate:

- **Type is denser.** Landing is a hero page read once, meant to persuade in thirty
  seconds. The product is a desk tool read for hours. See [§3](#3-type).
- **Motion means "something changed," never "this page is alive."** Landing's ambient
  register (`float`'s idle bob, glow blobs, scroll-triggered `Reveal`) belongs to a page
  visited occasionally and glanced at. It does not belong to someone approving a report
  card at 4pm. See [§5](#5-motion) for the line and what's banned.

Everything else — the accent-token split, the radius scale, the font pair, the card
border/shadow language — is inherited as-is.

---

## 2. Colour

### 2.1 Light tokens (unchanged, inherited from `landing/app/globals.css`)

These already exist in `web/app/globals.css`, copied verbatim from `landing/`. Nothing here
changes.

| Token | Value | Contrast on `--bg` | Usage |
|---|---|---|---|
| `--bg` | `#f8f9fb` | — | page background |
| `--surface` | `#ffffff` | — | card/panel background |
| `--surface-raised` | `#eef0f5` | — | nested surface (pill backgrounds, table zebra, inner panels) |
| `--border` | `#dce0e8` | — | default border |
| `--border-strong` | `#b0b9c6` | — | hover border, stronger dividers |
| `--text` | `#111827` | 16.84:1 | primary text |
| `--text-muted` | `#4b5563` | 7.17:1 | secondary text |
| `--text-subtle` | `#5e6b79` | 5.17:1 | tertiary/caption text |
| `--primary` / `--accent` | `#1d4ed8` | 6.2:1 | **text- and icon-safe.** All links, button fills, icon strokes. |
| `--accent-fill` | `#3b82f6` | ~3.9:1 | **decorative only.** Glows, tinted backgrounds, shadows, dots. Never text. |
| `--success` | `#166534` | — | approved state |
| `--danger` | `#b91c1c` | — | rejected state, destructive actions |
| `--warning` | `#b45309` | — | caution banners |

The two-token accent split (`--accent-fill` vs `--accent`) is a WCAG device, not a style
choice — never use `--accent-fill` for text, ever, in the product or on landing.

### 2.2 New: `--chrome` — the navy sidebar token

`landing/app/page.tsx`'s own hero mockup (the `SidebarItem` function and its parent) has
been showing visitors a navy-sidebar product since before the product existed. `#0C1B3B`
is hardcoded in that one file, used nowhere else, never tokenized. This document makes it
real: a `--chrome` token family, added to `web/app/globals.css`, used **only** for the
product's own app shell sidebar — not for cards, not for buttons, not anywhere on the
light surface.

```css
/* add to :root in web/app/globals.css, alongside the existing tokens */
--chrome:               #0C1B3B;
--chrome-row-active:    rgba(255, 255, 255, 0.10);
--chrome-hover:         rgba(255, 255, 255, 0.05);
--chrome-border:        rgba(255, 255, 255, 0.10);
--chrome-text-active:   rgba(255, 255, 255, 1);
--chrome-text-inactive: rgba(255, 255, 255, 0.65);
--chrome-icon-active:   rgba(255, 255, 255, 0.70);
--chrome-icon-inactive: rgba(255, 255, 255, 0.20);
--chrome-danger:        #f87171; /* Tailwind red-400 — see 2.2.3 */
--chrome-ring:          rgba(255, 255, 255, 0.9);
```

```css
/* add to the @theme inline block, alongside the existing --color-* lines */
--color-chrome: var(--chrome);
```

The rgba-based tokens (translucent by design — they composite over `--chrome`) are used
via arbitrary-value Tailwind syntax, e.g. `bg-[var(--chrome-row-active)]`, not registered as
solid `--color-*` theme tokens.

#### 2.2.1 Contrast — computed, not copied

Method: standard WCAG relative-luminance formula on linearized sRGB channels,
`L = 0.2126R + 0.7152G + 0.0722B`, ratio `(L_lighter + 0.05) / (L_darker + 0.05)` — the same
method `landing/app/globals.css`'s own header comment cites for its tokens. Composited
colours are resolved against their true adjacent background before computing, not against
a flat assumed background.

| Element | Composition | Ratio | Bar | Verdict |
|---|---|---|---|---|
| Active nav label | white 100% on active row (`rgba(255,255,255,.10)` over `#0C1B3B` ≈ `rgb(36,50,79)`) | **12.8:1** | 4.5:1 (normal text) | passes easily |
| Inactive nav label | white **65%** on raw `#0C1B3B` | **7.74:1** | 4.5:1 (AA) / 7:1 (AAA) | **clears AAA** |
| Active row background tint | `rgba(255,255,255,.10)` over `#0C1B3B` | — | 3:1 (non-text UI) | unchanged from landing, background not text |
| Decorative nav icon — active | white 70% on tinted row | 7.13:1 | 3:1 (non-text UI) | passes |
| Decorative nav icon — inactive | white 20% on raw navy | 1.87:1 | 3:1 (non-text UI) | **fails on paper** — see judgment call below |
| Sign-out link | `#f87171` on raw `#0C1B3B` | **6.15:1** | 4.5:1 (AA) | passes AA — see judgment call below |
| Focus ring on chrome | `rgba(255,255,255,.9)` on raw `#0C1B3B` | ~19:1 | 3:1 (non-text UI) | passes with large margin |

**Judgment call — inactive nav label raised from landing's 50% to 65%.** Landing's own
marketing mockup uses white at 50% opacity directly on `#0C1B3B` (5.1:1) — a legitimate but
marginal AA pass for a hero image nobody stares at for long. This document specifies white
at **65%** instead (7.74:1, clearing AAA/7:1) for the real product, used for hours a day.
This is a deliberate upgrade over landing's own marketing-only choice, not a copy of it.

**Judgment call — decorative icon dots, inactive state, left as-is.** White/20 on raw navy
computes to 1.87:1, failing the 3:1 non-text bar on paper. WCAG exempts purely decorative
graphics that duplicate an adjacent legible text label — which this does; the icon carries
no information the label doesn't already carry at 7.74:1. Documented as an explicit
exemption, not silent non-compliance. If, once built, this reads as too faint in practice —
genuinely hard to tell at a glance that five icons exist at all versus one being highlighted
— bump it to white/30 (still clearly "off," no numeric requirement forces this, it's a
legibility call to make once it's on a real screen, not a spec change).

**Judgment call — `--ring` is not safe on `--chrome`, so it isn't used there.** The
product's default focus ring (`--ring: #1d4ed8`) was computed against the light `--bg` and
gets 3:1+ there. Against `#0C1B3B` it computes to **~2.53:1** — below the 3:1 non-text
minimum, and would look genuinely faint. `--chrome-ring` (white at 90%, ~19:1) is the
correct token for any focus-visible outline inside the sidebar. This is the general rule,
stated once here so it doesn't need restating per-component: **a contrast token is scoped
to the surface it was computed against — reusing it on a different background without
recomputing is exactly the kind of silent-copy this document exists to prevent.**

**Judgment call — a new `--chrome-danger` token, not `--danger` reused.** The sidebar's
existing "Sign out" link uses `text-danger` (`#b91c1c`), designed for a white background.
On `#0C1B3B` it computes to **~1.57:1** — badly illegible, would have been a silent
regression the moment the shell went navy. `--chrome-danger` (`#f87171`, Tailwind red-400)
gets 6.15:1 against navy. Note this clears AA (4.5:1) but not quite AAA (7:1) — held to a
deliberately lower bar than nav labels (7.74:1, AAA) because "Sign out" is read once per
session, not continuously for hours. Holding a rarely-used action link to the same AAA bar
as a permanently-visible nav label would be over-applying a rule past the reason it exists;
stated explicitly here so it reads as a judgment call, not an inconsistency.

#### 2.2.2 Does the blue logo mark belong on navy?

`landing/public/Escolent_Logo.svg` is brand blue (`#1D4ED8`). Computed against `#0C1B3B`,
it lands at **~2.53:1** — the same number as the ring above, for the same reason (it's the
same blue). WCAG exempts logotypes from contrast minimums, so this isn't a compliance
failure, but at that ratio a blue mark on navy reads muddy, not crisp. ~~**Recommendation:
keep the sidebar's existing plain-text "Escolent" wordmark (white, bold), do not swap in
the blue SVG mark for this surface.**~~ — **RESOLVED, v1.2: a mono-white variant now
exists** (`<Logo tone="mono">`, `web/components/ui/logo.tsx` — the same mark path,
rendered `fill="currentColor"` and coloured via Tailwind `text-white`, not a second SVG
file). White mark on `#0C1B3B` computes to the same ~12.8:1 as the active nav label
(§2.2.1) — crisp, not muddy. The mark now appears alongside the wordmark on the sidebar
rail and drawer, and alone (with its own `sr-only` label) on the mobile top bar. Reserve
`tone="blue"` for light surfaces only (auth screens, and anywhere on `--bg`/`--surface`) —
never render the blue mark on `--chrome`. Kept here, struck through, as the record of when
this moved from "flagged" to resolved — the same discipline §12 uses for the mobile shell.

### 2.3 Provenance-accent mapping (AI content state machine)

Colour assignment for the draft → approved → published → rejected lifecycle, used
consistently everywhere AI-generated content appears. Specified in full in
[§7.2](#72-the-state-machines-visual-language). **Status: BUILT** — this header used to say
"not built yet," which was already stale by the time the v1.1 audit ran (§7.2 caught the
correction there; this table's own header just hadn't been updated to match until now):

| State | Colour token | Pattern |
|---|---|---|
| `draft` | `--border-strong` (`#b0b9c6`) | dashed |
| `approved` | `--success` (`#166534`) | solid |
| `published` | `--primary` (`#1d4ed8`) | solid |
| `rejected` | `--danger` (`#b91c1c`) | solid |

**v1.2:** the same `--border-strong` token is what `--tier-signal` (§2.6) resolves to — the
propose-and-confirm grammar's lowest-trust tier and this table's `draft` state were already
sharing one hue before either side knew about the other. Stage 9 made that sharing
*visible*: the `draft` status `<Badge>` (§6.5) now carries the dashed pattern directly on the
readable pill, the same treatment `<TierBadge>`'s `value-signal` tier already used, instead
of the dashed cue living only on the decorative accent strip beside it (§6.4).

### 2.4 Elevation & overlay — Status: BUILT → `web/app/globals.css`

New in v1.1, driven by one concrete need: the mobile drawer (§8.4), and any future
popover/dialog/toast. **Deliberately minimal** — three values, used only for surfaces that
float *above* the page. Resting cards stay border-only, no shadow; a drop shadow on every
card would read as "delight," which principle 3 rejects.

| Token | Value | Usage |
|---|---|---|
| `--shadow-sm` | `0 1px 2px 0 rgba(17,24,39,.05)` | subtle raise — e.g. the mobile sticky top bar |
| `--shadow-overlay` | `0 10px 30px -10px rgba(17,24,39,.25)` | the mobile drawer panel; any future dialog/popover |
| `--overlay` | `rgba(17,24,39,.45)` | the scrim behind the drawer, via `bg-[var(--overlay)]` |

`--shadow-sm`/`--shadow-overlay` are registered as `@theme` tokens (used as `shadow-sm` /
`shadow-overlay`, never `shadow-[...]` arbitrary values). `--overlay` isn't a shadow — it's
consumed via the arbitrary-value class, same convention as the `--chrome-*` family.

### 2.5 Auth / first-run visual tier — Status: BUILT → `web/app/(auth)/layout.tsx`

**New in v1.2, and a deliberate, Architect-approved exception to §1's "the product is a
desk tool, motion means something changed" framing** — not a contradiction of it. §1
already draws one line between landing (a hero glanced at once) and the product (worked in
for hours); this adds a second, narrower line *inside* the product: the auth screens
(login, signup) and the onboarding wizard's first-run surface get more visual personality
than the interior (register, gradebook, report page) — because they are the one place in
the product nobody is "working" yet. **Bold at the door, calm in the house.** The interior's
austerity rule is untouched by this — it still applies to every screen inside the app
shell.

**Direction: "Deep Field."** A symmetric 50/50 split screen (corrected from an initial
42/58 proposal after visual comparison in Claude Design). Left panel: full-bleed navy
(`--auth-navy`, i.e. `--chrome` reused, not a new colour) carrying `<Logo variant="full"
tone="mono">`, a one-line tagline, and a POPIA/GDPR trust line at white/65% (the same
AAA-clearing value as §2.2.1's inactive nav label — reused, not recomputed). A **static**
radial glow (`--auth-radial`, `color-mix` over `--accent-fill` at 16%, painted once via
`background-image`) — never the ambient, looping kind §5.1 bans. Right panel: plain
`--surface` white, the actual form (`Field`/`SubmitButton`/`Alert`, unchanged). The navy
panel is frame, never a field background — typing legibility is never traded for brand.
Below `md`, the split collapses to a navy top band + the form stacked below.

**Why this is allowed to exist:** it turns a fixed constraint (the navy chrome, the blue
logo, Geist) into the brand signature at the exact moment nobody has muscle memory yet,
and it threads visually into the sidebar the user lands on one click later — "the frame
followed you in," not a jolt. It does not open the door to more personality anywhere else;
the interior stays exactly as austere as §1/§5.1 already specify.

**Tokens** (`web/app/globals.css`): `--auth-navy` (alias for `--chrome`), `--auth-navy-deep
#081327` (gradient floor), `--auth-radial` (static, arbitrary-value only — same convention
as `--overlay`, not a `@theme` colour token).

### 2.6 Propose-and-confirm suggestion tiers — component: §6.6, Status: BUILT

**New in v1.2.** The confidence *category* a mapping/match proposal falls into — not the
numeric score, which stays plain Geist Mono — gets its own colour-and-label pairing,
mapped onto existing status colours so no new hue enters the palette:

| Tier | Token | Value | Meaning |
|---|---|---|---|
| `EXACT` | `--tier-exact` | `var(--success)` | header/value matched a known field exactly |
| `ALIAS` | `--tier-alias` | `var(--primary)` | matched a known alternate name |
| `FUZZY` | `--tier-fuzzy` | `var(--warning)` | matched by similarity — look before confirming |
| `SIGNAL` | `--tier-signal` | `var(--border-strong)` | matched by inferred value pattern, lowest trust |

Registered as `@theme` colours (`--color-tier-*`) so `bg-tier-exact/10 text-tier-exact`
etc. work like any other status colour. The consuming component is `<TierBadge>` +
`web/components/ui/suggestion.tsx` — see §6.6.

---

## 3. Type

**Font pair, unchanged:** Geist Sans (body/UI), Geist Mono (`next/font/google`, already
wired in both `landing/app/layout.tsx` and `web/`'s equivalent). Geist Mono is reserved,
consistently, for **timestamps, costs, token counts, model names, latency, status
metadata** — anything a bursar or Deputy Head might paste into an email to justify a number.
Never use mono for prose.

### 3.1 Product density scale — distinct from landing's marketing scale

Landing's type scale (hero `text-4xl`–`text-6xl`, section headings `text-3xl`–`text-4xl`,
body `text-base`/`leading-7`) is tuned to persuade in thirty seconds on a page visited once.
The product is used for hours, by people who came to finish a task, not to be sold to. Every
size in the product scale is smaller than its landing equivalent.

| Role | Class | Size / weight | Colour token | Where it's used today |
|---|---|---|---|---|
| Page title | `text-xl font-semibold tracking-tight` | 20px / 600 | `text-foreground` | "Classes", "Students", a student's name on the report page, the school name on the dashboard |
| Card / section title | `text-sm font-medium` | 14px / 500 | `text-foreground` | "Add a class", "Get to your first report card" |
| Body | `text-sm` | 14px / 400 | `text-foreground` / `text-muted` | paragraph copy, list rows, form labels |
| Secondary / help text | `text-xs` | 12px / 400 | `text-subtle` | footnotes, helper captions under an action |
| Meta / mono | `text-xs font-mono` | 12px / 400 (Geist Mono) | `text-subtle` | timestamps, `$0.000123`, `1,204+318 tokens`, `claude-haiku`, `842ms` |
| Badge / pill label | `text-xs font-medium` | 12px / 500 | varies by status | status pills, class-filter pills |

**Rule:** page titles in the product never exceed `text-xl` (20px) except a single
first-load "welcome" moment, if the Architect ever wants one — most screens have exactly
one page title, and it is the ceiling, not the floor, of the scale.

---

## 4. Spacing & radius

Spacing uses Tailwind's default scale as already used throughout `web/` — no new scale
needed. Conventions: card padding `p-4`–`p-6`, section-level vertical rhythm `gap-6`–`gap-8`,
form-field rhythm `gap-3`.

### Radius scale (adopted from `landing/lib/styles.ts` and `landing/app/page.tsx`)

| Radius | Usage |
|---|---|
| `rounded-md` | buttons, inputs, small pills that aren't fully round |
| `rounded-xl` | inner/KPI-style small cards (not yet used in the product — available when a dashboard needs at-a-glance number tiles) |
| `rounded-2xl` | **primary content cards.** This is the one concrete change to the product today: every card currently `rounded-lg` (the onboarding checklist, the report-generation form, the draft card, the class/student CRUD cards) moves to `rounded-2xl` |
| `rounded-3xl` | large marketing panels — landing-scale, not currently needed in the product |
| `rounded-full` | pills, badges, status dots, avatars |

---

## 5. Motion

### 5.1 The rule: transition motion, never ambient motion

Two distinct registers exist in `landing/`'s own CSS, and the product uses exactly one of
them.

- **Transition motion** — a short (200–450ms), ease-out cue marking a state change: this
  content just arrived, this just became true. `fade-in`, `fade-up`. **This is the product's
  motion vocabulary, in full.**
- **Ambient motion** — motion that runs regardless of what the user is doing: `float`'s 9s
  idle bob, glow blobs, the scroll-triggered `Reveal` component. Appropriate for a marketing
  hero glanced at once. **Banned in the product, without exception.** Someone is doing real
  work here for hours at a time; nothing on their screen should move unless something
  actually changed.

**Explicitly banned in the product:** `float`, any glow-blob decorative background, `Reveal`
/ scroll-triggered animation, `link-slide`'s underline-grow (a marketing-page hover flourish
— product links can just be `underline` or a plain colour change on hover, no animated
underline).

### 5.2 Reused verbatim from `landing/app/globals.css`

`web/app/globals.css` currently has **zero** motion — no keyframes, no reduced-motion block.
Add these, copied verbatim, since they're already correct:

```css
/* keyframes */
@keyframes fade-in {
  from { opacity: 0; transform: translateY(6px); }
  to   { opacity: 1; transform: none; }
}
```

```css
/* inside @theme inline */
--animate-fade-in: fade-in 0.32s ease-out both;
```

```css
/* reduced motion — copied verbatim, extended with the product's own additions (5.3, 5.4) */
@media (prefers-reduced-motion: reduce) {
  .animate-fade-in,
  .animate-state-flash,
  .animate-shimmer,
  .animate-indeterminate { animation: none; }
}
```

`fade-in` is the product's one and only "content arrived" cue: a page's initial paint, a
freshly generated AI draft appearing after a redirect, a list re-rendering after an action.

### 5.3 New: `state-flash` — a one-time highlight for a human decision

A generation completing and a human *approving/rejecting/publishing* something are
semantically different events, and should look different. `fade-in` covers the former (a
neutral "this is new" cue). Approving, rejecting, or publishing is a bigger deal — a human
just made an irreversible-feeling decision about a child's report — and gets a distinct,
one-time colour flash tied to which decision was made.

```css
@keyframes state-flash {
  from { background-color: color-mix(in srgb, var(--flash, var(--success)) 18%, transparent); }
  to   { background-color: transparent; }
}
```

```css
/* inside @theme inline */
--animate-state-flash: state-flash 900ms ease-out;
```

Usage: apply `.animate-state-flash` to the content card immediately after an
approve/reject/publish action redirects back to the page, with `style={{ "--flash":
"var(--success)" }}` (or `var(--danger)`, `var(--primary)`) set inline depending which
transition just happened. One-time, non-looping, never re-triggers on a normal page
reload — only right after the specific action that caused it.

### 5.4 The one exception to "no looping animation": bounded, real, busy-state motion

`landing/app/globals.css` already defines `shimmer` and `indeterminate` keyframes (plus
`--animate-shimmer` / `--animate-indeterminate` theme tokens) but never wires a utility
class or uses them anywhere — they exist, unused, clearly intended for a loading state that
was never built. The product needs exactly this: **while an AI generation call is actually
in flight (the report-comment generation can take several seconds), show a bounded,
looping busy-indicator** — an indeterminate progress bar or a shimmering skeleton line.

This is the **one deliberate exception** to "no looping animation": a loop is permitted
**only** when it is tied to a real, currently-pending async operation, and it must
disappear the instant that operation resolves. It is never decorative, never permanent,
never running "because the page is alive." `float` loops forever regardless of any activity
— that's what makes it banned. `indeterminate` loops only exist while the AI gateway hasn't
responded yet.

```css
/* inside @theme inline — already-defined keyframes just need the theme wiring */
--animate-shimmer: shimmer 1.6s infinite;
--animate-indeterminate: indeterminate 1.1s ease-in-out infinite;
```

Under `prefers-reduced-motion: reduce`, both stop (see §5.2) and fall back to a plain,
static "Generating…" label in mono — no pulsing, no motion at all, just text. See
[§7.1](#71-generation-is-inline-in-context) and [§9](#9-the-four-states--the-standard-every-screen-is-held-to)
for exactly where this applies.

---

## 6. Components

Concrete Tailwind reference for the pieces this document specifies. This is not an
exhaustive component library — it documents what exists today plus what changes in this
pass.

### 6.1 Buttons (unchanged)

- Primary: `bg-primary text-primary-foreground hover:bg-primary-hover rounded-md px-4 py-2 text-sm font-medium`
- Secondary/outline: `border border-border rounded-md px-4 py-2 text-sm text-foreground hover:bg-surface-raised`
- Destructive: `border border-danger/40 rounded-md px-4 py-2 text-sm text-danger hover:bg-danger/5`
- Success/approve: `bg-success text-white rounded-md px-4 py-2 text-sm font-medium hover:opacity-90`

No hover-lift, no glow (`btn-glow` is a landing-only marketing flourish — do not import it
into the product). A colour change on hover is enough feedback for a boring tool.

### 6.2 Cards — two kinds, not one

**Static card** (the default in the product): a container that holds content and possibly
some clickable children, but is not itself one clickable target.
`rounded-2xl border border-border bg-surface p-6`. No hover treatment on the card itself.

**Interactive card** (not yet used anywhere in the product; reserved for a future
fully-clickable tile, e.g. a dashboard summary tile that links somewhere as a whole): reuse
`landing/lib/styles.ts`'s `CARD_SURFACE` treatment.

**Rule, stated once because it will come up again:** only apply a whole-card hover
treatment (lift, glow, border-strengthen) to a card that is *entirely* one clickable
element (wrapped in a single `<Link>`/`<button>`). Applying it to a container that merely
*holds* clickable children — like the current onboarding checklist card, whose only
clickable parts are the three inner links — is a false affordance: it invites a click on
the whole surface that does nothing.

### 6.3 Nav item (chrome sidebar) — see §8 for full shell spec

```html
<!-- active -->
<a class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium
          text-[color:var(--chrome-text-active)]
          bg-[var(--chrome-row-active)]
          focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2
          focus-visible:outline-[var(--chrome-ring)]">
  <span class="size-2 rounded-full bg-[var(--chrome-icon-active)]" aria-hidden="true"></span>
  Dashboard
</a>

<!-- inactive -->
<a class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium
          text-[color:var(--chrome-text-inactive)]
          transition-colors duration-200
          hover:bg-[var(--chrome-hover)]
          focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2
          focus-visible:outline-[var(--chrome-ring)]">
  <span class="size-2 rounded-full bg-[var(--chrome-icon-inactive)]" aria-hidden="true"></span>
  Classes
</a>
```

**Deliberately no left-border accent bar on nav items.** The left-border-accent language
is reserved for the AI content state machine (§7.2) so that pattern keeps one consistent
meaning across the whole product: *"a coloured/dashed left border on a card means
provenance/review-state."* Reusing it for nav-active-state would blur that meaning the
first time both appear on screen together (a nav item and a draft card, in the same
viewport, on the report page). Active-route is communicated by background tint + full-
opacity text instead — that's what the contrast table in §2.2.1 was computed for.

### 6.4 State-accent bar (draft/approved/published/rejected) — implementation note

Tailwind has **no per-side `border-style` utility** — `border-dashed` sets
`border-style: dashed` on all four sides. Combined with a full 1px `border` on the card
plus a `border-l-4`, the dashed style would try to apply to all sides, not just the left
edge. Don't fight this with border utilities. Use a small absolutely-positioned accent
strip instead:

```html
<div class="relative rounded-2xl border border-border bg-surface p-6">
  <div class="absolute inset-y-0 left-0 w-1 rounded-l-2xl state-accent-draft" aria-hidden="true"></div>
  <!-- card content -->
</div>
```

```css
/* add to web/app/globals.css */
.state-accent-draft {
  background-image: repeating-linear-gradient(
    to bottom,
    var(--border-strong) 0 6px,
    transparent 6px 12px
  );
}
.state-accent-approved  { background-color: var(--success); }
.state-accent-published { background-color: var(--primary); }
.state-accent-rejected   { background-color: var(--danger); }
```

Full spec for when/why in [§7.2](#72-the-state-machines-visual-language).

**v1.2:** this accent strip is `aria-hidden` — decorative reinforcement, not the primary
signal. The `draft` status `<Badge>` next to it now carries the same dashed pattern
directly (§2.3, §6.5), so "tentative" is never carried *only* by the element a screen
reader skips.

### 6.5 Shared component library (v1.1) — Status: BUILT → `web/components/ui/`

Didn't exist before this revision — buttons/cards were class-string constants
(`lib/styles.ts`) and everything else (inputs, selects, badges, alerts, list rows) was
copy-pasted per screen, already drifting (three screens still shipped `rounded-lg` against
this doc's own `rounded-2xl` mandate). Every component below now has a real
default/hover/focus-visible/active/disabled/loading/error/empty state — marked N/A where a
state genuinely doesn't apply, never left ambiguous. This table **is** the sign-off
checklist for the next new component.

| Component | File | Notes |
|---|---|---|
| Button states | `lib/styles.ts` (`BTN_BASE`) | focus-visible + active + disabled added to all 4 variants; `active:` finally consumes the previously-unused `--primary-active` token |
| `<SubmitButton>` | `components/ui/submit-button.tsx` | `useFormStatus`-driven pending state — disabled + `aria-busy` + spinner + label swap. Closes the product-wide "no in-flight feedback" gap (~15 forms) in one primitive, including the AI generation button (§7.2) |
| `<Spinner>` | `components/ui/spinner.tsx` | `motion-reduce:hidden` — disappears entirely under reduced motion, leaving the text label as the sole signal |
| `<Skeleton>` | `components/ui/skeleton.tsx` | `animate-pulse`; every route now has a real `loading.tsx` built on this (was: only dashboard) |
| `<Card>` | `components/ui/card.tsx` | wraps `CARD_STATIC`/`CARD_SURFACE`; `variant="interactive"` *requires* `href` in its own prop shape — the §6.2 false-affordance rule enforced structurally, not just by convention |
| `<Field>` | `components/ui/field.tsx` | label + input + help + error, wiring `aria-invalid`/`aria-describedby` automatically |
| `INPUT_BASE` / `TEXTAREA_BASE` / `SELECT_BASE` / `FILE_INPUT_BASE` | `lib/styles.ts` | inputs/textareas keep plain `focus:` (deliberate — see below); selects/file inputs get `focus-visible:` (actuated like a button, not typed into) |
| `<Badge>` vs `<FilterPill>` | `components/ui/badge.tsx`, `components/ui/filter-pill.tsx` | kept as separate components on purpose — a static badge must never look tappable. `FilterPill` gets real hover/focus-visible/active and `min-h-11` below `md` |
| `<Alert>` | `components/ui/alert.tsx` | replaces ad hoc banner markup (error/warning/notice/success), now used consistently on every screen that surfaces a message |
| `<List>` / `<ListRow>` / `<ListRowEmpty>` | `components/ui/list.tsx` | the `divide-y … rounded-2xl` pattern; `ListRow` stacks to a column below `sm` |

**Focus convention, stated once so it isn't "fixed" into false uniformity later:** buttons,
selects, file inputs, radios use `focus-visible:` (keyboard-only ring). Text inputs and
textareas use plain `focus:` — a ring on mouse click is expected there, you're about to
type. Both use `--ring` on light surfaces, `--chrome-ring` inside the drawer/rail (§2.2.1).

### 6.6 Propose-and-confirm shared grammar — Status: BUILT → `web/components/ui/tier-badge.tsx`, `web/components/ui/suggestion.tsx`

The vocabulary the migration agent's map/review screens use to show a machine guess and let
a human confirm or correct it, built once and shared rather than reimplemented per screen.

| Component | File | Used by |
|---|---|---|
| `<TierBadge>` | `components/ui/tier-badge.tsx` | colour+label pill for a `MappingTier` (§2.6). Solid fill for `exact`/`alias`/`fuzzy`; `value-signal` gets a dashed outline instead of a fourth solid hue — the same "tentative" visual language as a draft's dashed state-accent (§2.3) |
| `<ProposalSuggestion>` | `components/ui/suggestion.tsx` | map screen — one column header's top mapping guess: tier badge + Geist Mono confidence + the always-visible rationale string (`"exact match"`, `"fuzzy match (92%) of 'last_name'"`) |
| `<ConfidenceFlagRow>` | `components/ui/suggestion.tsx` | review screen — one fired `ConfidenceFlag`/`GuardianConfidenceFlag`. Three visual states, not two: advisory (`warning`, unchanged from before), blocking (`danger` + a lock glyph — `blocksCommit: true`, previously invisible to a human), and auto-fixed (muted, `border-border`), with a before→after diff line when the auto-fix genuinely still has something to show |
| `<BlockingNotice>` | `components/ui/suggestion.tsx` | review screen — a compact line above "Approve & commit" when the row has a blocking flag |

**Deliberate deviation, reasoned through, not an oversight:** a blocking flag does **not**
disable "Approve & commit". The review screen is a plain server-rendered form with no
client-side reactivity — flags are recomputed at render time from the row's current DB
value, so a disabled button would trap a human mid-fix: they edit the value, but the button
(and the flags beside it) still reflect the pre-edit state until they submit, and a disabled
button can never be clicked to submit that fix. The real gate stays
`review/actions.ts` re-checking `blocksCommit` on the just-submitted values at commit time,
unchanged; only the colour/glyph/notice are new.

**Known-dormant-by-design:** the auto-fix diff compares the row's live-recomputed `mapped`
against `cleaned`. Under `map/actions.ts`'s current persistence (it stores the already-
cleaned result as `import_rows.mapped`), those two are identical by the time a row reaches
the review screen, so the diff line correctly renders nothing in the common case — the fix
already happened and was saved. The comparison is still live (not hardcoded off) so it
surfaces a real diff if that persistence choice ever changes, rather than needing this
component revisited.

### 6.7 Sticky-column data grid — Status: BUILT → `web/components/ui/data-grid.tsx`

New pattern from the Gradebook design pass (2026-07-27) — the first genuine 2-axis data
table this product needs. `<List>`/`<ListRow>` (§6.5) is a stacked list; this is a real
grid: students (rows) × assessments (columns), a shape `<List>` can't express. Full spec:
Gradebook Screen 2 in the design-blueprint plan record.

**Confirmed general, not a Gradebook one-off (2026-07-27):** Attendance's Screen 3 (class
attendance history — students × dates) reuses this component unchanged, exactly the fit the
Attendance design spec's own §8 predicted ("students × dates is exactly students ×
assessments in shape"). Cells there are a status glyph (letter + colour, per §10 — see
§6.8's `<StatusSelect>` for the same colour vocabulary) rather than a mark, but the grid
itself needed no changes. `<MobileGridToggle>` (the mobile segmented-toggle fallback,
`components/ui/mobile-grid-toggle.tsx`) and `<TermPicker>` (`components/ui/term-picker.tsx`)
were relocated from Gradebook's own `_components/` into `components/ui/` at the same time,
for the same reason `web/lib/terms/terms.ts` was relocated out of `web/lib/gradebook/` — a
second, unrelated feature needing a component is exactly the point a feature-owned path
stops making sense.

**Shape:** a horizontally-scrollable `<table>` with a sticky first column (row identity —
here, student name, itself a link) and a sticky header row (column identity — here, each
assessment, itself a link to that assessment's entry screen). Cell values render in Geist
Mono (§3 — a mark is "a number a bursar might paste"). Uses only existing tokens: border/
surface/surface-raised for zebra striping, `rounded-2xl` container, existing text tokens.
**No new colour, spacing, or radius token.**

**Mobile (below `md`):** the grid never renders on a phone — no horizontal-scroll table,
ever (§8.4's mobile-first discipline). It collapses to two `<List>` views instead (one
row-identity-first, one column-identity-first), reachable via a segmented toggle. This is
the mobile *pattern* for any future 2-axis grid, not a one-off for Gradebook specifically.

**Accessibility:** a real `<table>` with `<th scope>` on both the sticky column and the
header row, so the row/column relationship is announced correctly — never a styled `<div>`
grid. Provenance/status badges inside cells are always text, never colour-only (§10),
consistent with every other status surface in this document.

**Deliberately not decided here — flagged as its own future decision, not drift:** whether
a future numeric surface (this grid, or anywhere else a value could be judged "good" or
"bad") ever gets colour-coding — e.g. a failing mark in red. Gradebook's own design pass
recommended against it for v1.00 (a mark is a fact on a child's record, not an alert;
principle 3, "boring is a feature") and none exists today. If this is ever wanted, it
needs a real token decision plus a non-colour redundant signal (§10) — not an ad hoc
`text-danger` dropped into a cell.

Built exactly to this spec (2026-07-27): a real `<table>`, sticky first column AND sticky
header row (both `position: sticky`, no JS), `<th scope="row">`/`<th scope="col">`, Geist
Mono cell values, `—` (muted) for a blank cell, `hidden md:block` so it structurally cannot
render below `md` — the caller (Gradebook Screen 2,
`web/app/(app)/gradebook/[classId]/page.tsx`; Attendance Screen 3,
`web/app/(app)/attendance/[classId]/history/page.tsx`) supplies the two `<List>` fallback
views for small screens itself; this component has no opinion on what replaces it there. No
new colour/spacing/radius token, as specified. The grade-band-colour question above remains
undecided and out of v1.00, exactly as flagged.

### 6.8 Per-student status selector — Status: BUILT → `web/components/ui/status-select.tsx`

New pattern from the Attendance design pass (2026-07-27, spec §8) — the one genuinely new
*component* pattern that build needed. A compact segmented **radio group** of four status
chips (Present/Late/Absent/Excused), bound to one student's attendance for one day
(Attendance Screen 2 — the register). Deliberately **not** `<FilterPill>` (§6.5): a
`FilterPill` is a filter, this is a single-select radio bound to a record, and a status chip
must be a real `<input type="radio">` inside a real `role="radiogroup"`, never a
toggle-looking `<button>` — the same "a control must announce its role" discipline §6.5
already established. `aria-label` on the group is `"{studentName}, attendance"`, so a screen
reader announces "Aisha Patel, attendance: Present, selected; Late; Absent; Excused" (§10).
`min-h-11` on every chip below `md` — the one screen in the product used one-handed, standing
up, so this is non-negotiable here specifically, not just the usual mobile courtesy.

**Contrast decision, recorded exactly as specified:** the selected chip is a **tinted**
selection (`bg-{status}/10 text-{status} border-{status}`), never a solid fill. A solid
`--warning` fill with white text sits at a bare ~4.5:1 AA pass — the exact "technically
passes but I don't trust it for a control tapped all day" case this document's contrast
discipline refuses. The tinted pattern keeps the coloured text on white (`#b45309` on white
≈5.9:1, `#166534` ≈6.4:1, `#b91c1c` ≈5.9:1 — all comfortably clear of AA) and reuses the
exact grammar `<TierBadge>` (§6.6) already established (`bg-tier/10 text-tier`) — no new
colour token. Present → `--success`, Late → `--warning`, Absent → `--danger`. Excused
deliberately does **not** join that red/amber/green vocabulary (`border-border-strong
bg-surface-raised text-foreground` instead) — it's a reason given, not a severity, so giving
it a fourth "status colour" would misleadingly imply a scale Excused isn't part of.
Unselected chips: `border-border text-muted` (matches `<FilterPill>`'s own inactive state).

Same letter+colour+label vocabulary (P/L/A/E) is reused, via a small shared
`ATTENDANCE_STATUS_META` map (`web/lib/attendance/status-meta.ts`), by the §6.7 history grid's
cells and the student attendance screen's "days not present" list — one place the
letter/colour/label triple is defined, not three ad hoc copies.

---

## 7. AI-native translation

CLAUDE.md's non-negotiable: *"if a feature would look the same without AI, it is not
designed yet."* This section is that translation exercise for the one AI-touching surface
that exists today — report-comment generation — plus the pattern every future AI surface
should follow.

### 7.1 Generation is inline, in context — confirmed as the pattern

`web/app/(app)/students/[studentId]/report/page.tsx` already does this right: pick a
student and class (already selected, via the enrolment context, not re-entered) → type
notes in a textarea on the same page → click Generate → the draft appears below, in the
same page, not a separate mode, not a chat surface. **This is the default pattern for every
future AI surface in Escolent, not a one-off.** A floating "ask AI" box or a persistent chat
panel is, per `product-designer`'s own refusal list, "the bolted-on pattern CLAUDE.md warns
against, wearing a different hat" — it would require the teacher to re-establish context
(which student, which class, which term) that the report page already has for free. Nobody
types anything twice, including context.

### 7.2 The state machine's visual language

**Status: BUILT → `web/app/(app)/students/[studentId]/report/page.tsx`.** v1.0 called this
"not built yet" — that was already stale by the time this v1.1 audit ran. The full pattern
below is live, wired into the actual page; this section is now a description of the
reference implementation, not a spec for unbuilt work. When you touch this page, read the
code, not this prose — the prose here can drift, the code can't.

**A left-border accent on the content card, encoding state by colour AND pattern** — see
[§2.3](#23-provenance-accent-mapping-ai-content-state-machine) and
[§6.4](#64-state-accent-bar-draftapprovedpublishedrejected--implementation-note). Built as
`stateAccentClass()` + `.state-accent-*` (`globals.css`), applied to the draft card's
absolutely-positioned left strip. Colour alone is never sufficient (§10) — pattern (dashed vs
solid) carries the same information for anyone who can't distinguish the colours.

**v1.2:** `statusBadgeVariant("draft")` returns the new `"draft"` `<Badge>` variant
(§6.5) — dashed border, no fill, same `border-strong` token — instead of the old plain
`"neutral"` fill. This is the propose-and-confirm grammar's own dashed-outline convention
(§2.6/§6.6, `<TierBadge>`'s `value-signal` tier) applied to the report page, so a batch of
mapped CSV columns and a batch of report drafts say "not fully trusted yet" the same way.

**Approval attribution as a first-class element.** Built as `<ApprovalMark>` (a filled
`--success` circle-check) + `text-sm text-foreground` "Approved by {name} on {date}",
positioned directly under the state badge. `{name}` resolves to "you" or a real staff-roster
name, never a generic "a colleague" when a real name is available.

**A distinct "edited" indicator when `edited_body` diverges from `body`.** Built: a
`text-xs text-subtle` line with a pencil glyph, "✏️ Edited — this is not the AI's original
wording," shown whenever `edited_body` is set and differs from `body`.

**Known data-model gap, flagged rather than fabricated:** the `ai_content` table (per
`AiContentRow` in the report page) has `approved_by`/`approved_at` but **no
`edited_by`/`edited_at`** — so "edited" can be shown as a fact, but not attributed to a
specific person or time without a migration. This document specifies the pattern; it does
not invent columns that don't exist. Recommend `edited_by`/`edited_at` as a small future
migration if per-edit attribution turns out to matter (it likely will — a Deputy Head who
edits a teacher's draft is a fact worth keeping, same reasoning as `approved_by`).

**Generation-complete vs decision-made are visually distinct events.** A fresh draft
appearing after Generate gets `animate-fade-in` (§5.2) — neutral, "this is new." An
approve/reject/publish action gets `animate-state-flash` (§5.3) — a one-time colour pulse
tied to the decision. Don't conflate the two: one is the AI finishing a task, the other is a
human making a call. They should not look the same.

**The one real gap this v1.1 audit found: no in-flight generation feedback — now fixed.**
Status: BUILT → `web/components/ui/submit-button.tsx` +
`web/components/ui/generation-progress-bar.tsx`. "Generate comment" used to give zero visual
feedback for the several seconds `ai.run()` takes — no spinner, no disabled state, no
double-submit guard, and the `--animate-shimmer`/`--animate-indeterminate` tokens sat
defined-but-unused in `globals.css`. `<SubmitButton>` (disabled + `aria-busy` + spinner +
label swap, via `useFormStatus`) and `<GenerationProgressBar>` (the indeterminate bar,
rendered only while pending) close this — and, because `<SubmitButton>` is generic, every
other Server-Action form in the product picked up a pending state in the same stroke, not
just this one AI surface.

### 7.3 CRUD stays boring, on purpose

`web/app/(app)/classes/page.tsx` and `web/app/(app)/students/page.tsx` are plain bordered
forms, no client JS, no fluid interaction. **This is correct and matches design principle
3 ("boring is a feature") — do not redesign these to be fancier for its own sake.** The only
change either page gets from this pass is inherited automatically from the shell (the new
sidebar) and the radius bump (`rounded-lg` → `rounded-2xl`, §4) — no content or layout
change.

**Flagged for a future product-manager pass, not designed here:** adding a student
(`web/app/(app)/students/page.tsx`) and enrolling them in a class are currently two
separate steps — add student, then a second form appears to enrol. Grounded in the
company's own one-sentence promise ("you will never type the same thing twice") and design
principle 1 ("nobody types anything twice") — enrolment isn't re-typed data exactly, but it
is a second deliberate action for something that, in the common case (a new student joining
mid-year, enrolled in exactly the classes their year group takes), could plausibly be one
fluid step: add a student **and** pick their class(es) in the same form, defaulting
sensibly. Not designed here because it needs a real product-manager pass on what "sensible
default classes" means for a given school's structure — flagged, not decided.

---

## 8. The dashboard + shell redesign spec

**This is the buildable spec for the next engineering task.** Scope boundary, stated
explicitly: `web/app/(app)/classes/page.tsx`, `web/app/(app)/students/page.tsx`, and
`web/app/(app)/students/[studentId]/report/page.tsx` **do not change their content in this
pass.** They only change visually as a side effect of the shell redesign (new sidebar
wrapping them, new card radius via the shared token). This is a deliberate scope boundary
the Architect has already confirmed, not an oversight — the AI state-machine work in §7.2
is a separate, future task.

### 8.1 The shared shell — `web/app/(app)/layout.tsx`

**What doesn't change:** `AppLayout` stays an `async` Server Component. The comment already
in the file is correct and stays true — `getCurrentMembership()` is the guard, every route
under `(app)` inherits it, no page below needs to repeat the check.

**What changes:** the sidebar becomes the navy `--chrome` surface, and active-route
highlighting — currently **completely absent**, every link looks identical regardless of
page — gets added.

**Why this needs a small client component, and where the line sits:** active-route
highlighting needs `usePathname()`, which needs `"use client"`. `AppLayout` itself must stay
a Server Component (it's the auth guard, and awaiting `getCurrentMembership()` inside a
Client Component isn't how this should work). Extract the nav itself into a small client
component, e.g. `web/app/(app)/_components/sidebar-nav.tsx`, that receives already-known
server data as plain props (`schoolName`, `email`, `role`, `canInvite: boolean`) and only
uses `usePathname()` internally for the active-state comparison. `AppLayout` computes
`canInvite` from `isAdminRole(membership.role)` exactly as it does today and passes it down
— no auth logic moves into the client component.

**Active-route matching rule:** `/dashboard` matches exactly. `/classes`, `/students`,
`/settings` match by `pathname.startsWith(...)` — so a teacher on
`/students/abc123/report` sees **"Students" highlighted**, not nothing. This matters:
without prefix matching, the one page most staff spend the most time on (the report page)
would show a shell with no active indicator at all, defeating the point of adding one.

**Illustrative structure** (for the engineer building this — not a literal diff):

```tsx
// web/app/(app)/layout.tsx — structure, illustrative
export default async function AppLayout({ children }) {
  const membership = await getCurrentMembership();
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col justify-between bg-[var(--chrome)] px-4 py-6">
        <div>
          <div className="mb-8 px-2">
            <p className="text-lg font-semibold text-[color:var(--chrome-text-active)]">Escolent</p>
            <p className="mt-0.5 text-sm text-[color:var(--chrome-text-inactive)]">{membership.schoolName}</p>
          </div>
          <SidebarNav canInvite={isAdminRole(membership.role)} />
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--chrome-border)] px-2 pt-4 text-sm">
          <p className="truncate text-[color:var(--chrome-text-inactive)]">{membership.email}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--chrome-text-inactive)]">
            {membership.role}
          </p>
          <form action={logout}>
            <button className="text-left text-[color:var(--chrome-danger)] hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="flex-1 px-8 py-8">{children}</main>
    </div>
  );
}
```

```tsx
// web/app/(app)/_components/sidebar-nav.tsx — structure, illustrative
"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", exact: true },
  { href: "/classes", label: "Classes", exact: false },
  { href: "/students", label: "Students", exact: false },
];

export function SidebarNav({ canInvite }: { canInvite: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <nav className="flex flex-col gap-1 text-sm">
      {LINKS.map((l) => (
        <NavItem key={l.href} href={l.href} label={l.label} active={isActive(l.href, l.exact)} />
      ))}
      {canInvite && (
        <NavItem href="/settings/invites" label="Invite a colleague"
          active={isActive("/settings", false)} />
      )}
    </nav>
  );
}
```

Class strings for `NavItem`'s active/inactive states are exactly as specified in
[§6.3](#63-nav-item-chrome-sidebar--see-8-for-full-shell-spec).

### 8.2 The dashboard page — `web/app/(app)/dashboard/page.tsx`

**Information architecture stays exactly as-is** — the onboarding checklist (create a class
→ add a student → enrol) is not being redesigned in this pass. Only its type scale, card
radius, and load transition change.

**Header:** `{membership.schoolName}` moves from `text-2xl` to the product scale's page
title, `text-xl font-semibold tracking-tight text-foreground`. The "Signed in as…" line
stays `text-sm text-muted`.

**The checklist card:** `rounded-lg` → `rounded-2xl` (§4). Padding stays `p-5`–`p-6`. **Do
not** apply `CARD_SURFACE`'s hover-lift/glow to this card — per the rule in
[§6.2](#62-cards--two-kinds-not-one), it holds three clickable links, it is not itself one
clickable target.

**Load transition:** wrap the page's top-level container in `animate-fade-in`. Since this
is a Server Component, the fade-in plays on every navigation to the page — that's correct,
not a bug: a page's initial paint is itself a state change ("this content just arrived"),
consistent with the transition-motion rule in §5.1, not an idle/ambient effect (it never
repeats or loops once mounted).

```tsx
<div className="flex max-w-2xl flex-col gap-8 animate-fade-in">
  {/* existing content, unchanged structurally */}
</div>
```

**`StepBadge`:** unchanged visually. Add `aria-hidden="true"` to the `✓`/number glyph and a
sibling visually-hidden label so a screen reader announces "Step 1, complete" rather than
just the glyph — see [§10](#10-accessibility-minimums).

### 8.3 New files needed for the four states (currently missing entirely)

Neither `web/app/(app)/` nor `web/app/(app)/dashboard/` has a `loading.tsx` or `error.tsx`
today — confirmed by listing the directory. That means right now: a slow membership/count
query shows nothing (a blank tab) until it resolves, and any thrown error (a transient
Supabase blip, not an auth failure — `getCurrentMembership()` already redirects auth
failures to `/login`) falls through to Next's default, unstyled error boundary. Both are
in scope for this pass, since a screen isn't spec'd until all four states are — see §9.

**`web/app/(app)/dashboard/loading.tsx`** — a static skeleton, no shimmer needed at this
scale (this is a data fetch measured in tens of milliseconds normally, not an 8-second AI
call — see §9 for the distinction): two grey placeholder blocks matching the header and
checklist card's shape, `bg-surface-raised`, `rounded-2xl`, `animate-pulse` (Tailwind's own
built-in utility, already reduced-motion-safe by default via Tailwind's own CSS).

**`web/app/(app)/error.tsx`** (segment-level, covers every page under the shell) — plain
copy, a retry button using Next's provided `unstable_retry()`, and the support email as a
fallback. Exact copy in [§9](#9-the-four-states--the-standard-every-screen-is-held-to) and
[§11](#11-copy-tone).

### 8.4 The mobile shell — Status: BUILT → `web/app/(app)/_components/mobile-shell.tsx`

**This was the single biggest gap this v1.1 audit found**, and the one §12 (v1.0) flagged
but didn't build against: the shell rendered a fixed, non-collapsing `w-60` (240px) sidebar
at **every** viewport width, leaving ~71px of usable content on a 375px phone. Every
authenticated page inherited this; only login/signup (which render outside the shell) were
mobile-safe.

**Breakpoint: `md` (768px), Tailwind default — no custom breakpoints.** Below `md`: a sticky
top bar (hamburger + wordmark) and, on tap, an off-canvas left drawer. At `md`+: the original
persistent rail, unchanged except `hidden md:flex`.

**Not a bottom nav, deliberately.** The nav is admin-weighted (Dashboard, Classes, Students,
Import students, Invite a colleague) — a bottom nav would over-elevate occasional admin
tasks and caps at ~5 items with no room to grow. The mobile-primary personas (a teacher
taking a register, a parent) are the separate Expo apps (CLAUDE.md's technical spine); this
web shell is desktop-primary with a mobile *fallback*, and a hamburger drawer is the
zero-training pattern for that.

**The drawer reuses every `--chrome` token and the exact same `<SidebarNav>` the rail uses**
— same navy surface, same nav items, just re-parented behind a `--overlay` scrim (§2.2 adds
`--shadow-overlay`/`--overlay` for exactly this). `<SidebarNav>` gained one new optional prop,
`onNavigate`, so the drawer can close itself on a real navigation click; the desktop rail
simply doesn't pass it.

**Accessibility (the one genuinely new interactive widget in the product, keyboard-complete
from day one):** `role="dialog"` + `aria-modal="true"`, focus trapped while open, **Esc
closes**, focus **returns to the hamburger** on close, hamburger carries
`aria-expanded`/`aria-controls`, body scroll locked while open. Drawer entrance uses the
existing `animate-fade-in` (§5.2) — user-triggered, so it's transition motion, not ambient —
rather than a new custom transform transition; this reuses infrastructure already
reduced-motion-safe instead of adding a second animation to maintain.

**Per-screen fixes** (the shell fix resolves ~80% automatically, since every page is already
a single centered column): students/invites' side-by-side inputs stack below `sm`
(`flex-col gap-3 sm:flex-row`); the import **map** screen's CSV-header-beside-select row —
the one outright horizontal-scroll trigger found — stacks the same way; the import
**review** screen's field grid is `grid-cols-1 sm:grid-cols-2 md:grid-cols-3` (was
`grid-cols-2 sm:grid-cols-3`, cramped even before the shell squeeze); the report page's
mono generation-metadata line stacks below `sm`. Touch targets below `md`: interactive
controls get `min-h-11` (44px) — see `<FilterPill>` (§6.5) for the concrete pattern.

---

## 9. The four states — the standard every screen is held to

Restated per `product-designer`'s own refusal list: a screen spec missing any of these four
is not signed off. For the dashboard + shell specifically:

### Empty (new school, nothing set up yet)
`hasClasses` and `hasStudents` both false. All three checklist steps show the unfilled
`StepBadge` (border, number). Copy is encouraging, not clinical — see §11 for the exact
words, unchanged from today's copy, which already gets this right.

### Loading
Two sub-cases, genuinely different, and conflating them would be a mistake:
- **The dashboard's own page load** (membership + count queries): near-instant in
  practice, but never assume — `web/app/(app)/dashboard/loading.tsx`, a static grey
  skeleton (§8.3), no motion beyond Tailwind's own `animate-pulse`.
- **An AI generation in flight** (the report page's Generate button, up to several
  seconds): this is where the `indeterminate`/`shimmer` exception from §5.4 applies — a
  bounded, looping busy-indicator, replaced the instant the response arrives, with a
  static "Generating…" fallback under reduced motion. (Out of this pass's build scope —
  the report page isn't touched here — but documented so the next task that adds a
  generation-loading state doesn't invent its own pattern.)

### Error
Plain English, what broke, what to do — no stack traces, no error codes, ever.

> **Something went wrong loading your dashboard.**
> This isn't something you did — try refreshing the page. If it keeps happening, email
> [support@escolent.com](mailto:support@escolent.com) and we'll take a look.
>
> `[ Try again ]` `[ Email support ]`

`[ Try again ]` calls Next 16's `unstable_retry()` (the renamed `reset()` prop — confirmed
against the vendored docs, not assumed). `[ Email support ]` is a plain `mailto:` link — no
ticketing system to log into, no form to fill in twice. Status: BUILT →
`web/app/(app)/error.tsx` (covers every page under the shell) and, as of v1.1,
`web/app/(auth)/error.tsx` (the `(auth)` group — login/signup/logout — had no boundary at
all before this revision).

### Full (1,400 students, 12 years of history)
The dashboard's two count queries (`hasClasses`, `hasStudents`) only ever evaluate to a
boolean — student/class *count* never renders as a number anywhere on this page, so nothing
about this screen's layout changes whether a school has 3 students or 30,000. Confirmed:
no scaling risk here. The real "full" question for this page is an information-architecture
one, not a visual one — see [§12](#12-open-questions-flagged-not-decided).

---

## 10. Accessibility minimums

- **Touch targets:** minimum 44×44px for anything tappable. Nav items already meet this
  (`py-2.5` + line-height comfortably clears it); verify buttons and pill filters do too.
- **Focus-visible on everything interactive**, using the surface-correct ring token — see
  the judgment call in §2.2.1 about why `--chrome-ring` exists separately from `--ring`.
- **Colour is never the only signal.** The AI state machine (§7.2) encodes state by colour
  *and* pattern (dashed vs solid) *and* the text badge itself — three redundant signals, not
  one.
- **Icon-only elements need a text alternative.** The `StepBadge` glyph (§8.2) gets
  `aria-hidden` plus a visually-hidden sibling label ("Step 1, complete" / "Step 1, not yet
  done") so a screen reader doesn't just announce a checkmark or a bare number with no
  context.
- **Keyboard navigation:** every interactive element in this spec is a real `<a>`,
  `<button>`, or `<form>` — true today in `web/`, stays true; nothing here introduces a
  div-with-an-onClick.
- **Reduced motion:** every animation this document adds (`fade-in`, `state-flash`,
  `shimmer`, `indeterminate`) has a `prefers-reduced-motion: reduce` fallback specified
  in §5 — none are decorative, all degrade to a static, legible end state.

---

## 11. Copy tone

Plain English. No jargon. A bursar must understand every word, first read, no tooltip.

**Do:**
- "Something went wrong loading your dashboard." / "This isn't something you did."
- "Try again." / "Email support."
- "Draft — not yet reviewed." / "Approved by [name] on [date]." / "Edited — this is not
  the AI's original wording."

**Don't:**
- Never surface internal names to a user: `content_type`, `ai_content`, `RLS`, error codes,
  stack traces, HTTP status numbers.
- Never say "AI generation" to a teacher when "draft" or "comment" says the same thing in
  a word they already use.
- Never blame the user for an error the system caused ("An error occurred" reads as neutral
  but unhelpful — say what happened and what to do next, every time).

---

## 12. Open questions flagged, not decided

Per `product-designer`'s own principle — "you are suspicious of dashboards" — one real
question this pass surfaces but does not answer, because it needs a `product-manager` pass
on real school workflows, not a designer's guess:

**What does the dashboard show once a school is past onboarding?** Today, and unchanged by
this pass, the dashboard shows the same three-step checklist forever — "Create a class ✓,
Add a student ✓, Enrol a student ✓" — even for a school with 1,400 students and 12 years of
history, where every step has been checked for a decade. That's not a bug in this pass (the
IA is explicitly out of scope here), but it is a real gap: a school past setup gets zero
value from this screen. Landing's own hero mockup (`landing/app/page.tsx`'s
`DashboardMockup`) already imagines what a steady-state dashboard could show — a reports-
approved-this-term progress card, an attendance number, a support-flags count, a recent-
activity feed — none of which exist in the product yet. Worth a `product-manager` pass:
does the dashboard become genuinely different once `hasClasses && hasStudents` has been true
for, say, 30 days, and if so, what's actually useful there versus what's just decoration
borrowed from a marketing mockup?

~~**The shell's fixed 240px sidebar has no responsive/mobile behaviour**~~ — **RESOLVED in
v1.1, see [§8.4](#84-the-mobile-shell--status-built--webappappcomponentsmobile-shelltsx).**
This was flagged here in v1.0 as an open question rather than built against; the v1.1 audit
made it the top-priority fix. Kept here, struck through, as the record of when and why it
moved from "flagged" to "built" — not deleted, since that history is exactly what this
section exists to preserve.

---

## 13. Changelog

Replaces the frozen "v1.0, written 2026-07-21" framing — this doc is living, not a one-time
artifact. Going forward: when a `SPEC` pattern ships, flip its tag to `BUILT → <path>` in the
same PR, same discipline as this entry.

**2026-07-27 — v1.2.** The full creative-reimagining build (Stages 2-9 — Stage 1 was
landing-only, outside this doc's `landing/` boundary per §1). Several sections below were
already informally tagged "New in v1.2" as each stage shipped; this entry is the formal
record tying them together:
- Auth/first-run visual tier (§2.5) and the propose-and-confirm tier tokens (§2.6) — new
  `--auth-navy`/`--auth-radial`/`--tier-*` tokens, plus the `<Logo>` primitive
  (`web/components/ui/logo.tsx`, §2.2.2) with a `tone="mono"` variant that resolved the
  "blue mark on navy reads muddy" flag from v1.1.
- Auth screens, Direction B "Deep Field" 50/50 split (login/signup), plus the anon-safe
  `resolve_invite_preview()` RPC and its `check_rls_coverage()` allowlist entry.
- The remaining app-shell text wordmarks swapped to the real `<Logo>` mark, completing
  §2.2.2's resolution.
- `onboarding_state` — a new table, RLS scoped by both tenant AND per-user (stricter than
  most tables here), replacing the old count-derived onboarding checklist with a real state
  machine (`resolveOnboardingCard()`).
- The fresh conversational onboarding wizard (class → teacher → students → report → done),
  reusing every existing write action unchanged — critically `generateReport`, so the
  teacher-in-the-loop guarantee is inherited, not re-derived.
- The propose-and-confirm shared grammar (§6.6, BUILT): `<TierBadge>` + `<ProposalSuggestion>`
  + `<ConfidenceFlagRow>` + `<BlockingNotice>`, retrofitting the import map/review screens to
  surface data (`MappingProposal.tier`, `blocksCommit`) that already existed but was
  invisible. Guardian `ambiguous_student` pick-one disambiguation deliberately deferred —
  needs new backend plumbing, not a retrofit.
- The import-fork onboarding continuation: a school that imports its records instead of
  starting fresh now reaches the same `class → teacher → students → report → done` steps
  and a real `completed_at`, closing a dead end where the "Get your school set up" card
  never went away for that path — no migration, reusing the existing step vocabulary.
- §2.3's provenance-accent table corrected from "not built yet" to `BUILT`, and the report
  page's `draft` status `<Badge>` (§6.5) now carries the dashed-outline pattern directly on
  the readable pill — the same convention `<TierBadge>`'s `value-signal` tier uses — instead
  of the dashed cue living only on the decorative accent strip (§6.4/§7.2). Purely additive:
  `report/actions.ts`, the `expected_body` stale-write guard, and the
  `ai_content_enforce_state_machine` DB trigger were not touched.
- Known issue, flagged not fixed: the import review page's live-recomputed "possible
  duplicate" flag can self-match an already-committed row against its own `students` table
  record (`fetchDuplicateCandidates` doesn't exclude the row being checked) — cosmetic only,
  inflates the "What we found" category counts for a committed batch, does not affect what
  gets committed or any persisted status.

**2026-07-27 — v1.1.** Full mobile/AI-native/component-states audit (three parallel
code-level agents + a `product-designer` pass), Claude Design mockups produced for every
token/component/pattern below, then implemented:
- Mobile shell built (§8.4) — the top-priority fix; the shell had zero responsive behaviour
  before this revision (one `sm:` class existed in the entire product app).
- §7.2's AI content provenance machine corrected from "not built yet" to `BUILT` — it had
  already shipped, undetected by this doc, before this audit.
- The one real AI-native gap found (no in-flight generation feedback) fixed via
  `<SubmitButton>` + `<GenerationProgressBar>` (§7.2), which also gave every other
  Server-Action form in the product a pending state in the same stroke.
- New shared component library, `web/components/ui/` (§6.5) — did not exist before.
- New elevation/overlay tokens (§2.4) for the drawer and future dialogs/popovers.
- §9's `unstable_retry()` correction (v1.0's copy still showed the pre-Next-16 `reset()`
  name), and a new `(auth)` group error boundary (had none before).
- Every `Status:` tag added in this revision reflects what was verified against the actual
  code at time of writing, not assumed from the previous version of this document.

**2026-07-21 — v1.0.** Initial version: colour tokens (`--chrome` navy family + computed
contrast), type/spacing/radius scales, motion philosophy, a partial component section, the
AI-native translation spec, the dashboard+shell buildable spec, the four-states standard,
accessibility minimums, copy tone, and open questions.
