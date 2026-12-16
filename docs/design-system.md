# StuDash modal system

Every dialog, confirm box and dropdown popover in StuDash uses the same tokens, layout and close behaviour.

- **Styles:** `styles/src/modal-system.css`. It is loaded last in `styles/studash.css` (see `scripts/build-css.mjs`), so it overrides the older v1.3 rules.
- **Behaviour:** `ui-kit.js` (the `SDUI` global).

Run `npm run build:css` after editing anything in `styles/src/`.

## Tokens (`:root`)

| Token | Use |
|---|---|
| `--sd-modal-radius` | Dialog corner radius. It matches the cards (`min(28px, --radius-3xl)`), so it follows the radius setting. |
| `--sd-popover-radius` | Corner radius for dropdowns and popovers. |
| `--sd-modal-surface`, `--sd-modal-fg`, `--sd-modal-muted` | Background, text and secondary text. Taken from the theme's `--overlay*` and `--muted`. |
| `--sd-modal-border`, `--sd-modal-divider` | Outer border, and the lines between header, body and footer. |
| `--sd-modal-shadow`, `--sd-modal-backdrop` | Elevation and the dimmed page behind a dialog. There is a separate value for dark mode. |
| `--sd-modal-pad`, `--sd-modal-gap` | Inner padding (24px, or 16px on small screens) and the space between sections. |
| `--sd-modal-w-{sm,md,lg,xl,2xl}` | Widths: 26, 32, 38, 44 and 52rem. |
| `--sd-z-popover`, `--sd-z-menu`, `--sd-z-toast` | Stacking order for overlays inside the page. Dialogs sit in the browser's top layer instead. |
| `--sd-modal-in`, `--sd-modal-out`, `--sd-modal-ease` | Open and close animation. |

## Markup

```html
<dialog id="myDialog" data-size="md" data-variant="form" data-dismiss="escape">
  <form>                                   <!-- optional single wrapper -->
    <header class="dialog-header">
      <h3>Title</h3>
      <p class="muted">Optional subtitle</p>
      <button type="button" class="dialog-close-btn">×</button>   <!-- becomes an icon -->
    </header>
    <nav role="tablist">…</nav>           <!-- optional: becomes the tab strip -->
    …content…                              <!-- wrapped in the scrolling body -->
    <div class="my-form-actions">…</div>   <!-- last child ending in -actions or -footer becomes the footer -->
  </form>
</dialog>
```

`SDUI` sets these up automatically when the page loads and on every `showModal()`:
- It adds the `sd-modal` and `sd-modal--<size>` classes, plus one `sd-modal--<variant>` class per variant.
- It wraps the content in `sd-modal__body`.
- It links the heading to the dialog with `aria-labelledby`.
- It replaces the "×" close button with an icon.
- It moves focus into the dialog (to `[data-initial-focus]`, or else the heading) and puts it back on the opening button when the dialog closes.

Each dialog's default size, variant and dismiss rule live in `MODAL_DEFAULTS` in `ui-kit.js`. A `data-*` attribute on the `<dialog>` overrides the default.

### Variants
- `form`: short forms with a footer (pin, class, VU and Pooya sign-in).
- `hero`: centred welcome screens with no close button (onboarding, tour).
- `workspace`: tall dialogs with scrolling content (settings, course hub, notes, Idea Lab, study report). Add `fit` to size the dialog to its content (the study timer).
- `grid`: app launchers (Google, research, AI).
- `editor`: the title field is the heading (full note).
- `confirm`: dialogs built by `SDUI.choose`, `SDUI.alert` and `SDUI.confirm`.

### Ways to dismiss (`data-dismiss`)
- `backdrop`: Escape or a click on the dimmed page closes the dialog.
- `escape`: only Escape closes it. Use this for forms, so a stray click doesn't throw away what the user typed.
- `none`: nothing closes it (required onboarding).

A backdrop click is only counted when the click lands on the `<dialog>` element itself, outside its box. Clicks inside dropdown lists that open within a dialog therefore never close it.

Below 640px wide, dialogs become bottom sheets.

## JavaScript API

```js
await SDUI.alert("Saved.");                                    // replaces window.alert
if (await SDUI.confirm("Delete?", { danger: true, okLabel: "Delete" })) { … }  // replaces window.confirm
const { value } = await SDUI.choose({ title, message, actions: [{ label, value, variant }] });

const pop = SDUI.popover(triggerButton, panelElement, { onOpen, onClose });
pop.open(); pop.close(); pop.toggle();
SDUI.closePopovers();                                          // close every open popover
```

