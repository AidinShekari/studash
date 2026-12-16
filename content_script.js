// ===============================================================
// StuDash content script
//  1. vu.um.ac.ir: tell the background when an assignment page loads, so a
//     submit / remove shows up on the dashboard within seconds.
//  2. Every top-level page: the floating study-timer widget.
// Pooya gradebook scraping lives in pooya-gradebook-page.js (GradeItems.php only).
// ===============================================================
(function () {
  "use strict";

  // ---------------------------------------------------------------
  // 1. VU assignment activity hook
  // ---------------------------------------------------------------
  if (location.hostname === "vu.um.ac.ir" && window === window.top && /\/mod\/assign\/view\.php/.test(location.pathname)) {
    const ping = () => {
      try { chrome.runtime.sendMessage({ action: "VU_ASSIGN_ACTIVITY" }).catch(() => {}); } catch (e) {}
    };
    ping(); // Moodle lands here after submit, remove and save-draft
    window.addEventListener("pagehide", ping, { once: true });
  }

  // ---------------------------------------------------------------
  // 2. Floating study timer
  // ---------------------------------------------------------------
  if (window !== window.top) return;
  if (location.protocol === "chrome-extension:") return;
  if (document.getElementById("studash-floating-root")) return;

  const MODE = {
    study: { label: "پارت مطالعه", icon: "target" },
    break: { label: "استراحت", icon: "cup" },
    stopwatch: { label: "کرنومتر", icon: "stopwatch" },
  };

  // Inline SVG icons (stroke = currentColor) so every OS renders them the same.
  const ICONS = {
    play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
    minimize: '<path d="M6 12h12"/>',
    close: '<path d="M7 7l10 10M17 7 7 17"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
    cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9Z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M9 3.5v2.5M12.5 3.5v2.5"/>',
    stopwatch: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 3h4M18.5 6.5 17 8"/>',
    book: '<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5v-14Z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  };
  const svg = (name, size = 16) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  const faDigits = (v) => String(v).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  const pad = (n) => String(n).padStart(2, "0");
  const formatTime = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return faDigits(h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
  };

  // Load Vazirmatn from the extension (an @font-face inside a shadow root is ignored).
  const FONT = "StudashVazirmatn";
  try {
    if (![...document.fonts].some((f) => f.family === FONT)) {
      const face = new FontFace(FONT, `url(${chrome.runtime.getURL("fonts/vazirmatn/Vazirmatn-Variable.woff2")}) format("woff2")`, {
        weight: "100 900",
        display: "swap",
      });
      document.fonts.add(face);
      face.load().catch(() => {});
    }
  } catch (e) {}

  // Host: the only fixed-position element.
  const host = document.createElement("div");
  host.id = "studash-floating-root";
  host.style.cssText = "position:fixed;z-index:2147483647;inset:auto auto 24px 24px;display:none;";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  // Follow the StuDash appearance: theme.js publishes resolved colours for both modes.
  const schemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  let palette = null;
  function applyPalette() {
    if (!palette) return;
    const mode = palette.mode === "system" ? (schemeQuery.matches ? "dark" : "light") : palette.mode;
    const tokens = palette[mode];
    if (!tokens) return;
    for (const [key, value] of Object.entries(tokens)) host.style.setProperty(`--w-${key}`, value);
  }

  shadow.innerHTML = `
    <style>
      :host {
        --w-surface: #1a1d38; --w-fg: #f4f1ea; --w-muted: #9aa0c0; --w-border: rgba(255,255,255,.12);
        --w-accent: #f2a65a; --w-accent-hover: #f7b96e; --w-accent-text: #f2a65a; --w-on-accent: #1a1329;
        --w-success: #6fcf97; --w-success-text: #6fcf97; --w-on-success: #0d2217; --w-shadow: rgba(0,0,0,.35);
        --tone: var(--w-accent); --tone-text: var(--w-accent-text); --on-tone: var(--w-on-accent);
        all: initial;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      .card {
        font-family: ${FONT}, Vazirmatn, Tahoma, system-ui, sans-serif;
        direction: rtl; color: var(--w-fg); line-height: 1.4;
        width: 248px; padding: 12px 14px 14px;
        background: var(--w-surface);
        border: 1px solid var(--w-border);
        border-radius: 18px;
        box-shadow: 0 12px 32px -8px var(--w-shadow), 0 2px 6px -2px var(--w-shadow);
        cursor: grab; touch-action: none; user-select: none;
        display: grid; gap: 10px;
      }
      .card.dragging { cursor: grabbing; }
      .card[data-mode="break"] { --tone: var(--w-success); --tone-text: var(--w-success-text); --on-tone: var(--w-on-success); }
      .card[data-mode="stopwatch"] { --tone: var(--w-fg); --tone-text: var(--w-fg); --on-tone: var(--w-surface); }

      .head { display: flex; align-items: center; gap: 8px; }
      .mode {
        display: inline-flex; align-items: center; gap: 6px;
        font-size: 12px; font-weight: 600; color: var(--tone-text);
      }
      .mode .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--tone); }
      .card.paused .mode .dot { opacity: .35; }
      .spacer { flex: 1; }

      button {
        font: inherit; color: inherit; background: none; border: 0; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background-color .15s ease, color .15s ease, opacity .15s ease;
      }
      button:focus-visible { outline: 2px solid var(--tone); outline-offset: 2px; }
      .icon-btn { width: 26px; height: 26px; border-radius: 8px; color: var(--w-muted); }
      .icon-btn:hover { background: color-mix(in srgb, var(--w-fg) 8%, transparent); color: var(--w-fg); }

      .subject {
        display: flex; align-items: center; gap: 6px; min-width: 0;
        font-size: 12.5px; color: var(--w-muted);
      }
      .subject span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      .row { display: flex; align-items: center; gap: 8px; }
      .time {
        flex: 1; font-size: 30px; font-weight: 700; letter-spacing: -.5px;
        font-variant-numeric: tabular-nums; direction: ltr; text-align: right;
      }
      .primary {
        width: 40px; height: 40px; border-radius: 50%;
        background: var(--tone); color: var(--on-tone);
      }
      .primary:hover { opacity: .9; }
      .secondary {
        width: 34px; height: 34px; border-radius: 50%; color: var(--w-muted);
        background: color-mix(in srgb, var(--w-fg) 7%, transparent);
      }
      .secondary:hover { color: var(--w-fg); background: color-mix(in srgb, var(--w-fg) 12%, transparent); }

      .bar { height: 4px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--w-fg) 10%, transparent); }
      .bar i { display: block; height: 100%; width: 0; border-radius: inherit; background: var(--tone); transition: width 1s linear; }
      .card[data-mode="stopwatch"] .bar { display: none; }

      /* Minimised: a small round bubble with a progress ring */
      .bubble {
        display: none; position: relative; width: 56px; height: 56px; border-radius: 50%;
        background: var(--w-surface); border: 1px solid var(--w-border); color: var(--w-fg);
        box-shadow: 0 8px 22px -6px var(--w-shadow);
        cursor: grab; touch-action: none;
        font-family: ${FONT}, Vazirmatn, Tahoma, system-ui, sans-serif;
        flex-direction: column; align-items: center; justify-content: center; line-height: 1;
      }
      .bubble svg.ring { position: absolute; inset: 3px; width: 48px; height: 48px; transform: rotate(-90deg); }
      .bubble .ring-bg { stroke: color-mix(in srgb, var(--w-fg) 10%, transparent); }
      .bubble .ring-fg { stroke: var(--tone); transition: stroke-dashoffset 1s linear; }
      .bubble b { font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .bubble small { font-size: 9.5px; color: var(--w-muted); margin-top: 2px; }
      .min .card { display: none; }
      .min .bubble { display: flex; }

      @media (prefers-reduced-motion: reduce) {
        .bar i, .bubble .ring-fg, button { transition: none; }
      }
    </style>
    <div class="wrap">
      <section class="card" part="card" role="group" aria-label="تایمر مطالعه StuDash">
        <div class="head">
          <span class="mode"><span class="dot"></span><span class="mode-icon"></span><span class="mode-label"></span></span>
          <span class="spacer"></span>
          <button type="button" class="icon-btn" data-act="minimize" title="کوچک کردن" aria-label="کوچک کردن">${svg("minimize", 15)}</button>
          <button type="button" class="icon-btn" data-act="close" title="پنهان تا پایان این جلسه" aria-label="پنهان کردن">${svg("close", 15)}</button>
        </div>
        <div class="subject">${svg("book", 14)}<span class="subject-text"></span></div>
        <div class="row">
          <div class="time" aria-live="off"></div>
          <button type="button" class="secondary" data-act="reset" title="ریست" aria-label="ریست تایمر">${svg("reset", 16)}</button>
          <button type="button" class="primary" data-act="toggle"></button>
        </div>
        <div class="bar"><i></i></div>
      </section>
      <div class="bubble" role="button" tabindex="0" aria-label="باز کردن تایمر">
        <svg class="ring" viewBox="0 0 48 48" aria-hidden="true">
          <circle class="ring-bg" cx="24" cy="24" r="21" fill="none" stroke-width="3"/>
          <circle class="ring-fg" cx="24" cy="24" r="21" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="131.95" stroke-dashoffset="131.95"/>
        </svg>
        <b class="bubble-time"></b><small>دقیقه</small>
      </div>
    </div>`;

  const $ = (sel) => shadow.querySelector(sel);
  const wrap = $(".wrap");
  const card = $(".card");
  const bubble = $(".bubble");
  const el = {
    modeIcon: $(".mode-icon"),
    modeLabel: $(".mode-label"),
    subject: $(".subject-text"),
    time: $(".time"),
    toggle: $('[data-act="toggle"]'),
    bar: $(".bar i"),
    ring: $(".ring-fg"),
    bubbleTime: $(".bubble-time"),
  };

  let state = null;
  let minimized = false;
  let dismissedMode = null; // closed with × → hidden until this session ends
  let lastToggleRunning = null;
  let lastMode = null;

  const isActive = () => state && (state.isRunning || state.isPaused);

  function currentSeconds() {
    if (!state) return 0;
    const live = state.isRunning && !state.isPaused;
    if (state.mode === "stopwatch") {
      return live && state.startedAt ? Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000)) : state.elapsedSeconds || 0;
    }
    return live && state.targetEndTime
      ? Math.max(0, Math.ceil((state.targetEndTime - Date.now()) / 1000))
      : state.remainingSeconds || 0;
  }

  function tick() {
    if (!isActive()) return;
    const secs = currentSeconds();
    el.time.textContent = formatTime(secs);
    el.bubbleTime.textContent = faDigits(Math.floor(secs / 60));
    const total = state.totalSeconds || (state.mode === "break" ? state.breakMinutes : state.studyMinutes) * 60 || 0;
    const done = state.mode === "stopwatch" || !total ? 0 : Math.min(1, Math.max(0, 1 - secs / total));
    el.bar.style.width = `${done * 100}%`;
    el.ring.style.strokeDashoffset = String(131.95 * (1 - done));
    if (state.mode !== "stopwatch" && secs <= 0 && state.isRunning) {
      state.isRunning = false;
      send("GET_TIMER_STATE");
    }
  }

  function render() {
    // The dismissal ends with the session (stopped, finished, or switched mode).
    if (dismissedMode && (!isActive() || state.mode !== dismissedMode)) {
      dismissedMode = null;
      try { chrome.storage.local.remove("floatingTimerDismissed"); } catch (e) {}
    }
    const visible = isActive() && state.showFloatingWidget !== false && !dismissedMode;
    host.style.display = visible ? "block" : "none";
    if (!visible) return;

    const mode = MODE[state.mode] ? state.mode : "study";
    if (mode !== lastMode) {
      lastMode = mode;
      card.dataset.mode = mode;
      el.modeIcon.innerHTML = svg(MODE[mode].icon, 13);
      el.modeLabel.textContent = MODE[mode].label;
      // The bubble takes its tone from the card's mode
      bubble.style.setProperty("--tone", mode === "break" ? "var(--w-success)" : mode === "stopwatch" ? "var(--w-fg)" : "var(--w-accent)");
    }
    card.classList.toggle("paused", !state.isRunning);
    wrap.classList.toggle("min", minimized);
    el.subject.textContent = state.subjectTitle || "مطالعه آزاد"; // textContent: never parsed as HTML
    el.subject.parentElement.title = el.subject.textContent;

    const running = Boolean(state.isRunning);
    if (running !== lastToggleRunning) {
      lastToggleRunning = running;
      el.toggle.innerHTML = svg(running ? "pause" : "play", 18);
      el.toggle.title = running ? "توقف" : "ادامه";
      el.toggle.setAttribute("aria-label", el.toggle.title);
    }
    tick();
  }

  function send(action) {
    try {
      chrome.runtime.sendMessage({ action }, (st) => {
        if (chrome.runtime.lastError) return;
        if (st && !st.error) { state = st; render(); }
      });
    } catch (e) {}
  }

  // Buttons (click fires only when the pointer did not drag; see below)
  shadow.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    e.stopPropagation();
    switch (btn.dataset.act) {
      case "toggle":
        send(state.isRunning ? "PAUSE_TIMER" : state.isPaused ? "RESUME_TIMER" : "START_TIMER");
        break;
      case "reset":
        send("RESET_TIMER");
        break;
      case "minimize":
        minimized = true;
        saveUi();
        render();
        break;
      case "close":
        dismissedMode = state.mode;
        try { chrome.storage.local.set({ floatingTimerDismissed: { mode: state.mode, at: Date.now() } }); } catch (err) {}
        render();
        break;
    }
  });

  const expand = () => { minimized = false; saveUi(); render(); };
  bubble.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); expand(); }
  });

  // ---- Dragging (pointer events: mouse, pen and touch) ----
  const MARGIN = 8;
  function clampInto(left, top) {
    const r = host.getBoundingClientRect();
    const maxLeft = Math.max(MARGIN, window.innerWidth - r.width - MARGIN);
    const maxTop = Math.max(MARGIN, window.innerHeight - r.height - MARGIN);
    return [Math.min(Math.max(MARGIN, left), maxLeft), Math.min(Math.max(MARGIN, top), maxTop)];
  }
  function placeAt(left, top) {
    const [l, t] = clampInto(left, top);
    host.style.inset = `${t}px auto auto ${l}px`;
    return [l, t];
  }

  function startDrag(e) {
    if (e.button !== 0 || e.target.closest("button")) return;
    const handle = e.currentTarget;
    const rect = host.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
    let moved = false;
    handle.setPointerCapture(e.pointerId);

    const onMove = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 4) return; // a click, not a drag
      moved = true;
      card.classList.add("dragging");
      placeAt(start.left + dx, start.top + dy);
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      card.classList.remove("dragging");
      if (moved) {
        const r = host.getBoundingClientRect();
        try { chrome.storage.local.set({ focusTimerPosition: { left: r.left, top: r.top } }); } catch (err) {}
      } else if (handle === bubble) {
        expand();
      }
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  }
  card.addEventListener("pointerdown", startDrag);
  bubble.addEventListener("pointerdown", startDrag);

  // Keep the widget on screen when the window shrinks.
  window.addEventListener("resize", () => {
    if (host.style.display === "none" || !host.style.inset.endsWith("px")) return;
    const r = host.getBoundingClientRect();
    placeAt(r.left, r.top);
  });

  function saveUi() {
    try { chrome.storage.local.set({ floatingTimerMinimized: minimized }); } catch (e) {}
  }

  // ---- State ----
  try {
    chrome.storage.local.get(["appearancePalette", "focusTimerPosition", "floatingTimerMinimized", "floatingTimerDismissed"], (res) => {
      if (!res) return;
      palette = res.appearancePalette || null;
      applyPalette();
      minimized = Boolean(res.floatingTimerMinimized);
      dismissedMode = (res.floatingTimerDismissed && res.floatingTimerDismissed.mode) || null;
      const pos = res.focusTimerPosition;
      if (pos) {
        // Older versions saved "123px" strings.
        const left = parseFloat(pos.left);
        const top = parseFloat(pos.top);
        if (Number.isFinite(left) && Number.isFinite(top)) {
          requestAnimationFrame(() => placeAt(left, top));
        }
      }
      send("GET_TIMER_STATE");
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.appearancePalette) { palette = changes.appearancePalette.newValue; applyPalette(); }
      if (changes.floatingTimerMinimized) { minimized = Boolean(changes.floatingTimerMinimized.newValue); render(); }
      if (changes.floatingTimerDismissed) {
        dismissedMode = (changes.floatingTimerDismissed.newValue && changes.floatingTimerDismissed.newValue.mode) || null;
        render();
      }
    });
    schemeQuery.addEventListener("change", applyPalette);
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.action === "TIMER_STATE_UPDATED" && msg.state) {
        state = msg.state;
        render();
      }
    });
  } catch (e) {}

  setInterval(() => { if (!document.hidden) tick(); }, 1000);
})();
