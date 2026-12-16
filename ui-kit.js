// ===============================================================
// StuDash UI kit — shared behaviour for HeroUI v3 CSS structures in
// plain HTML (no React here; see islands/ for the React-based Select
// and DatePicker).
//
//  • SDUI.setSelected(items, fn)  — selection state + ARIA for tabs,
//    radio groups and toggle buttons (roving tabindex)
//  • roving keyboard support for [role=tablist] / [role=radiogroup]
//  • SDUI.chip(text, opts)        — official Chip markup (.chip, .chip__label)
//  • Modals: native <dialog>.showModal() gives the focus trap (inert page),
//    Escape and the top layer. This file adds the official HeroUI Modal
//    element classes (modal__dialog / __header / __heading / __body /
//    __footer / __close-trigger), an accessible name, a deliberate initial
//    focus and focus return to the opener. It is NOT the React Modal
//    component; behaviour comes from the browser's dialog element.
//  • Forms: inline Persian validation messages using .field-error.
//  • SDUI.emoji / SDUI.emojify: Apple-style emoji images on non-Apple OSes.
// ===============================================================
(function (global) {
  const SDUI = {};

  // ---------------------------------------------------------------
  // Selection state
  // ---------------------------------------------------------------
  SDUI.setSelected = function (items, isSelected) {
    for (const el of items) {
      if (!el) continue;
      const on = Boolean(isSelected(el));
      el.classList.toggle("active", on);
      const role = el.getAttribute("role");
      if (role === "tab") el.setAttribute("aria-selected", String(on));
      else if (role === "radio") el.setAttribute("aria-checked", String(on));
      else el.setAttribute("aria-pressed", String(on));
      if (role === "tab" || role === "radio") el.tabIndex = on ? 0 : -1;
    }
  };

  // Arrow keys move focus *and* activate (tabs/radios with automatic activation).
  function initRoving(group) {
    const selector = ':scope > [role="tab"], :scope > [role="radio"]';
    group.addEventListener("keydown", (e) => {
      const items = [...group.querySelectorAll(selector)].filter((b) => !b.disabled && !b.hidden);
      const idx = items.indexOf(document.activeElement);
      if (idx < 0) return;
      const rtl = getComputedStyle(group).direction === "rtl";
      const vertical = group.getAttribute("aria-orientation") === "vertical";
      const nextKeys = vertical ? ["ArrowDown"] : [rtl ? "ArrowLeft" : "ArrowRight", "ArrowDown"];
      const prevKeys = vertical ? ["ArrowUp"] : [rtl ? "ArrowRight" : "ArrowLeft", "ArrowUp"];
      let next = null;
      if (nextKeys.includes(e.key)) next = (idx + 1) % items.length;
      else if (prevKeys.includes(e.key)) next = (idx - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next === null) return;
      e.preventDefault();
      items[next].focus();
      items[next].click();
    });
    // Exactly one tab stop per group.
    const items = [...group.querySelectorAll(selector)];
    if (items.length && !items.some((b) => b.tabIndex === 0 && b.getAttribute("tabindex") !== null)) {
      const current = items.find((b) => b.classList.contains("active") || b.getAttribute("aria-selected") === "true" || b.getAttribute("aria-checked") === "true") || items[0];
      items.forEach((b) => (b.tabIndex = b === current ? 0 : -1));
    }
  }

  SDUI.initRovingGroups = function (root = document) {
    root.querySelectorAll('[role="tablist"], [role="radiogroup"]').forEach((group) => {
      // The Appearance settings groups have their own handler (appearance.js).
      if (group._sdRoving || group.dataset.roving === "off" || group.closest("#appearanceSection")) return;
      group._sdRoving = true;
      initRoving(group);
    });
  };

  // ---------------------------------------------------------------
  // Chip (official HeroUI v3 CSS: .chip / .chip__label + modifiers)
  // color: default | accent | success | warning | danger
  // variant: "" (secondary, default) | primary | tertiary | soft
  // ---------------------------------------------------------------
  SDUI.chip = function (text, { color = "default", variant = "soft", size = "sm", className = "", title = "" } = {}) {
    const el = document.createElement("span");
    el.className = ["chip", `chip--${size}`, `chip--${color}`, variant ? `chip--${variant}` : "", className].filter(Boolean).join(" ");
    if (title) el.title = title;
    const label = document.createElement("span");
    label.className = "chip__label";
    label.textContent = text;
    el.appendChild(label);
    return el;
  };

  // Shared meaning for status colours across the app.
  SDUI.STATUS_COLOR = {
    submitted: "success",
    done: "success",
    pending: "accent",
    soon: "warning",
    draft: "warning",
    urgent: "danger",
    overdue: "danger",
    neutral: "default",
  };

  // ---------------------------------------------------------------
  // Modals
  // ---------------------------------------------------------------
  // Modal system (styles/src/modal-system.css, docs/design-system.md).
  // Every <dialog> gets a size, a variant and a dismiss policy. Markup can override
  // the defaults below with data-size, data-variant and data-dismiss attributes.
  //   size:    sm 26rem · md 32rem · lg 38rem · xl 44rem · 2xl 52rem
  //   variant: form · hero · workspace · grid · editor · confirm
  //   dismiss: "backdrop" (Escape + backdrop click) · "escape" (Escape only) · "none"
  const MODAL_DEFAULTS = {
    vuLoginDialog: ["sm", "form", "escape"],
    pooyaDialog: ["sm", "form", "escape"],
    pinDialog: ["md", "form", "escape"],
    classDialog: ["lg", "form", "escape"],
    onboardDialog: ["lg", "hero", "none"],
    featureTourDialog: ["xl", "hero", "escape"],
    settingsDialog: ["xl", "workspace", "backdrop"],
    courseHubDialog: ["xl", "workspace", "escape"],
    focusModal: ["lg", "workspace fit", "backdrop"],
    studyReportModal: ["xl", "workspace", "backdrop"],
    googleAppsDialog: ["lg", "grid", "backdrop"],
    researchHubDialog: ["lg", "grid", "backdrop"],
    aiHubDialog: ["lg", "grid", "backdrop"],
    ideaLabDialog: ["2xl", "workspace", "backdrop"],
    notesDialog: ["2xl", "workspace", "backdrop"],
    noteFullDialog: ["xl", "editor", "escape"],
  };
  const DEFAULT_MODAL = ["xl", "workspace", "escape"];

  const CLOSE_ICON =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';

  // Backdrop click = the click landed on the <dialog> element itself AND outside its box.
  // Clicks on content (including pickers portaled inside the dialog but drawn outside
  // its box) never have the dialog as target, so they can't close it.
  function isBackdropClick(dialog, e) {
    if (e.target !== dialog) return false;
    if (!e.clientX && !e.clientY) return false; // keyboard-activated click
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }

  function applyDismissPolicy(dialog) {
    if (dialog._sdDismiss) return;
    dialog._sdDismiss = true;
    // pointerdown + click on the backdrop: ignore drags that start inside (text selection).
    let downOnBackdrop = false;
    dialog.addEventListener("pointerdown", (e) => { downOnBackdrop = isBackdropClick(dialog, e); });
    dialog.addEventListener("click", (e) => {
      const ok = downOnBackdrop && isBackdropClick(dialog, e);
      downOnBackdrop = false;
      if (ok && dialog.dataset.dismiss === "backdrop") dialog.close();
    });
    dialog.addEventListener("cancel", (e) => {
      if (dialog.dataset.dismiss === "none") e.preventDefault();
    });
  }

  function enhanceDialog(dialog) {
    if (dialog._sdEnhanced) return;
    dialog._sdEnhanced = true;
    const [size, variant, dismiss] = MODAL_DEFAULTS[dialog.id] || DEFAULT_MODAL;
    if (!dialog.dataset.size) dialog.dataset.size = size;
    if (!dialog.dataset.variant) dialog.dataset.variant = variant;
    if (!dialog.dataset.dismiss) dialog.dataset.dismiss = dismiss;
    dialog.classList.add("modal__dialog", "sd-modal", `sd-modal--${dialog.dataset.size}`);
    for (const v of dialog.dataset.variant.split(/\s+/)) if (v) dialog.classList.add(`sd-modal--${v}`);
    applyDismissPolicy(dialog);

    const panel = dialog.children.length === 1 ? dialog.firstElementChild : dialog;
    if (panel !== dialog) panel.classList.add("sd-modal__panel");
    const kids = [...panel.children];

    const header = kids.find((k) => k.matches("header, .dialog-header, .onboard-header, .note-full-header"));
    if (header) {
      header.classList.add("modal__header", "sd-modal__header");
      const heading = header.querySelector("h1, h2, h3");
      if (heading) {
        heading.classList.add("modal__heading");
        if (!heading.id) heading.id = `${dialog.id || "dialog"}-title`;
        dialog.setAttribute("aria-labelledby", heading.id);
      }
      const close = header.querySelector('.dialog-close-btn, [id$="CloseBtn"], button[aria-label="بستن"]');
      if (close) {
        close.classList.add("close-button", "modal__close-trigger");
        close.setAttribute("aria-label", close.getAttribute("aria-label") || "بستن");
        if (!close.title) close.title = "بستن";
        if (!close.querySelector("svg")) close.innerHTML = CLOSE_ICON;
      }
    }

    let start = header ? kids.indexOf(header) + 1 : 0;
    while (kids[start] && kids[start].matches('nav, [role="tablist"], .idea-lab-tabs, .focus-presets-bar, .course-hub-nav')) {
      kids[start].classList.add("sd-modal__subheader");
      start++;
    }
    let end = kids.length;
    const last = kids[kids.length - 1];
    if (last && last !== header && end - 1 >= start && /(^|\s)[\w-]*-(actions|footer)(\s|$)/.test(last.className)) {
      last.classList.add("modal__footer", "sd-modal__footer");
      end = kids.length - 1;
    }
    const bodyKids = kids.slice(start, end);
    if (bodyKids.length) {
      const body = document.createElement("div");
      body.className = "modal__body modal__body--scroll-inside sd-modal__body";
      bodyKids[0].before(body);
      body.append(...bodyKids);
    }

    dialog.addEventListener("close", () => {
      const opener = dialog._sdOpener;
      dialog._sdOpener = null;
      if (opener && opener.isConnected && !opener.closest("dialog:not([open])")) {
        setTimeout(() => opener.focus({ preventScroll: true }), 0);
      }
    });
  }

  function isVisible(el) {
    return Boolean(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  }

  // Initial focus: an explicit [data-initial-focus] field, else the heading
  // (announces the dialog without jumping into a long form or onto "close").
  function focusInitial(dialog) {
    const target = [...dialog.querySelectorAll("[data-initial-focus]")].find((el) => !el.disabled && isVisible(el));
    if (target) return target.focus({ preventScroll: true });
    const heading = dialog.querySelector(".modal__heading");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      const body = dialog.querySelector(".sd-modal__body");
      if (body) body.scrollTop = 0;
    }
  }

  SDUI.isBackdropClick = isBackdropClick;

  SDUI.enhanceDialogs = function (root = document) {
    root.querySelectorAll("dialog").forEach(enhanceDialog);
  };

  if (global.HTMLDialogElement && !HTMLDialogElement.prototype._sdPatched) {
    const nativeShowModal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function (...args) {
      const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
      enhanceDialog(this);
      nativeShowModal.apply(this, args);
      if (opener && !opener.closest("dialog")) {
        const source = opener.getBoundingClientRect();
        const target = this.getBoundingClientRect();
        const x = Math.max(10, Math.min(90, (source.left + source.width / 2 - target.left) / target.width * 100));
        const y = Math.max(10, Math.min(90, (source.top + source.height / 2 - target.top) / target.height * 100));
        this.style.setProperty("--sd-morph-origin", `${x}% ${y}%`);
      } else {
        this.style.removeProperty("--sd-morph-origin");
      }
      this._sdOpener = opener;
      focusInitial(this);
    };
    HTMLDialogElement.prototype._sdPatched = true;
  }

  // ---------------------------------------------------------------
  // Form validation: inline Persian messages (.field-error, aria-invalid)
  // ---------------------------------------------------------------
  function persianMessage(field) {
    const v = field.validity;
    const tag = field.tagName;
    if (v.valueMissing) {
      if (field.type === "checkbox" || field.type === "radio") return "این گزینه را انتخاب کن.";
      if (tag === "SELECT") return "یک گزینه انتخاب کن.";
      if (field.type === "date") return "تاریخ را انتخاب کن.";
      return "این فیلد را پر کن.";
    }
    if (v.typeMismatch) {
      if (field.type === "url") return "یک نشانی معتبر وارد کن؛ مثلاً https://example.com";
      if (field.type === "email") return "یک ایمیل معتبر وارد کن.";
      return "قالب مقدار واردشده درست نیست.";
    }
    if (v.tooShort) return `دست‌کم ${field.minLength} نویسه لازم است.`;
    if (v.tooLong) return `حداکثر ${field.maxLength} نویسه مجاز است.`;
    if (v.rangeUnderflow) return `مقدار باید دست‌کم ${field.min} باشد.`;
    if (v.rangeOverflow) return `مقدار باید حداکثر ${field.max} باشد.`;
    if (v.patternMismatch) return field.title || "قالب مقدار واردشده درست نیست.";
    if (v.badInput) return "مقدار واردشده معتبر نیست.";
    return field.validationMessage || "مقدار واردشده معتبر نیست.";
  }

  let errorSeq = 0;
  function fieldContainer(field) {
    return field.closest(".form-group, .vu-field, .pp-field, .sd-field, .session-item .form-group") || field.parentElement;
  }

  SDUI.showFieldError = function (field, message) {
    const box = fieldContainer(field);
    let err = box.querySelector(":scope > .field-error");
    if (!err) {
      err = document.createElement("p");
      err.className = "field-error";
      err.id = `sd-err-${++errorSeq}`;
      box.appendChild(err);
    }
    err.textContent = message;
    err.setAttribute("data-visible", "true");
    box.setAttribute("data-invalid", "true");
    field.setAttribute("aria-invalid", "true");
    const ids = new Set((field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
    ids.add(err.id);
    field.setAttribute("aria-describedby", [...ids].join(" "));
  };

  SDUI.clearFieldError = function (field) {
    const box = fieldContainer(field);
    const err = box && box.querySelector(":scope > .field-error");
    field.removeAttribute("aria-invalid");
    if (box) box.removeAttribute("data-invalid");
    if (err) {
      err.removeAttribute("data-visible");
      err.textContent = "";
    }
  };

  function enhanceForm(form) {
    if (form._sdValidation) return;
    form._sdValidation = true;
    let firstInvalid = null;
    form.addEventListener(
      "invalid",
      (e) => {
        const field = e.target;
        e.preventDefault(); // replace the browser bubble with an inline message
        SDUI.showFieldError(field, persianMessage(field));
        if (!firstInvalid) {
          firstInvalid = field;
          queueMicrotask(() => {
            const f = firstInvalid;
            firstInvalid = null;
            if (f && f.isConnected) (f._sdFocusTarget || f).focus(); // islands expose their visible control
          });
        }
      },
      true
    );
    const recheck = (e) => {
      const field = e.target;
      if (field.getAttribute && field.getAttribute("aria-invalid") === "true" && field.validity && field.validity.valid) {
        SDUI.clearFieldError(field);
      }
    };
    form.addEventListener("input", recheck);
    form.addEventListener("change", recheck);
  }

  SDUI.enhanceForms = function (root = document) {
    root.querySelectorAll("form").forEach(enhanceForm);
  };

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------

  SDUI.choose = function ({ title, message, actions = [], checkbox = null, tone = "default" } = {}) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = `modal__dialog sd-modal sd-modal--sm sd-modal--confirm sd-choice sd-choice--${tone}`;
      dialog.dataset.size = "sm";
      dialog.dataset.variant = "confirm";
      dialog.dataset.dismiss = "backdrop";
      const uid = `sd-choice-${Math.random().toString(36).slice(2, 8)}`;
      dialog.setAttribute("aria-labelledby", `${uid}-title`);
      dialog.setAttribute("aria-describedby", `${uid}-desc`);
      dialog._sdEnhanced = true;

      const header = document.createElement("header");
      header.className = "modal__header sd-modal__header";
      const h = document.createElement("h2");
      h.className = "modal__heading";
      h.id = `${uid}-title`;
      h.textContent = title || "";
      header.append(h);

      const body = document.createElement("div");
      body.className = "modal__body sd-modal__body";
      const p = document.createElement("p");
      p.id = `${uid}-desc`;
      p.className = "sd-choice__message";
      p.textContent = message || "";
      body.append(p);
      let box = null;
      if (checkbox) {
        const label = document.createElement("label");
        label.className = "sd-choice__check";
        box = document.createElement("input");
        box.type = "checkbox";
        box.className = "checkbox";
        box.checked = Boolean(checkbox.checked);
        const span = document.createElement("span");
        span.textContent = checkbox.label;
        label.append(box, span);
        body.append(label);
      }

      const footer = document.createElement("div");
      footer.className = "modal__footer sd-modal__footer sd-choice__actions";
      let result = null;
      let primary = null;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve({ value: result, checked: box ? box.checked : false });
        setTimeout(() => dialog.remove(), 0);
      };
      for (const a of actions) {
        const b = document.createElement("button");
        b.type = "button";
        const variant = a.variant || "secondary";
        b.className = `button button--${variant === "danger" ? "danger" : variant} button--md`;
        b.textContent = a.label;
        b.addEventListener("click", () => {
          result = a.value;
          dialog.close();
          finish(); // don't wait for the async "close" event
        });
        if (variant === "primary" || variant === "danger") {
          b.classList.add("button--primary-action");
          if (!primary) primary = b;
        }
        footer.append(b);
      }

      dialog.append(header, body, footer);
      dialog.addEventListener("close", finish); // Escape / backdrop / external close
      applyDismissPolicy(dialog); // backdrop click = cancel
      document.body.append(dialog);
      dialog.showModal();
      (primary || footer.querySelector("button") || h).focus({ preventScroll: true });
    });
  };

  // Styled replacements for window.alert / window.confirm.
  SDUI.alert = function (message, { title = "", okLabel = "باشه", tone = "default" } = {}) {
    return SDUI.choose({
      title: title || "StuDash",
      message,
      tone,
      actions: [{ label: okLabel, value: true, variant: "primary" }],
    }).then(() => undefined);
  };

  SDUI.confirm = function (message, { title = "", okLabel = "تأیید", cancelLabel = "انصراف", danger = false } = {}) {
    return SDUI.choose({
      title: title || (danger ? "مطمئنی؟" : "تأیید"),
      message,
      tone: danger ? "danger" : "default",
      actions: [
        { label: cancelLabel, value: false, variant: "secondary" },
        { label: okLabel, value: true, variant: danger ? "danger" : "primary" },
      ],
    }).then((r) => r.value === true);
  };

  // ---------------------------------------------------------------
  // Popovers: one open at a time, outside click + Escape close, focus returns.
  //   SDUI.popover(trigger, panel, { onOpen, onClose }) → { open, close, toggle, isOpen }
  // ---------------------------------------------------------------
  const openPopovers = new Set();
  SDUI.closePopovers = function (except = null) {
    for (const p of [...openPopovers]) if (p !== except) p.close({ restoreFocus: false });
  };

  SDUI.popover = function (trigger, panel, { onOpen, onClose } = {}) {
    if (!trigger || !panel) return null;
    panel.classList.add("sd-popover-panel");
    trigger.setAttribute("aria-haspopup", trigger.getAttribute("aria-haspopup") || "true");
    trigger.setAttribute("aria-expanded", "false");
    if (panel.id) trigger.setAttribute("aria-controls", panel.id);

    const api = {
      isOpen: () => !panel.hidden,
      open() {
        if (!panel.hidden) return;
        SDUI.closePopovers(api);
        panel.hidden = false;
        trigger.setAttribute("aria-expanded", "true");
        openPopovers.add(api);
        document.addEventListener("pointerdown", onOutside, true);
        document.addEventListener("keydown", onKey, true);
        if (onOpen) onOpen();
      },
      close({ restoreFocus = true } = {}) {
        if (panel.hidden) return;
        panel.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        openPopovers.delete(api);
        document.removeEventListener("pointerdown", onOutside, true);
        document.removeEventListener("keydown", onKey, true);
        if (restoreFocus && panel.contains(document.activeElement)) trigger.focus({ preventScroll: true });
        if (onClose) onClose();
      },
      toggle() { panel.hidden ? api.open() : api.close(); },
    };
    function onOutside(e) {
      const path = e.composedPath ? e.composedPath() : [];
      if (path.includes(panel) || path.includes(trigger)) return;
      api.close({ restoreFocus: false });
    }
    function onKey(e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        api.close();
      }
    }
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      api.toggle();
    });
    return api;
  };


  // ---------------------------------------------------------------
  // Emoji: one Apple-style look on every OS
  // emoji-map.js (built by scripts/build-emoji.mjs) maps each emoji StuDash
  // uses to a 64px PNG in icons/emoji/. Apple devices already render Apple
  // Color Emoji, so nothing is swapped there. Elsewhere each emoji is wrapped
  // in <span class="sd-emoji"> that keeps the character (textContent, copy and
  // screen readers are unchanged) and paints the image behind it.
  // ---------------------------------------------------------------
  const EMOJI_BASE = (() => {
    try { return new URL("icons/emoji/", document.currentScript && document.currentScript.src).href; }
    catch (e) { return "icons/emoji/"; }
  })();
  const isApplePlatform = () => {
    const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    return /mac|iphone|ipad|ipod/i.test(p);
  };
  // React-owned trees (HeroUI Select/DatePicker islands and their popovers) are never touched.
  const EMOJI_SKIP = "script, style, textarea, input, select, option, code, pre, svg, [contenteditable], .sd-emoji, .sd-no-emoji, [data-sd-island], .sd-overlay-root, [role=listbox], [data-react-aria-top-layer]";
  let emojiRe = null;
  function emojiPattern() {
    const map = global.StudashEmojiMap;
    if (!map) return null;
    if (!emojiRe) {
      const keys = Object.keys(map).sort((a, b) => b.length - a.length)
        .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      // Optional U+FE0F after keys stored without it.
      emojiRe = keys.length ? new RegExp(`(?:${keys.join("|")})\\uFE0F?`, "gu") : null;
    }
    return emojiRe;
  }
  const lookupEmoji = (text) => {
    const map = global.StudashEmojiMap || {};
    return map[text] || map[text.replace(/️/g, "")] || map[`${text}️`] || null;
  };

  SDUI.emoji = function (char) {
    const span = document.createElement("span");
    span.className = "sd-emoji";
    span.textContent = char;
    const file = SDUI.emojiEnabled ? lookupEmoji(char) : null;
    if (file) span.style.setProperty("--sd-emoji-src", `url("${EMOJI_BASE}${file}")`);
    else span.classList.add("sd-emoji--native");
    return span;
  };

  function emojifyTextNode(node) {
    const re = emojiPattern();
    const text = node.nodeValue;
    if (!re || !text || text.length > 5000) return;
    re.lastIndex = 0;
    if (!re.test(text)) return;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(re)) {
      if (!lookupEmoji(m[0])) continue;
      if (m.index > last) frag.append(text.slice(last, m.index));
      frag.append(SDUI.emoji(m[0]));
      last = m.index + m[0].length;
    }
    if (!last) return;
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }

  SDUI.emojify = function (root) {
    if (!SDUI.emojiEnabled || !root) return;
    if (root.nodeType === 3) {
      if (!root.parentElement || !root.parentElement.closest(EMOJI_SKIP)) emojifyTextNode(root);
      return;
    }
    if (root.nodeType !== 1 || root.closest(EMOJI_SKIP)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest(EMOJI_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(emojifyTextNode);
  };

  SDUI.emojiEnabled = false;
  SDUI.startEmoji = function ({ force = false } = {}) {
    if (!global.StudashEmojiMap || (!force && isApplePlatform())) return false;
    SDUI.emojiEnabled = true;
    document.documentElement.classList.add("sd-emoji-images");
    SDUI.emojify(document.body);
    const pending = new Set();
    let scheduled = false;
    const flush = () => {
      scheduled = false;
      for (const n of pending) if (n.isConnected) SDUI.emojify(n);
      pending.clear();
    };
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") pending.add(r.target);
        else r.addedNodes.forEach((n) => pending.add(n));
      }
      if (!scheduled) { scheduled = true; queueMicrotask(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    return true;
  };
  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------
  function boot() {
    SDUI.enhanceDialogs();
    SDUI.enhanceForms();
    SDUI.initRovingGroups();
    SDUI.startEmoji();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  global.SDUI = SDUI;
})(window);