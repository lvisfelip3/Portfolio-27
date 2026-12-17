# DESIGN.md · Portfolio 26 "Blueprint"

Read this before you touch any UI in this repo. It is the design system, the architecture of the
two-sided page, and the rules that keep both sides in step. If something here disagrees with the
code, the code is the truth: fix this file in the same change.

---

## 1. The idea in one paragraph

The page has two sides. **Served** is the finished portfolio a visitor uses. **Blueprint** is the
same page drawn as a spec: outlined type, redline measurements, component names, the real stack.
Both sides are rendered at the same time, stacked exactly on top of each other. A draggable
**inspector lens**, a diamond, shows the other side through it; a click on it floods it across the
screen and swaps which side is on top. The page has two moving objects and each does one job: the
**glass disc** (a circle) is the toy that bends what it crosses, the **lens** (a diamond) is the
window to the other side. The message: "I care how it is built, and here is the proof." Every
annotation on the blueprint side must therefore be true.

- Source design: claude.ai design canvas *Portfolio · discovering the blueprint*, artboard
  **B2 · Two-way lens + 3D work** (home page) and **3D · Product build (template)** (build pages).
  About comes from artboard **A · Seam stage**. Experience was added in this repo. The hero glass
  disc comes from the *Twin Worlds Concepts* canvas, artboard **Hero disc · liquid glass**.
- Design system: **Seam** (tokens and component classes ported into `src/styles/`).
- Dials: **ENERGY 3 / RHYTHM 2 / MOTION 3**. Bold type and one loud hue; sections vary in
  composition; motion is part of the concept (lens tour, flood switch, 3D explode on scroll), and
  all of it stops under `prefers-reduced-motion`.

Naming: Seam calls the finished side **ready**. This repo calls it **served** everywhere (tokens,
`data-theme`, the `Mode` type, UI labels). Same values, one name. Do not reintroduce "ready".

---

## 2. Stack and commands

| What | Version | Notes |
|---|---|---|
| Astro | 7.4 | Static output. Node **>= 22.23.4** (`.node-version`; use fnm). |
| Lenis | 1.3 | One instance, `src/scripts/smooth-scroll.ts`. |
| three | r187 | Only in the 3D stacks, lazy-loaded as its own chunk. |
| Fonts | fontsource | Bricolage Grotesque (variable), Geist (variable), IBM Plex Mono 400/500. |

```sh
astro dev --background      # dev server (see AGENTS.md); astro dev status | logs | stop
npm run check               # astro check: types + templates. Must be 0 errors.
npm run build               # static build into dist/
```

On this machine the default `node` may be older than 22.23.4. Run through fnm:
`fnm exec --using=22.23.4 -- node node_modules/astro/bin/astro.mjs <command>`.

---

## 3. File map

```
src/
  styles/
    tokens.css         Seam tokens. The ONLY place raw colour values live. Themes: served, blueprint.
    seam.css           Seam component classes (seam-btn, seam-spec, seam-chip, seam-gap, seam-box, ...).
    global.css         Base, layout primitives (.wrap .sec .sec-head .btns .hitw), reveal, [hidden].
  data/
    site.ts            Name, lede, email, socials, about copy, nav, the site's own stack.
    projects.ts        Project records: screens, KPIs, outcome (served) + layer stacks (blueprint, 3D, build pages),
                       and per layer the business `decision` (served side of the build page).
    experience.ts      Roles.
  components/
    blueprint/
      mode.ts          type Mode = 'served' | 'blueprint'; TwinComponent.
      SeamView.astro   THE two-mode component: renders twins, layers, lens, ripple, live region.
      ModeSwitch.astro Served | Blueprint toggle + "bring the lens back" button (header, only while docked).
    seam/              Design-system primitives, most of them mode-aware.
      Icon.astro + icons.ts, Spec.astro, Chip.astro, Measure.astro,
      TwinButton.astro, TwinLink.astro, SectionHead.astro
    sections/          Twin sections: Hero, Work, Experience, About, Contact, SiteFooter. SiteHeader (not a twin).
                       WorkShow (served panel: screens, KPIs, outcome) and WorkSpec (blueprint panel: layer legend) belong to Work.
                       BuildIntro, BuildLayers, BuildOutro: the build page's twins (they take `project` too).
  layouts/BaseLayout.astro   <html>, fonts, CSS, Lenis + reveal scripts, skip link. `twin` (home page): start on the saved side.
  pages/
    index.astro        Header + <SeamView sections={[Hero, Work, Experience, About, Contact]} footer={SiteFooter} />
    build/[slug].astro "How it's built", one page per project, two sides: <SeamView sections={[BuildIntro, BuildLayers, BuildOutro]} props={{ project }} />.
  scripts/
    seam-view.ts       <seam-view> custom element: mode, lens, flood switch, intro tour, hold-to-dig timing.
    lens-depth.ts      Depth layers under the lens: measures the served page, draws structure and source on one canvas.
    seam-events.ts     seam:request / seam:change event contract.
    view-prefs.ts      Visitor prefs (glass disc out or at home, lens floating/docked, last side, tour seen, disc grabbed): localStorage
                       + html[data-glass|data-lens|data-start]; ?mode= (startMode, rememberMode).
    smooth-scroll.ts   Lenis + in-page anchor handling + --header-h.
    reveal.ts          [data-rv] reveal on scroll (rect-based, see 8.2).
    entry.ts           First-load order: ENTRY timings (disc 600ms, its fall 1300ms, lens 2300ms, fallback 6900ms, drag hint 4000ms idle) and INTRO_DONE.
    work.ts            Work section: project picker, twin sync, panel swap, screenshots, lazy 3D.
    hero-glass.ts      Hero glass disc and its home: one physics sim (fixed, whole viewport) driving the served glass and the blueprint drawing.
    hero-glass-config.ts  Disc radius, refraction, map scale, restitution, scroll push, home, throw and split. Labels read from here.
    glass-optics.ts    canRefract() (shared by disc and island) and ISLAND: the header island's bezel, pull, map scale, frost.
    header-glass.ts    Header island: data-scrolled, island width, its displacement map, rim light, blueprint measurements.
    nav-pill.ts        Header nav: scroll spy (aria-current) and the travelling pill (spring), plus its blueprint readout.
    build-page.ts      Build page: measures the scroll once for both sides (how far the stack has opened, which step is in the middle),
                       highlights the step on both sides, swaps the served screen, drives the deck; loads three on page load.
    stack/kit.ts       three.js stack kit: buildStack, layoutStack, disposeStack, readPalettes, orbit.
    stack/work-stack.ts   Blueprint-only stack for the Work section: layer cards, hover to slide a layer out.
    stack/layer-art.ts    The card on each layer, a DOM element (inline SVG + <img>, blueprint tokens): screen, tree, flow, er, cluster.
    stack/logos.ts        Monochrome technology marks (24 x 24 paths). Generated from simple-icons, Remix Icon, MDI.
    stack/deck.ts         The deck shared by Work and build pages: cards over layers (placeCards), slide-out pose, fade, resting hit test, labels.
    stack/build-stack.ts  Build page deck (blueprint): top-down to spread by scroll; the step in view slides its layer out, hover overrides.
```

