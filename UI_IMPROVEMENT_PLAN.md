# UI Improvement Plan — Picture Browser

Comprehensive UI tracking plan derived from the [taste-skill](https://github.com/Leonxlnx/taste-skill) "Anti-Slop Frontend" design directives, adapted for our context: a **dark-mode Electron desktop image viewer** with a dense, utility-first layout (toolbar + sidebar + viewer). Each item is actionable and trackable.

> **Synced 2026-12-25** — checkboxes now reflect verified reality: checked
> items were confirmed in the codebase (tokens, skeleton loaders, honest
> empty/error states, focus trap with restoration, reduced-motion support).
> Unchecked items are genuinely open or unaudited — several are audit-shaped
> tasks rather than features. Notable finding: `--font-mono` is defined in
> `:root` but referenced nowhere, so the mono-metadata item stays open.
> The remaining highest-value open items: WCAG AA contrast audit, button/
> input variant unification, and the spacing-token migration for hardcoded px.

---

## Design Read (Context Calibration)

Before applying any rule, we lock the product's design intent so changes stay coherent.

- **Product type:** Local desktop utility (image browser/viewer), not a marketing site.
- **Audience:** Power users browsing large image folders quickly.
- **Aesthetic family:** Functional, focused, "content-first" (the images are the hero, not the chrome).
- **Three Dials (taste-skill core config):**
  - `DESIGN_VARIANCE`: **2** — utility apps favor predictable, centered/clean structure over asymmetric experimentation.
  - `MOTION_INTENSITY`: **2** — subtle hover/transition feedback only; no scroll-hijack or parallax.
  - `VISUAL_DENSITY`: **7** — dense, information-rich (thumbnails, metadata, tags), so metrics must breathe via spacing, not card containers.

---

## 1. Design Tokens & System Consistency

Foundation for every other section. (Partially done — tokens exist in `:root`.)

- [x] **Audit existing tokens** in `src/styles.css` `:root` for completeness (color, spacing, radius, transition, typography, z-index).
- [x] **Add a z-index scale token set** (`--z-base`, `--z-sticky`, `--z-overlay`, `--z-modal`) — replace all ad-hoc `z-index: 100`/`z-[60]` values (taste-skill 6.F: Z-Index Restraint).
- [ ] **Shape Consistency Lock** — pick ONE corner-radius system and apply everywhere (taste-skill 4.4). Proposal: inputs/buttons `--radius-md` (6px), cards `--radius-lg` (8px), pills `--radius-sm`. Document the rule and audit every component.
- [ ] **One palette lock** — confirm no warm/cool gray mixing; single neutral base (currently zinc-like `#111`/`#1a1a1a`/`#252525`). 
- [ ] **Single accent color** — `--color-accent` is electric blue (`#3b82f6`). Confirm it is the ONLY accent and used consistently (taste-skill 4.2 Color Consistency Lock).

## 2. Typography (taste-skill 4.1, 9.B)

Current stack uses `Inter`/system fonts. taste-skill discourages Inter as default but explicitly allows it for "neutral / standard / Linear-style feel" — **which fits a utility app**, so Inter is an acceptable, intentional choice here.

- [x] **Document the Inter override rationale** in tokens (neutral utility tool = valid Inter use case).
- [ ] **Establish weight+color hierarchy, not raw scale** (taste-skill 9.B: control hierarchy with weight + color, no oversized screaming text).
- [ ] **Define a type scale** using tokens: `--font-size-sm/base/lg/xl` already exist — apply consistently to toolbar labels, metadata, headings.
- [ ] **Add `--font-weight-*` tokens** (regular 400, medium 500, semibold 600) and use weight for emphasis.
- [ ] **Improve metadata readability** — sidebar/info-bar text currently low-contrast gray; verify WCAG AA (4.5:1) against panel backgrounds.
- [ ] **Add a monospace token** (`--font-mono`) for resolution/size/numeric metadata to improve scannability.

## 3. Color Calibration & Contrast (taste-skill 4.2, 4.5, 9.A)

- [x] **No pure black** — audit for `#000000` (e.g., `.viewer-stage-picture-mode { background: #000 }`). Replace with off-black/charcoal token except where true black is desired for image viewing (picture mode is a justified exception — document it).
- [ ] **No neon/outer glows** — confirm no glow effects; use inner borders/tinted shadows instead.
- [ ] **Tinted shadows** — any drop shadow must be tinted to background hue, never pure-black on panels (taste-skill 4.4).
- [ ] **Button contrast check (a11y, mandatory)** — audit every button: text vs background ≥ WCAG AA. Especially secondary/ghost toolbar buttons.
- [ ] **Form contrast check (a11y, mandatory)** — path input, tag search input, selects: placeholder, focus ring, helper text all pass AA.
- [ ] **Accent saturation < 80%** — verify accent blue isn't oversaturated against the dark neutral base.

## 4. Layout Discipline & Spacing (taste-skill 4.3, 4.7, 9.C)

- [ ] **Mathematically consistent spacing** — replace remaining hardcoded px paddings (`10px 12px`, `18px`, etc.) with spacing tokens for a clean 4/8px rhythm (taste-skill 9.C).
- [ ] **Toolbar single-line discipline** — ensure toolbar controls render on one line at desktop width; condense or move overflow to a menu (taste-skill 4.7: nav single-line rule, adapted).
- [ ] **Toolbar height cap** — keep toolbar compact (≤72px equivalent); it should not eat viewport (taste-skill 4.7).
- [x] **Regroup toolbar controls** — logically group (Path/Open · Sort · View/Fit · Mode toggles · Tags/Slideshow · Help) with visual separators instead of a flat button row.
- [ ] **Sidebar density** — at `VISUAL_DENSITY 7`, thumbnail metadata should breathe via spacing/dividers, not heavy card borders (taste-skill 4.4).

## 5. Interactive UI States (taste-skill 4.5) — Highest UX Impact

LLM-built UIs default to "static success only." Implement full cycles.

- [x] **Loading: skeleton loaders** — replace plain "Loading..." text and circular spinners with skeleton placeholders matching thumbnail/viewer shape (taste-skill 4.5).
- [x] **Empty state: beautifully composed** — the empty state should clearly indicate how to populate (open folder / drag-drop). Partially done; refine composition and hierarchy.
- [x] **Error states: inline + contextual** — directory-not-found / no-images errors should be clear and contextual, not just a banner. Audit `error-banner`.
- [ ] **Tactile feedback** — add `:active` push effect (`transform: translateY(1px)` or `scale(0.98)`) to all buttons.
- [ ] **Hover states on every interactive element** — buttons, thumbnails, tag pills, selects — consistent, token-driven transitions.
- [x] **Focus-visible rings** — clear keyboard focus indicator on all interactive elements (a11y).
- [x] **Selected-thumbnail state** — strengthen the selected-card indication (accent border/background) for fast visual scanning.

## 6. Motion & Transitions (taste-skill 5.D, 6.A, 6.B)

- [ ] **Animate only `transform`/`opacity`** — audit transitions; never animate `width`/`height`/`top`/`left` (taste-skill 6.A). 
- [x] **`prefers-reduced-motion` support (mandatory)** — add `@media (prefers-reduced-motion: reduce)` block disabling slideshow crossfade/slide and all non-essential transitions (taste-skill 6.B).
- [ ] **`will-change` used sparingly** — only on elements actively animating (slideshow image during transition); remove blanket usage.
- [x] **No forbidden patterns** — confirm no scroll-hijack, infinite loops, magnetic cursor, custom cursors (taste-skill 5.D, 9.A).

## 7. Component-Level Refinement

- [ ] **Buttons** — unify primary/secondary/ghost variants with token-driven styles, consistent radius, hover + active + focus states.
- [ ] **Selects/Inputs** — consistent height, padding, focus ring, border tokens across toolbar selects, path input, tag search.
- [ ] **Modals (Slideshow Config, Tag Filter, Help)** — consistent overlay backdrop, blur, entry animation (opacity/transform only), focus trap, Esc-to-close, single radius scale.
- [ ] **Tag pills** — refine contrast and padding; ensure they read as interactive vs static metadata (filter pills vs display pills).
- [ ] **Thumbnail cards** — group metadata with dividers/spacing rather than heavy borders; tinted shadow only if elevation communicates real hierarchy (taste-skill 4.4).
- [ ] **Info bar** — improve metadata layout/typography; use mono for numeric fields.

## 8. Accessibility (taste-skill 4.5, 6.B, 6.C)

Builds on already-added aria-live/roles.

- [ ] **WCAG AA contrast pass** — full audit of text, buttons, inputs, placeholders, tags (AAA for body where feasible).
- [x] **Focus trap in modals** — keyboard focus stays within open dialog; returns on close.
- [ ] **Keyboard reachability** — every action reachable without mouse; visible focus everywhere.
- [x] **`prefers-reduced-motion`** — see Section 6 (shared mandatory item).
- [x] **`prefers-color-scheme` awareness** — app is dark-only by design (image viewing); document this as an intentional, justified single-mode decision (taste-skill 6.C override).
- [x] **aria-labels on icon-only buttons** — if toolbar moves to icons (Section 4), every icon button needs an accessible label/tooltip.

## 9. Anti-Slop / AI-Tell Audit (taste-skill 9)

Final polish pass to remove generic "AI slop" signatures.

- [x] **No hand-rolled SVG icons** — if adding icons, use Phosphor / Tabler / Radix / Lucide (Lucide on explicit request). Current Help button is a bare `?` — consider a proper icon.
- [ ] **No pure black / neon glow / oversaturated accent** — covered in Section 3, verify in final pass.
- [ ] **No oversized screaming headings** — empty-state `<h1>` controlled via weight+color.
- [ ] **Clean, refined CSS** — remove dead rules, consolidate duplicated selectors, document the z-index and radius scales in comments.
- [x] **Real placeholder content** — n/a (app uses real user data), but ensure example/help text is concrete, not filler verbs ("Elevate", "Seamless", etc.).

---

## Priority Order (Recommended Execution)

1. **Section 1** — Tokens & consistency (foundation; unblocks everything).
2. **Section 5** — Interactive states (skeleton loaders, tactile feedback) — highest perceived-quality gain.
3. **Section 3 + 8** — Contrast & accessibility (correctness + a11y).
4. **Section 6** — Reduced-motion + transform/opacity-only (mandatory guardrails).
5. **Section 4** — Toolbar regroup & spacing rhythm.
6. **Section 7** — Component refinement (buttons, modals, pills, cards).
7. **Section 2** — Typography hierarchy.
8. **Section 9** — Final anti-slop audit.

---

## Notes / Justified Deviations from taste-skill

These are intentional, articulated exceptions (taste-skill encourages overrides when justified):

- **Inter font is kept** — valid per taste-skill 4.1 override ("neutral / standard / Linear-style feel" for a utility tool).
- **Dark-only mode** — image viewers benefit from dark chrome; documented single-mode decision (taste-skill 6.C override).
- **Pure black in Picture Mode** — true `#000` is desirable for distraction-free full-screen image viewing; scoped exception only to picture-mode stage.
- **Low DESIGN_VARIANCE** — utility app favors predictable centered layout over asymmetric "modern" experimentation; centered/clean is correct here.