Popovers opened with `SDUI.popover`:
- only one is open at a time;
- they close on an outside click or Escape;
- focus returns to the trigger button;
- the trigger's `aria-expanded` is kept up to date.

Don't use the browser's own `alert()` or `confirm()`, and don't write your own backdrop or outside-click handlers.

## Text and boxes

Defined in `styles/src/design-tokens.css`, which loads before `modal-system.css`. Use the roles, not raw pixel sizes.

| Token | Size / leading | Use |
|---|---|---|
| `--sd-text-xs` | 12px / 1.6 | badges, counters, schedule pills |
| `--sd-text-sm` | 13px / 1.65 | labels (`--sd-text-label-size`), hints and meta (`--sd-text-meta-size`) |
| `--sd-text-md` | 14px / 1.75 | body text and controls (`--sd-text-body-size`) |
| `--sd-text-lg` | 17px / 1.5 | modal titles (`--sd-text-modal-title`) |
| `--sd-text-xl` | 20px / 1.45 | hero titles (onboarding, tour) |

Weights: `--sd-weight-regular` 400, `--sd-weight-medium` 500, `--sd-weight-semibold` 600, `--sd-weight-bold` 700.

| Box token | Value | Use |
|---|---|---|
| `--sd-box-pad-sm` / `-md` / `-lg` | 10 / 14 / 18px | inner padding |
| `--sd-box-gap` | 12px | space between items in a box |
| `--sd-box-radius-sm` / `-md` / `-lg` | 10 / 16 / 20px | corner radius |
| `--sd-box-surface`, `--sd-box-surface-raised` | 3% / 5.5% tint of the text colour | box background |
| `--sd-box-border` | 9% tint | box border and row dividers |

Tones for banners and switches: `--sd-tone-live`, `--sd-tone-soon`, `--sd-tone-success`, `--sd-tone-info`.

### Components

```html
<!-- A section inside a dialog or settings page -->
<div class="sd-box">
  <div class="sd-box__header">
    <div><strong class="sd-box__title">Title</strong><span class="sd-field__hint">Hint</span></div>
    <div class="sd-box__actions">…buttons…</div>
  </div>
  …
</div>

<!-- Field: label, control, hint -->
<label class="sd-field">
  <span class="sd-field__label">Label</span>
  <input type="url">
  <span class="sd-field__hint">Hint</span>
</label>

<!-- Setting row with a switch at the end (rows are divided automatically) -->
<label class="sd-field sd-field--row">
  <span class="sd-field__text"><span class="sd-field__label">Label</span><span class="sd-field__hint">Hint</span></span>
  <input type="checkbox" class="sd-switch" role="switch">
</label>

<!-- Status strip: tones live, soon, success, warning, danger, info; add --compact for inline feedback -->
<div class="sd-banner sd-banner--live">
  <span class="sd-banner__pulse"></span>
  <div class="sd-banner__body"><div class="sd-banner__title">…</div><p class="sd-banner__meta">…</p></div>
  <div class="sd-banner__actions">…</div>
</div>
```

`.sd-stack` stacks children with `--sd-box-gap`; `.sd-row-between` puts two groups at opposite ends.

Inside `.sd-modal`, the older `.form-group > span` labels pick up the label role automatically.

## Emoji

StuDash shows Apple-style emoji on every OS.

- `npm run build:emoji` scans the shipped HTML/JS for the emoji in use, downloads just those 64px images from GitHub `iamcal/emoji-data` into `icons/emoji/`, and writes `emoji-map.js`. Run it again after adding an emoji to the UI.
- On macOS and iOS nothing is swapped: the system already draws Apple Color Emoji.
- Elsewhere `ui-kit.js` wraps each emoji in `<span class="sd-emoji">`. The character stays in the DOM, so `textContent`, copy and screen readers are unchanged, and the image is painted behind it. A `MutationObserver` covers text rendered later.
- `SDUI.emoji("🎥")` returns such a span; `SDUI.emojify(element)` converts a subtree. Inputs, selects, `<code>` and anything inside `.sd-no-emoji` are left alone.
- Licence: the artwork belongs to Apple. Keep this to personal builds. For a public store release, set `EMOJI_SET=twitter` (Twemoji, CC-BY 4.0) or `EMOJI_SET=google` (Noto, Apache 2.0) and rebuild.