---

## 4. Tokens (`src/styles/tokens.css`)

Every layer that paints a side carries its own `data-theme`, so tokens resolve per layer, never per
page. Components read tokens only. **Never write a hex, rgb or named colour outside `tokens.css`.**
The 3D kit reads the same tokens from the DOM (`readPalettes`), so it obeys this rule too.

### 4.1 Colour

| Token | Served | Blueprint | Use |
|---|---|---|---|
| `--surface` | #f4f1eb warm paper | #0a1330 drafting navy | Page ground. |
| `--surface-raised` | #ffffff | #0f1b45 | Panels, selected project tab, step cards, lens resize dot. |
| `--ink` | #111014 | #e8eeff | Headings and body. 16.8:1 / 15.8:1. |
| `--ink-muted` | #55525c | #9db0da | Eyebrows, meta, captions. 6.8:1 / 8.4:1. |
| `--line` | #ddd8ce | #22346e | Hairlines. Decorative only: never the only edge of a control. |
| `--line-strong` | #111014 | #7fa2ff | Borders that carry meaning: outline buttons, chips, selected tab, mode switch. |
| `--grid` | ink 6% | wire 14% | Drafting grid (`.seam-grid-bg`). Blueprint layers, contact box, 3D stages. |
| `--wire` | #6e6a78 | #7fa2ff | Outlined type, wire buttons, component tags. |
| `--signal` | #ef3054 | same | The one loud hue: primary button, lens ring and tab, disc. **Not for text on paper (3.6:1).** |
| `--on-signal` | #111014 | same | Text on signal. Never white. |
| `--flare` | #fd3e81 | same | Hover of signal buttons. Never body text on paper. |
| `--measure` | #c21839 | #fd3e81 | Redlines: spec pills, gaps, dims, boxes, hit rings, active build step. |
| `--on-measure` | #ffffff | #0a1330 | Text inside measure pills. |
| `--focus` | #111014 | #ffffff | Focus ring: 2px solid, 3px offset, on every interactive element. |
| `--shape-a/b/c` | signal / ink / flare | signal / ink / flare | Shape colours: a is the glass disc tint; b and c are spare (the hero no longer draws swap shapes). |
| `--shadow-lift` | soft drop | 1px wire outline | Project stages only. Blueprint never uses shadows. |
| `--glass-glint/-sheen/-bloom` | white 80/35/70% | same | Hero glass disc rim highlights (served only). |
| `--glass-edge` | ink 12% | same | Hairline inside the glass disc rim. |
| `--glass-fill` | signal 10% | same | Fill of the disc drawing on the blueprint side. |
| `--island-fill` | paper 42% | #0a1330 (opaque) | Header island fill. Served: over bent, frosted backdrop. Blueprint: flat, no glass. |
| `--island-lift` | soft drop | 1px wire outline | Header island edge. |
| `--island-glint/-sheen` | = glass-glint/-sheen | transparent | Header island rim light (served only). |

Palette discipline: two grounds (paper, navy), ink, one accent (signal) plus its hover (flare), and
measure for redlines. Do not add a colour. If you think you need one, you need a token, and that is
a design-system change: update `tokens.css`, this table and the Seam source together.

### 4.2 Type

| Class | Family | Size / line / weight / tracking | Use |
|---|---|---|---|
| `.display-xl` | Bricolage Grotesque | clamp(64px, 9.72vw, 140px) / 0.92 / 800 / -0.045em | The name in the hero. Once per page. |
| `.display-l` | Bricolage Grotesque | clamp(44px, 5vw, 72px) / 0.95 / 800 / -0.04em | Section titles, build page h1. |
| `.display-m` | Bricolage Grotesque | clamp(28px, 2.5vw, 36px) / 1.05 / 700 / -0.03em | Project names, employers, step titles. |
| `.lede` | Geist | 20 / 1.5 / 400 | One or two sentences under a title. Max 30em. |
| `.body` | Geist | 16 / 1.55 / 400 | Paragraphs. |
| `.label` | Geist | 14 / 1.2 / 600 | Buttons, nav. |
| `.spec` | IBM Plex Mono | 12 / 1.4 / 500 / 0.02em | Eyebrows, meta lines, captions, readouts. |
| `.code` | IBM Plex Mono | 12.5 / 1.75 | Code panels. |
| `.micro` | IBM Plex Mono | 11 / 1.2 / 500 | Values inside measure pills only. |

