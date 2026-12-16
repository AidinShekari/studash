// Browser tests for ui-kit.js (modals, roving groups, validation). Run: npm run test:browser
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function test(name, fn) {
  try { await fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || ""} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

(async () => {
  // Focus is only reliable once the document has loaded.
  if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r, { once: true }));
  await sleep(50);

  await test("setSelected mirrors state to ARIA and roving tabindex", () => {
    const items = document.querySelectorAll("#group [role=radio]");
    SDUI.setSelected(items, (b) => b.dataset.v === "b");
    eq(items[1].getAttribute("aria-checked"), "true");
    eq(items[0].getAttribute("aria-checked"), "false");
    eq(items[1].tabIndex, 0); eq(items[0].tabIndex, -1);
    eq(items[1].classList.contains("active"), true);
  });

  await test("radiogroup arrows are mirrored in RTL and activate", () => {
    const items = [...document.querySelectorAll("#group [role=radio]")];
    let clicked = null;
    items.forEach((b) => b.addEventListener("click", () => { clicked = b.dataset.v; SDUI.setSelected(items, (x) => x === b); }));
    items[1].focus();
    eq(document.activeElement, items[1], "precondition");
    key(items[1], "ArrowLeft"); // RTL: left = next
    eq(document.activeElement, items[2], "focus"); eq(clicked, "c");
    key(items[2], "Home");
    eq(clicked, "a");
  });

  await test("modal gets official HeroUI structure and an accessible name", () => {
    const d = document.getElementById("d1");
    SDUI.enhanceDialogs();
    ["modal__dialog", "sd-modal"].forEach((c) => eq(d.classList.contains(c), true, c));
    eq(!!d.querySelector(".modal__header .modal__heading"), true, "heading");
    eq(!!d.querySelector(".modal__body #name"), true, "body wraps fields");
    eq(!!d.querySelector(".modal__footer .primary-btn"), true, "footer");
    eq(!!d.querySelector(".modal__close-trigger.close-button"), true, "close");
    eq(document.getElementById(d.getAttribute("aria-labelledby")).textContent, "عنوان مودال");
  });

  await test("initial focus: [data-initial-focus] field, else the heading; focus returns to opener", async () => {
    const opener = document.getElementById("opener");
    opener.focus();
    const d1 = document.getElementById("d1");
    d1.showModal();
    eq(document.activeElement.id, "name", "form dialog");
    d1.close();
    await sleep(20);
    eq(document.activeElement, opener, "return focus");
    opener.focus();
    const d2 = document.getElementById("d2");
    d2.showModal();
    eq(document.activeElement.classList.contains("modal__heading"), true, "heading focus");
    d2.close();
    await sleep(20);
    eq(document.activeElement, opener, "return focus 2");
  });

  await test("validation shows inline Persian messages and clears on input", async () => {
    const d1 = document.getElementById("d1");
    d1.showModal();
    const name = document.getElementById("name");
    const url = document.getElementById("url");
    url.value = "not a url";
    document.getElementById("f1").requestSubmit();
    await sleep(20);
    eq(d1.open, true, "dialog stays open");
    eq(name.getAttribute("aria-invalid"), "true");
    const err = document.getElementById(name.getAttribute("aria-describedby").split(" ").pop());
    eq(err.classList.contains("field-error"), true); eq(err.textContent, "این فیلد را پر کن.");
    eq(document.getElementById(url.getAttribute("aria-describedby").split(" ").pop()).textContent.startsWith("یک نشانی معتبر"), true, "url message");
    eq(document.activeElement, name, "focus first invalid");
    name.value = "ریاضی"; name.dispatchEvent(new Event("input", { bubbles: true }));
    eq(name.hasAttribute("aria-invalid"), false, "cleared");
    d1.close();
  });

  await test("chip helper renders official markup", () => {
    const c = SDUI.chip("ارسال شده", { color: "success" });
    eq(c.className, "chip chip--sm chip--success chip--soft");
    eq(c.querySelector(".chip__label").textContent, "ارسال شده");
  });

  await test("StudashDate works in the page context", () => {
    eq(StudashDate.formatJalali(new Date(2025, 2, 20)), "پنجشنبه ۳۰ اسفند ۱۴۰۳");
  });

  await test("SDUI.choose resolves the clicked action and removes the dialog", async () => {
    const p = SDUI.choose({ title: "برنامه؟", message: "متن", actions: [{ value: null, label: "انصراف", variant: "ghost" }, { value: "merge", label: "ادغام" }, { value: "replace", label: "جایگزینی", variant: "primary" }] });
    const d = document.querySelector("dialog.sd-choice");
    eq(d.open, true, "open");
    eq(document.getElementById(d.getAttribute("aria-labelledby")).textContent, "برنامه؟", "name");
    eq(document.activeElement.textContent, "جایگزینی", "primary focused");
    eq(getComputedStyle(d.querySelector(".button--primary")).order, "2", "primary is last");
    d.querySelectorAll("button")[1].click();
    const r = await p;
    eq(r.value, "merge");
    await sleep(10);
    eq(document.querySelector("dialog.sd-choice"), null, "removed");
  });

  await test("SDUI.choose: cancel resolves null and reports the checkbox", async () => {
    const p = SDUI.choose({ title: "قطع", message: "؟", checkbox: { label: "حذف درس‌ها" }, actions: [{ value: null, label: "انصراف", variant: "ghost" }, { value: "ok", label: "قطع", variant: "danger" }] });
    const d = document.querySelector("dialog.sd-choice");
    eq(d.querySelector(".button--danger") !== null, true, "danger variant");
    d.querySelector("input[type=checkbox]").click();
    d.querySelector(".button--ghost").click();
    const r = await p;
    eq(r.value, null); eq(r.checked, true);
  });

  await test("theme: scale and surface are validated and applied to <html>", () => {
    const T = StudashTheme;
    eq(T.DEFAULTS.scale, "normal"); eq(T.DEFAULTS.surface, "glass");
    const a = T.apply({ scale: "large", surface: "solid" });
    eq(a.scale, "large"); eq(a.surface, "solid");
    eq(document.documentElement.dataset.scale, "large");
    eq(document.documentElement.dataset.surface, "solid");
    const b = T.apply({ scale: "huge", surface: "metal" });
    eq(b.scale, "normal", "invalid scale falls back"); eq(b.surface, "glass", "invalid surface falls back");
    eq(document.documentElement.dataset.surface, "glass");
  });

  await test("theme: wallpaper, dim and colour are validated and applied to <html>", () => {
    const T = StudashTheme;
    const root = document.documentElement;
    eq(T.DEFAULTS.wallpaper, "aurora");
    const a = T.apply({ wallpaper: "dusk", wallpaperDim: 45, wallpaperColor: "#336699" });
    eq(a.wallpaper, "dusk"); eq(root.dataset.wallpaper, "dusk");
    eq(root.style.getPropertyValue("--sd-wallpaper-dim"), "45%");
    eq(root.style.getPropertyValue("--sd-wallpaper-color"), "#336699");
    const b = T.apply({ wallpaper: "url(evil)", wallpaperDim: 99, wallpaperColor: "red;x:y" });
    eq(b.wallpaper, "aurora", "unknown wallpaper falls back");
    eq(b.wallpaperDim, 30, "out-of-range dim falls back");
    eq(b.wallpaperColor, "", "non-hex colour is dropped");
    eq(root.style.getPropertyValue("--sd-wallpaper-color"), "");
    T.apply(T.get());
  });

  await test("modal dialogs stay fixed to the viewport (not scrolled with the page)", () => {
    const d = document.getElementById("d2");
    d.showModal();
    eq(getComputedStyle(d).position, "fixed");
    d.close();
  });

  // ---------- Layout-stability regressions ----------
  await test("opening and closing a dialog keeps the page width and scroll position", async () => {
    eq(getComputedStyle(document.documentElement).scrollbarGutter, "stable", "viewport keeps its scrollbar lane");
    // Whichever element owns the page scroll (viewport or body, depending on overflow propagation)
    document.scrollingElement.scrollTop = 600;
    document.body.scrollTop = 600;
    const se = document.scrollingElement.scrollTop > 0 ? document.scrollingElement : document.body;
    await sleep(30);
    eq(se.scrollTop > 0, true, "precondition: page is scrolled");
    const before = { w: document.body.getBoundingClientRect().width, top: se.scrollTop };
    const d = document.getElementById("d2");
    document.getElementById("opener").focus();
    d.showModal();
    await sleep(30);
    eq(document.body.getBoundingClientRect().width, before.w, "body width while open");
    d.close();
    await sleep(30);
    eq(document.body.getBoundingClientRect().width, before.w, "body width after close");
    eq(se.scrollTop, before.top, "scroll position restored");
    se.scrollTop = 0;
  });

  await test("tabbed dialogs keep a fixed shell while tab content changes", async () => {
    const d = document.getElementById("courseHubDialog");
    d.showModal();
    await sleep(30);
    const h1 = d.getBoundingClientRect().height;
    const top1 = d.querySelector(".sd-modal__header").getBoundingClientRect().top;
    document.getElementById("short").classList.remove("active");
    document.getElementById("long").classList.add("active");
    await sleep(30);
    eq(d.getBoundingClientRect().height, h1, "dialog height");
    eq(d.querySelector(".sd-modal__header").getBoundingClientRect().top, top1, "header position");
    const body = d.querySelector(".sd-modal__body");
    eq(body.scrollHeight > body.clientHeight, true, "the body scrolls, not the dialog");
    d.close();
  });

  await test("the active tab of a scrolling tab bar is scrolled into view", async () => {
    const d = document.getElementById("courseHubDialog");
    d.showModal();
    await sleep(30);
    const tabs = [...document.querySelectorAll("#tabs [role=tab]")];
    const list = document.getElementById("tabs");
    eq(list.scrollWidth > list.clientWidth, true, "precondition: tabs overflow");
    eq(getComputedStyle(tabs[2]).whiteSpace, "nowrap", "tab labels stay on one line");
    SDUI.setSelected(tabs, (t) => t === tabs[4]);
    const lr = list.getBoundingClientRect(), r = tabs[4].getBoundingClientRect();
    eq(r.left >= lr.left - 1 && r.right <= lr.right + 1, true, "last tab fully visible");
    d.close();
  });

  await test("truncated titles are reachable by keyboard and expand on Enter", async () => {
    const d = document.getElementById("courseHubDialog");
    d.showModal();
    await sleep(30);
    const t = document.getElementById("hubCourseTitle");
    eq(t.classList.contains("is-truncated"), true, "detected as truncated");
    eq(t.tabIndex, 0, "focusable");
    eq(t.getAttribute("aria-expanded"), "false");
    t.focus();
    key(t, "Enter");
    eq(t.getAttribute("aria-expanded"), "true");
    eq(t.scrollHeight <= t.clientHeight + 1, true, "full text visible");
    d.close();
    d.showModal();
    eq(t.classList.contains("is-expanded"), false, "collapsed again on reopen");
    d.close();
  });

  await test("backdrop policy: only a real backdrop click closes, never a picker drawn outside the box", async () => {
    const d = document.getElementById("d2");
    d.dataset.dismiss = "backdrop";
    d.showModal();
    await sleep(30);
    const r = d.getBoundingClientRect();
    // A portaled option rendered below the dialog box (React Aria select inside the dialog).
    const opt = document.createElement("div");
    opt.style.cssText = `position:fixed;left:${r.left + 10}px;top:${r.bottom + 10}px;width:50px;height:20px`;
    d.append(opt);
    const click = (target, x, y) => {
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: x, clientY: y }));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
    };
    click(opt, r.left + 20, r.bottom + 15);
    eq(d.open, true, "option click keeps the dialog open");
    click(d, 0, 0);
    eq(d.open, true, "keyboard-style click (0,0) is ignored");
    d.dataset.dismiss = "escape";
    click(d, r.left - 5, r.top + 5);
    eq(d.open, true, "escape-only dialogs ignore the backdrop");
    d.dataset.dismiss = "backdrop";
    click(d, r.left - 5, r.top + 5);
    eq(d.open, false, "backdrop click closes");
    opt.remove();
  });

  await test("SDUI.confirm resolves true / false", async () => {
    const p = SDUI.confirm("x", { okLabel: "OK" });
    await sleep(20);
    [...document.querySelectorAll(".sd-choice button")].find((b) => b.textContent === "OK").click();
    eq(await p, true);
    const q = SDUI.confirm("y");
    await sleep(20);
    [...document.querySelectorAll(".sd-choice button")].find((b) => b.textContent === "انصراف").click();
    eq(await q, false);
  });

  await test("emoji: wrapped in .sd-emoji with the image, text unchanged, inputs untouched", async () => {
    window.StudashEmojiMap = { "🎥": "1f3a5.png", "ℹ️": "2139-fe0f.png" };
    SDUI.startEmoji({ force: true });
    const box = document.createElement("p");
    box.textContent = "🎥 ورود به کلاس ℹ️";
    const input = document.createElement("input");
    input.value = "🎥";
    document.body.append(box, input);
    await sleep(10);
    const spans = box.querySelectorAll(".sd-emoji");
    eq(spans.length, 2);
    eq(box.textContent, "🎥 ورود به کلاس ℹ️");
    eq(spans[0].style.getPropertyValue("--sd-emoji-src").includes("icons/emoji/1f3a5.png"), true);
    eq(getComputedStyle(spans[0]).color, "rgba(0, 0, 0, 0)");
    eq(input.value, "🎥");
    box.textContent = "⏳ 🎥"; // re-rendered text is converted again; unknown emoji stay text
    await sleep(10);
    eq(box.querySelectorAll(".sd-emoji").length, 1);
    box.remove(); input.remove();
  });

  await test("sd-switch toggles and reads as a switch", () => {
    const label = document.createElement("label");
    label.className = "sd-field sd-field--row";
    label.innerHTML = '<span class="sd-field__text"><span class="sd-field__label">x</span></span><input type="checkbox" class="sd-switch" role="switch">';
    document.body.append(label);
    const input = label.querySelector("input");
    eq(getComputedStyle(input).appearance, "none");
    label.querySelector(".sd-field__label").click();
    eq(input.checked, true);
    label.remove();
  });

  document.getElementById("results").textContent = JSON.stringify(results);
  document.body.setAttribute("data-done", "true");
})();