Why these: Bricolage gives the name and titles a drafted, slightly mechanical character that holds
up when outlined; Geist stays quiet for reading; Plex Mono is the drafting-table voice of the
blueprint. Mono is for small technical labels only, never for headings. Eyebrows are lower case
(`01 · selected work`), never wide-tracked upper case.

### 4.3 Space, radius, stroke, layout

- Space: `--space-1/2/3/4/6/8/12/16/24/36` = 4/8/12/16/24/32/48/64/96/144px. Section top padding is
  96 (`.sec`), title to content 48, between projects 64, hero bottom 144.
- Radius: `--radius-0` blueprint boxes (drafting is square), `-s` 4 spec pills, `-m` 12 panels and
  tabs, `-l` 24 stages, `-pill` buttons, chips, switch, lens tab. Blueprint twins of stages use 0.
- Stroke: hair 1px (dims, outlined type), wire 1.5px (icons, ring), seam 2px (lens ring, ripple).
- Layout: `--grid-max` 1280, `--page-x` 48 desktop / 24 at <= 720, `--hit-min` 44,
  `--blueprint-cell` 24, `--header-h` written at runtime from the real header height.

---

## 5. The two modes: SeamView

### 5.1 How it works

`SeamView.astro` takes the section components and renders each one **twice**:

```astro
<SeamView sections={[Hero, Work, Experience, About, Contact]} footer={SiteFooter} />
```

```
<seam-view data-mode="served|blueprint">
  <div data-layers>                                  position: relative
    <div data-layer="served" data-theme="served">     the real page, in flow, takes every click
      <main id="top"> <Section mode="served" /> ... </main>
      <Footer mode="served" />
    </div>
    <div data-layer="blueprint" data-theme="blueprint" aria-hidden="true" inert>
      <Section mode="blueprint" /> ...               absolute, inset 0, on top, pointer-events: none
    </div>
  </div>
  lens (fixed), ripple, role="status" live region
</seam-view>
```

The lens is a diamond; its size `r` is the half-diagonal (centre to vertex). The blueprint layer is
clipped with `clip-path`, recomputed every frame the lens or the page moves:

- mode **served**: `polygon(four vertices)`: blueprint shows only inside the lens.
- mode **blueprint**: `path(evenodd, page rect minus lens diamond)`: blueprint everywhere, served inside the lens.

The lens has **one control**, the diamond itself (a `<button>`; its turned square and the flip tab
at its bottom vertex take the pointer, the corners of its box do not). The tab carries the `flip`
icon: a small diamond, half solid (served) and half open with one construction line (blueprint), mirrored on the blueprint side. A drag inspects. A click (a
press that moves under 5px and lasts under 450ms), Enter or Space flips the page. Escape, on the
blueprint side, flips it back. Plus and minus change its size from the keyboard.

**Depth (easter egg).** Nothing on the page points to it: no label, no hint in the lens's accessible
name. Shaking the held lens (5 sharp reversals, strokes of at least 28px, within 900ms) breaks through
one level; a fresh shake goes one deeper. From the second reversal an inner diamond closes toward the
centre to show it working. Letting go comes back up, so a visitor can never get lost. Page Down /
Page Up do the same with the lens focused (leaving the lens comes back up). Tuning: `SHAKE_*` in
seam-view.ts. `lens-depth.ts` measures the live served layer when a dive starts and draws on
one fixed canvas (z 3), only inside the diamond:

| Depth | Name | What the lens shows |
|---|---|---|
| 1 | blueprint (or served) | The other side, as before. |
| 2 | structure | Every laid-out box of the served page, no text; deeper nesting draws fainter. Tag names on boxes ≥ 72 × 26. |
| 3 | source | Each element's own markup written where it sits, tags in `--measure`, text in `--ink-muted`, at up to the element's own font size (≤ 64px, ≤ 3 lines). Sections show their opening tag. |

The edges of the diamond darken with depth. Nothing is drawn while the lens is at depth 1.

Switching runs: the diamond floods past every viewport corner (720ms, cubic in) -> mode flips ->
diamond ripple -> a new lens opens on the other side with a small overshoot (640ms) -> it lingers
1.6s at full size -> parks at r 76 (52 on phones) bottom-right. On load the lens grows over the hero
name, sweeps across it, then parks. Hover grows the parked lens to its full size and leaving shrinks
it back (near an edge it is drawn pulled inward so the whole diamond and its tab stay in view, and
slides back as it shrinks; `centre()`), eased over ~150ms time constant and capped at 1100 px/s (so a big lens never snaps), after
a 350ms grace period (`EASE_MS`, `MAX_SPEED`, `LEAVE_MS` in seam-view.ts).

**Docked** (`html[data-lens="docked"]`, pref `lens: false`): no lens; the header shows `ModeSwitch`
and a lens button that undocks it. The lens has no dock button any more, so only a pref saved before
this change reaches this state; it is kept so such a visitor still has a switch. A switch then floods
from the header button that was pressed and closes to nothing on the new side. The pref survives
reloads (BaseLayout applies it inline before first paint).

**Starting side.** A page load starts on `?mode=blueprint|served` if the URL has it, else on the last
side saved (`mode` pref), else served. Every switch saves the side and rewrites the URL with
`history.replaceState` (`?mode=blueprint`; served leaves no param), so the address can be shared.
Before first paint, BaseLayout's inline script (only with `twin`) sets `html[data-theme="blueprint"]`
and `html[data-start="blueprint"]`: tokens.css gives every `[data-follow-mode]` element the blueprint
tokens and SeamView shows the blueprint layer whole, so there is no served flash. seam-view.ts then
takes over and removes `data-start`.

Everything outside the layers that should follow the mode carries `data-follow-mode`: SeamView sets
its `data-theme` on every switch. Today that is `<html>` and the header.

### 5.2 Events (`src/scripts/seam-events.ts`)

| Event (on `window`) | Detail | Who |
|---|---|---|
| `seam:request` | `{ mode, from? }` | Anyone asks to switch. Ignored mid-transition. Use `requestMode(mode, from?)`; `from` is where the flood starts when docked. |
| `seam:prefs` | `{ glass, lens }` | View prefs changed. Use `setPref` / `onPrefs` from `view-prefs.ts`. |
| `seam:change` | `{ mode }` | SeamView announces the current mode, once on load and after every flip. Use `onModeChange(fn)`. |

Only one `<seam-view>` per page. Render `ModeSwitch` (via `<SiteHeader modeSwitch />`) only on a
page that has one; it stays `hidden` otherwise so it is never a dead control.

### 5.3 The twin contract (the rules that matter most)

A twin is any component that takes `mode: Mode` and is passed to SeamView. Both renders must:

1. **Produce identical geometry.** Same elements in flow, same classes that affect size, same text.
   Served `<h2 class="display-l">` and blueprint `<p class="display-l seam-outline">` are the same box.
2. **Keep annotations out of layout.** Every blueprint-only element (spec labels, gaps, dims, tags,
   the hero disc drawing) is `position: absolute` inside a `position: relative` parent (`.rel`).
   `Measure kind="box"` and `kind="hit"` wrap content without changing its size.
3. **Keep semantics on the served side only.** Only served renders ids, `aria-labelledby`, headings,
   `<a href>`, `<button>`, form controls, `tabindex`, live regions. Blueprint uses `p`, `span`,
   `div` drawings of them (`TwinButton`, `TwinLink`, `SectionHead` do this for you). Never put an id
   on the blueprint side: it would duplicate the served one.
4. **Hide or show the same things at the same breakpoints**, or hide only absolutely positioned
   annotations. Never let a media query change flow on one side only.
5. **Say true things.** Component tags name the real component (`<Hero />`, `<Work />`), chips name
   the real stack (`site.stack`), spec labels quote real token values. Change a token, change its
   label. Never annotate with numbers that are not in the code.
6. **Put `data-rv` on the same blocks on both sides** so they reveal together (see 8.2).

**When the two sides show different things** (Work's panel: product and results on served, the
stack and its technology on blueprint), do not try to match two different layouts by hand. Render
**both** panels on **both** sides in one grid cell (`grid-area: 1 / 1`), and hide the other side's
panel with `visibility: hidden` (`.is-ghost`, plus `aria-hidden` on the served ghost). The cell is
then max(panel A, panel B) tall on both sides at every width. The ghost on the blueprint side is
drawn without semantics (`live={false}`: divs, no buttons or alt text). Toggle `hidden` on the same
`data-*` hooks on both sides when the content changes. A twin line whose text differs per side
(Work card meta: lead KPI vs stack counts) must be one line on both: `nowrap`, ellipsis, a fixed
`line-height`.

### 5.4 Adding a section

1. Create `src/components/sections/Thing.astro`:

```astro
---
import type { Mode } from '../blueprint/mode';
import SectionHead from '../seam/SectionHead.astro';
import Spec from '../seam/Spec.astro';

interface Props { mode: Mode }
const { mode } = Astro.props;
const served = mode === 'served';
---

<section
  id={served ? 'thing' : undefined}
  class="wrap sec thing"
  aria-labelledby={served ? 'thing-title' : undefined}
  tabindex={served ? '-1' : undefined}
>
  <SectionHead mode={mode} eyebrow="05 · thing" title="Thing" id="thing-title" />
  <div class="thing__body rel" data-rv data-d="1">
    {!served && <Spec variant="tag" class="thing__tag">&lt;Thing /&gt;</Spec>}
    <p class="lede">...</p>
  </div>
</section>

<style>
  /* Elements rendered by child components need :global() under a scoped root. */
  .thing :global(.thing__tag) { position: absolute; left: 0; top: -28px; }
</style>
```

2. Add it to the `sections` array in `src/pages/index.astro` (page order lives there, once).
3. If it should be in the nav, add `{ label, id }` to `nav` in `src/data/site.ts`. Nav links must
   point at sections that exist.
4. Renumber the eyebrows (`01 ·`, `02 ·`, ...) to match page order.
5. Run the parity check below at 1440, 900 and 375 wide. All zeros or it is not done.

### 5.5 Parity check (paste in the browser console)

```js
const s = document.querySelector('[data-layer="served"]');
const b = document.querySelector('[data-layer="blueprint"]');
const sEls = [...s.querySelectorAll(':scope > main > *'), s.querySelector(':scope > footer')];
const bEls = [...b.children];
sEls.map((el, i) => {
  const r1 = el.getBoundingClientRect(), r2 = bEls[i].getBoundingClientRect();
  return Math.abs(r1.top - r2.top) + Math.abs(r1.height - r2.height);
}); // every entry must be 0, and s.scrollHeight === b.scrollHeight
```

### 5.6 Scoped styles and child components

Astro scopes `<style>` to the component's own markup. A class you pass to a child component
(`<Spec class="bp-tag">`) lands on an element the child renders, so target it as
`.section-root :global(.bp-tag)`. Slot content belongs to the parent and is scoped normally.
Give keyframes unique names (`hero-sw-a`), they are not scoped.

---

## 6. Blueprint vocabulary

| Primitive | Looks like | Use for |
|---|---|---|
| `<Spec>` (pill) | filled measure pill | A value: `96`, `r 150`, `public-safe`. |
| `<Spec variant="quiet">` | measure text | A token note: `ink · #111014 · 16.8 : 1`. |
| `<Spec variant="tag">` | wire text | A component name: `<Work /> · aria-pressed`. |
| `<Measure kind="gap">` | vertical dimension (ticks, line) + value | Padding or gap. Size its height with the class you pass. |
| `<Measure kind="dim">` | dimension line + value | A width: `measure · 30em`. |
| `<Measure kind="box">` | dashed outline + label above | A type element and its spec: `h2 · display-l · 72/0.95 · −4%`. |
| `<Measure kind="hit">` | dashed ring + label below | A hit area: `hit ≥ 44`. |
| `.seam-outline` | transparent fill, 1px wire stroke | Every display-size text on the blueprint side. |
| `.seam-btn--wire` | dashed outline button | Blueprint drawing of any button (via `TwinButton`). |
| `<Chip dot version>` | mono pill | Tech. One `dot` per row, on the lead technology. |

Density: annotate what teaches something (spacing rhythm, contrast, hit size, component boundary).
Roughly one tag per section, one or two measurements, one token note. A blueprint covered in labels
reads as noise. On narrow screens hide annotations, never the content they point at.

---

## 7. Component catalog

| Component | Props | Notes |
|---|---|---|
| `SeamView` | `sections`, `footer?`, `lensRadius?` (180, half-diagonal), `intro?` (true), `props?` | One per page. `props` is spread into every section and the footer on both sides (build pages: `{ project }`). Build pages pass `intro={false}`: the lens pops in parked. |
| `ModeSwitch` | none | Inside `SiteHeader modeSwitch`. Visible only while the lens is docked. |
| `SiteHeader` | `home?`, `modeSwitch?`, `theme?` (served) | Sticky, follows the mode. Off the home page, links point to `/#id`. Every page with a SeamView (home, build pages) passes `modeSwitch`. At the top it is part of the ground; scrolled (> 8px) it gathers into a floating island. The outer height never changes (margin and padding trade places), so nothing below moves. |
| `TwinButton` | `mode`, `href`, `variant` signal/outline, `icon?`, `hit?` | **One signal button per view.** |
| `TwinLink` | `mode`, `href`, `icon?`, `hit?`, any attrs | Attrs land on the outer element on both sides. |
| `SectionHead` | `mode`, `eyebrow`, `title`, `id`, `spec?` | Eyebrow + h2 (served) or boxed outline (blueprint). |
| `Spec`, `Chip`, `Measure`, `Icon` | see section 6 | Not mode-aware; blueprint-side helpers (Chip is used on both). |
| `Hero`, `Work`, `Experience`, `About`, `Contact`, `SiteFooter` | `mode` | Twins. |

Icons (`icons.ts`) each mean one thing: `arrow-down` scrolls to a section below, `arrow-right` moves
on (next page or a later section), `external` leaves the site, `swap` swaps sides, `flip` turns the page
over (the lens tab only), `grip` is a drag handle. An icon may add a `fill` path (solid, `currentColor`)
when it needs a mass; `flip` is the only one today. Do not add an icon only to decorate a button; not every link needs one.

---

## 8. Motion

### 8.1 Lenis

- One instance (`smooth-scroll.ts`), `autoRaf: true`. It drives native scroll, so `scroll` events,
  `position: sticky` and IntersectionObserver keep working.
- Never set `scroll-behavior: smooth` anywhere; it fights Lenis.
- In-page links: the click handler calls `lenis.scrollTo(target)` and focuses the target
  (sections have `tabindex="-1"`). The header offset comes from `html { scroll-padding-top: var(--header-h) }`,
  which Lenis reads itself. **Never pass an extra `offset`**: it doubles up.
- Programmatic scrolling: `import { lenis } from '../scripts/smooth-scroll'` and use `lenis.scrollTo`.
- Lenis honours reduced motion by itself (`respectReducedMotion`).
- A nested scroll area that must scroll natively gets `data-lenis-prevent`.

### 8.2 Reveal

Add `data-rv` (and optionally `data-d="1".."4"` for a 90ms stagger) to a block. It starts 28px low
and transparent and settles in 800ms when its top passes 92% of the viewport.

A value picks a discovery kind (styles in `global.css`, numbering and notes in `reveal.ts`). Mark the
parts that stagger with `data-rv-i` (the script sets `--k` in order). Kinds move only opacity,
translate, rotate, scale, filter, clip-path and mask, never layout, and use keyframes with
`fill: backwards`, so they never fight a part's own transitions:

| Kind | Used on | What it does |
|---|---|---|
| (none) | Hero blocks, empty states, build page | Rise 28px and fade, 800ms. |
| `head` | `SectionHead` | Eyebrow slides in and decodes from glyphs (mono, width never changes); title wipes up from its baseline. |
| `deal` | Work grid | Cards dealt in 90ms apart (rise, slight turn), links follow, the panel comes into focus (blur 14 → 0). |
| `row` | Experience rows | Hairline draws from the left, columns slide in 80ms apart, chips pop. |
| `sweep` | About copy | A mask uncovers each paragraph left to right. |
| `open` | Contact box | Opens out of a line across its middle (clip-path). |

On the blueprint side each running reveal gets one string at its block's top-right: kind, what moves,
its length and progress, read from `getAnimations()` (so it is always true). It fades out 1.1s after
the animations finish. Notes live in the blueprint layer (`.rv-notes`, appended last), so the lens
clips them and the parity check is unaffected. Hidden only when JS
has set `html.js`. **It is rect-based on purpose**: IntersectionObserver applies `clip-path`, so it
would never see the clipped blueprint twins. Reveal blocks, not every element.

### 8.3 Other motion and its purpose

| Motion | Purpose | Reduced motion |
|---|---|---|
| Discovery reveals (8.2 kinds) | Each kind of content arrives its own way (decode, deal, draw, sweep, open), so scrolling feels like finding things rather than watching one fade repeat. Blueprint names each one while it runs. | All shown at once, no decode, no notes. |
| First-load order (`entry.ts`) | One thing at a time instead of everything in the first second: hero copy rises (0); at 600ms the disc's home appears and, on a first visit, the disc is thrown in from off the left edge and flies a ballistic arc across the hero name (so the visitor sees it bend what it crosses): air drag slows it along x, gravity is solved so the arc lands exactly in the home, and its top stays `GLASS.fall.clear` (16px) below the header, so it is never cut. It lands with a squash along the impact, as hard as it hit, and the home catches it on an under-damped spring, so its momentum carries it a little past and back (1300ms flight + ~0.4s settle; `html[data-glass-fall]` while it falls, it can be caught mid-air). Later visits pop it in at home instead, and out again if the visitor left it out (hidden before first paint by `html[data-glass-wait]`). The lens tour starts once it has landed (2300ms) and parks (fires `seam:intro-done`). Blocks outside the first section hold until then, or until the visitor scrolls, wheels, touches, presses a key or grabs anything (6.9s fallback). | Everything at once; the disc starts at home. |
| Disc drag hint | Tells a visitor the disc is a thing to pick up, only if they have not found out. After the lens parks, once the visitor has stayed on the hero for 4s (`ENTRY.hint`) without scrolling, pressing or typing, while the disc sits in its hero home and the page is on the served side: an ink badge with the `grip` icon pops onto the disc, a ring opens out of it and the disc tugs toward the page, three times 1.8s apart; the badge then stays still. It steps aside when the hero scrolls away and comes back after another 4s idle. Picking the disc up (or letting it out) removes it for good (`grabbed` pref). | Badge fades in; no ring, no tug. |
| Lens intro sweep | Shows there is another side before anyone asks. Starts at `ENTRY.lens`; grabbing the lens ends it. Runs once: when it ends (`seam:intro-done`) the `seen` pref is saved, and later visits pop the lens in where it parks (r 0 to park size, 420ms back-out, at `ENTRY.lens`). | Lens starts parked. |
| Flood switch + ripple | Makes the swap feel like the same page turning over. | Instant flip. |
| Lens tab flip icon | Hovering or focusing the lens turns its half-solid, half-drawn diamond a half turn (rotateY, 420ms): a preview of what a click does. It rests mirrored on the blueprint side, so it always shows which way up the page is. | No turn; still mirrors per side. |
| Lens grow/shrink on hover | The parked lens opens when you reach for it. Eased, speed-capped, 350ms grace on leave. | Instant. |
| Hero glass disc (shape-a) | A signal glass disc, `position: fixed`, roaming the whole viewport below the header. In Chromium it bends everything behind it (`backdrop-filter: url(#hero-glass-refract)`: a displacement map built from `glassScale`, then a signal multiply); other engines get the multiply tint only. Rim lit from the pointer. Out of its home it moves by itself (slow drift), when dragged from any point inside it (over links and buttons too: the press is the disc's), when the page scrolls (pushed against the scroll, bounces off the viewport edges, restitution 0.38) and with arrows on its button. Hover never pushes it. **Throw**: let go slower than 800 px/s and it stays where it is; faster, it glides with strong friction (0.93 per frame) and stops within ~0.7s. The blueprint twin, also fixed, draws the same body (zone rings, velocity and acceleration vectors, trail) and its home, with a short readout inside it, under its centre and scaled with it: live state, speed, acceleration, heading, bounces. Wider than 1100 only. | No drift, no wobble, no scroll push, no throw; moves only while held, arrows step 24px. |
| Glass disc home | The disc has a place (while it is home or on its way there, the blueprint keeps only its outline in the ring: readout, labels, vectors, zones and trail fade out, 240ms): a ring in the hero (the disc plus 12px a side), empty but for a dashed outline of the disc and a dot. Once scrolling would slide the ring under the header, it leaves for the bottom-left corner, shrinking to 62px; scrolled back until it would sit 24px below the header, it returns (the gap stops it flickering at the line). The trip runs in time, not with the scroll: springs (`GLASS.home.trip`, ~0.6s, damping 0.85), y stiffer than x so the path curves, the ring shrinking early so a big ring never sweeps across the copy. Until it leaves it scrolls with the hero exactly; a big scroll jump starts the trip from the header line, not off-screen. A disc riding in it stretches along the trip and wobbles when it lands. The disc goes home (flies in on a critically damped spring, shrinking to fit) when the home is clicked, when Escape is pressed on the disc, when it is dropped on the home, when it is thrown within 25° of it, or when a throw glides into it. A click on the docked disc lets it out with a push; a drag pulls it out. Where it is (home or out) is saved (`glass` pref, `html[data-glass="home"]`); it starts at home until the visitor first lets it out. It replaces the old header Glass switch: parking the disc is how a visitor quiets it. While the disc is held, the empty home's outline darkens. | Flies home instantly. |
| Header island (scrolled) | Full-width bar at the top gathers into a centred pill sized to its content (420ms, `--ease-out`), so the header reads as an object fixed over the page. Served: liquid glass like the disc (Chromium: `backdrop-filter: url(#hdr-glass-refract)`, a rounded-rect displacement map rebuilt for the island's real size, then frost and saturate; others: blur + saturate), rim lit from the pointer. Blueprint: no glass; a flat navy drawing with a wire outline and live measurements around it (`<SiteHeader /> · sticky · top`, `w`, `h`, `r · pad · gap`, read from the element by `header-glass.ts`). Side labels hide at <= 1360, the height dim at <= 720. | Instant (no morph). |
| Nav pill (home page) | One pill marks the section in view (scroll spy: last section past 30% of the view below the header; the last item at the page end; none on the hero). It travels between items as a spring (`K` 170, `ζ` 0.52) whose stiffness ramps up over 260ms: lazy start, then acceleration, then it runs past the item and settles back. Pull is proportional to distance, so a jump across several items accelerates harder and overshoots further. It stretches along the motion and flattens slightly. A click targets its item directly and holds it while Lenis scrolls. Served: ink pill carrying a clipped copy of the labels in `--surface`. Blueprint: dashed measure outline; two strings in a row under the island's `w` dimension (route; peak speed and overshoot) fade in left to right only while it moves and fade out 900ms after it rests. Active is not an underline any more: `.seam-nav` underlines on hover only. | Jumps; no readout. |
| Glass refraction (blueprint) | In Chromium, where the disc really bends, the blueprint disc bends the blueprint with the same displacement map (`#hero-glass-bend`: the served map without the signal tint), so outlines, specs and grid pass through it exactly as the page does on the served side. The readout sits on an 85% surface backing so it stays legible over bent type. Elsewhere there is no bend. Hidden while the disc is home. | Same; it only moves when the disc does. |
| Liquid split | A throw faster than `GLASS.split.min` (2600 px/s) breaks the disc into a main drop and three droplets (area kept: 18 / 13 / 9 % of the disc). They fan out within ±34° of the throw, glide, then cohesion (a spring, after 0.3s, easing in over 0.5s) pulls them back; each sinks into the main drop as soon as they touch, dissolving over 0.22s with a wobble. Droplets are scaled clones of the disc's own glass, hidden when not split. Calling the disc home merges them at once. Blueprint: droplet outlines and the cohesion field's line (sum of r²/d² = 1, marching squares). | No split (there is no throw). |
| Lens depth dive (easter egg) | A reward for shaking the lens: what is under both sides, the page's structure, then its source. Eases between depths (~140ms), the edges close in as it goes deeper. | Jumps between depths. |
| 3D explode on scroll (Work, blueprint side) | The product comes apart into its layers as you reach it. | Fully exploded, static. |
| Project swap (collapse, rebuild, half turn) | Signals that the whole stack changed, not just the label. | Instant rebuild. |
| Layer slide-out (Work, blueprint side) | Shows what one part is made of without hiding the rest. Pointing at a layer, its label or its legend row slides that layer 150 units toward its near edge (south) while its card lifts off it and turns flat to face the viewer (up to 1.3x, kept inside the stage clear of its tag and readout; the layer's own slab fades as it goes), so the card reads at full size; the other layers fade to 18% and the other legend rows to 30%. While open, the card itself keeps it open under the pointer. A 160ms grace before closing stops flicker between layers. Touch: tap opens, tap on nothing closes. The integrations card animates data flowing in while it is out. | Slides and lifts instantly; no flow animation. |
| Build page deck (blueprint) | Ties each step to its layer with the Work section's gesture, so scrolling reads the stack layer by layer. The stack opens from a top-down view of the design card into its layers while the track comes in (a lead block, "how to read it", sits beside it); then the step in the middle of the view slides its layer out (150 units south) and fades the others, exactly as pointing does in Work. Pointing at a layer or its label (blueprint mode) opens that one instead until the pointer leaves (160ms grace) or the scroll reaches another step: the last input wins. | Follows scroll without easing; slides instantly. |
| Build page screen (served) | The served stage shows the product screen where the step in view's decision lives (`decision.shot`); it fades in (360ms) when it changes, and a rail of dots marks the step. | No fade. |

New motion needs a row in this table: a purpose and its reduced-motion behaviour.

---

## 9. The 3D stack

- Data: `projects.ts`. Each project has `layers` top to bottom (`design`, `boxes`, `stores`, `ext`
  kinds), `nodes` per layer, and `links` between nodes on different layers.
- **Public-safe by construction**: name systems by category (payments, erp, email), never by vendor,
  host, repo, key or client. Internal pieces get `redacted: true` and render as hatched boxes.
- Kit (`stack/kit.ts`): `buildStack(scene, project, style, palettes, paperTop?)`,
  `layoutStack(stack, gap, lift, pe, active)`, `disposeStack`, `readPalettes(servedEl, blueprintEl)`, `orbit`.
- Colours come from CSS tokens via `readPalettes`. The served design layer ("paper") is a miniature
  of the served page and always uses served colours.
- three.js loads lazily: Work loads it when the stage is within 600px of the viewport; build pages
  load it on page load. It is a separate ~530 kB chunk; keep it out of every other import path.
- States: stages show "loading the 3D stack" until ready, and a plain-text fallback if WebGL or the
  import fails. The project list and steps always work without 3D.
- Work: the stack is drawn on the blueprint side only (one renderer); the served side shows the
  product instead (screens, KPIs, outcome from `projects.ts`). Each layer carries a card instead of
  its node drawings and links: what that part is made of (`logos` and `art` on the layer in
  `projects.ts`, drawn by `layer-art.ts`; a design layer shows the first screen). Cards are DOM, not
  textures: inline SVG and a real `<img>` in a host element over the canvas, each given the 2D
  `matrix()` that maps it onto its layer (the camera is orthographic, so that map is exact), so text
  and screenshots stay sharp. They are drawn for the size they are seen at (320 x 220 px, one idea
  each): a header with the lead technology (mark and name, other marks muted on the right; a layer
  without logos shows its label), then one drawing with 11 to 15 px text. The design card is the
  first screen edge to edge. ER cards show table names only. Live flows animate their dashes with the Web Animations API, only while
  their card is open and never under reduced motion. In blueprint mode
  pointing at a layer slides it out (see 8.3). The pointer is read on the served cell underneath and
  hit-tested against the legend rows, the layer labels and the layers' outlines at rest. The open
  layer counts only where it rests, never where it has slid to, so moving down the stack opens
  each layer in turn and never skips one. The
  stack no longer turns. The stage grows to the height of the served showcase; under it, `WorkSpec` lists every layer with
  its chips. On stages narrower than 560px the camera zooms out and shifts the stack left so the
  layer labels fit.
- Build pages: two sides. Served: each layer's business `decision` (who it is for, what was decided,
  never the technology) beside a sticky frame showing the screen where a client sees it, plus the
  client outcome while the stack opens. Blueprint: the same deck as Work (`deck.ts`), opened by scroll
  (see 8.3), with the technical step per layer. Each step cell holds both cards on both sides (ghost
  pattern, 5.3); the stage has a fixed size on both sides. Stages narrower than 420px hide the side
  labels and centre the stack; the readout names the open layer.

---

## 10. Content rules

- Copy lives in `src/data/`. Components never hard-code personal content.
- `[Brackets]` mark placeholders. Replace them with real facts; never style a placeholder as final
  and never invent filler. No invented stats, clients, testimonials or logos. Empty beats fake.
- No em dashes in UI copy. Use a comma, colon, period or the middle dot (`·`) the system already uses.
- CTAs name the action: "See the work", "Say hello", "See how it's built", "Visit the site".
- "Visit the site" renders only when a project has a `url`.

---

## 11. Accessibility

- Served side only is exposed: the blueprint layer is `aria-hidden="true"` and `inert`.
- One `h1` per page. Headings never skip a level. Landmarks: header, nav, main, footer.
- Every interactive element: a native `<a href>` or `<button>`, `cursor: pointer`, a visible
  `:focus-visible` ring (2px `--focus`, 3px offset), at least 44px hit area (`--hit-min`).
- A press on the hero glass disc is always the disc's: it drags from any point inside it, over links,
  buttons and the 3D stage too, and the click it ends in never reaches them (move the disc to use
  them; keyboard focus still reaches them). Only what paints over it, the header and the inspector
  lens, keeps its own press. Its `<button>` (labelled, focus ring)
  is there for keyboard users: arrows nudge it, Escape sends it home (focus moves to the home).
- The disc's home is a labelled `<button>` ("Call the glass disc home" / "Let the glass disc out"):
  click, Enter or Space toggles where the disc is. It is how a visitor quiets the disc (saved).
- The lens is one real button. Its label names the side it shows and the keys: drag or arrows move
  it (Shift for big steps), Enter or Space flips the page, Escape flips back from blueprint, +/-
  resize. Page Down / Page Up change depth (the easter egg; not in the label, announced in the status
  region when used). Its focus ring is drawn on the diamond (2px `--focus`, 3px offset). Mode changes are
  announced in a `role="status"` region. When docked, undocking moves focus back to the lens.
- Project tabs are toggle buttons with `aria-pressed`. Screenshot thumbnails are toggle buttons too
  (labelled "Show the home screen"). Real screenshots need `alt` in `projects.ts`.
- Contrast: use the token pairs as documented in 4.1. `--signal` and `--flare` are fills, not text
  colours on paper. Text on signal is `--on-signal` (ink), never white.
- A skip link goes to `#top`.

---

## 12. Responsive

| Width | What changes |
|---|---|
| <= 1100 | The glass disc, its home, the blueprint disc and stack chips hide. |
| <= 900 | Work becomes one column (stage 420px tall). Experience rows stack. Side annotations in the hero hide. Build steps sit under a 52vh sticky stage, flush under the header; the step in reach is measured in the part of the view under it. |
| <= 720 | Page margin 24. Header becomes a grid: wordmark + switch on row one, nav on row two; scrolled, the island spans the width less 8px a side. Display sizes reach their minimums. Lens is capped at r 120 and parks at r 52. (At any width the lens label lines up with the lens's edge instead of its centre when centring would cut it at the viewport edge.) |

No horizontal overflow at 375. Check both modes at every width.

---

## 13. Do and don't

Do
- Build every new home-page section as a twin and run the parity check.
- Read colours from tokens. Add tokens, not hexes.
- Keep annotations true, few and absolutely positioned.
- Use `TwinButton`, `TwinLink`, `SectionHead` instead of hand-writing both sides.
- Respect reduced motion in anything that moves.

Don't
- Don't add interactive elements, ids or headings to the blueprint side.
- Don't add a second signal button to a view, or a second accent colour.
- Don't add `scroll-behavior: smooth`, a second Lenis instance, or a scroll offset on top of `scroll-padding-top`.
- Don't use IntersectionObserver for anything inside the blueprint layer.
- Don't import `three` outside `src/scripts/stack/`.
- Don't use shadows on the blueprint side, or rounded corners on blueprint boxes.

---

## 14. Open items

- All copy in `src/data/` is placeholder: name, lede, email, socials (`[handle]` URLs), about,
  projects (including screenshots, KPIs and outcomes), experience, build-step text. Screenshots go in
  `public/` at 16:10 and are referenced by `src` + `alt` on each `Shot`.
- The favicon is the lens diamond (`public/favicon.svg`, plus a 16/32/48 `favicon.ico`): the site's mark.
  Its colour is `--signal` written as a hex, the one allowed exception to the tokens rule (a favicon
  cannot read CSS). No OG image yet: ask the owner before making one.
- `seam.css` includes the per-stage `.seam` slider classes from artboard A (blueprint under, served
  over, a draggable seam line). Unused today; available if a project card wants its own seam.
