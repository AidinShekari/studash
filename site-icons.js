// Downloaded website favicons are bundled for offline use.
(function (root) {
  const files = {
    "google.com": "google",
    "about.google": "google",
    "um.ac.ir": "fum",
    "vu.um.ac.ir": "fum",
    "chatgpt.com": "chatgpt",
    "chat.openai.com": "chatgpt",
    "openai.com": "chatgpt",
    "claude.ai": "claude",
    "gemini.google.com": "gemini",
    "mail.google.com": "gmail",
    "classroom.google.com": "classroom",
    "github.com": "github",
  };

  function urlFor(raw) {
    try {
      const url = new URL(raw);
      if (!["https:", "http:"].includes(url.protocol)) return "";
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      if (Object.hasOwn(files, host)) return "icons/sites/" + files[host] + ".png";
      return "";
    } catch {
      return "";
    }
  }


  // Hand-drawn logos for StuDash's own launcher tiles (from the Online Edition).
  // Static, trusted markup only; never built from user input.
  const BRANDS = {
    "research": "<svg width=\"36\" height=\"36\" viewBox=\"0 0 36 36\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\"> <rect width=\"36\" height=\"36\" rx=\"9\" fill=\"url(#researchBrandGrad)\" /> <rect x=\"0.5\" y=\"0.5\" width=\"35\" height=\"35\" rx=\"8.5\" stroke=\"rgba(255,255,255,0.2)\" stroke-width=\"1\" /> <g transform=\"translate(6, 6) scale(1)\"> <path d=\"M5.242 13.769L0 9.5 12 0l12 9.5-5.242 4.269C17.548 11.249 14.978 9.5 12 9.5c-2.977 0-5.548 1.748-6.758 4.269z\" fill=\"#FFFFFF\"/> <path d=\"M12 10a7 7 0 1 0 0 14 7 7 0 0 0 0-14z\" fill=\"#38BDF8\"/> <path d=\"M9.5 15H14.5M9.5 17.5H14.5M9.5 20H13\" stroke=\"#FFFFFF\" stroke-width=\"1.3\" stroke-linecap=\"round\"/> <circle cx=\"15.5\" cy=\"18.5\" r=\"1.5\" fill=\"#FBBF24\"/> </g> <defs> <linearGradient id=\"researchBrandGrad\" x1=\"0\" y1=\"0\" x2=\"36\" y2=\"36\" gradientUnits=\"userSpaceOnUse\"> <stop stop-color=\"#0284C7\"/> <stop offset=\"1\" stop-color=\"#075985\"/> </linearGradient> </defs> </svg>",
    "ai": "<svg width=\"36\" height=\"36\" viewBox=\"0 0 36 36\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\"> <rect width=\"36\" height=\"36\" rx=\"9\" fill=\"url(#aiHubBrandGrad)\" /> <rect x=\"0.5\" y=\"0.5\" width=\"35\" height=\"35\" rx=\"8.5\" stroke=\"rgba(255,255,255,0.2)\" stroke-width=\"1\" /> <path d=\"M18 6L20.2 13.8L28 16L20.2 18.2L18 26L15.8 18.2L8 16L15.8 13.8L18 6Z\" fill=\"url(#aiSparkleGrad)\"/> <circle cx=\"10\" cy=\"10\" r=\"2\" fill=\"#38BDF8\"/> <circle cx=\"26\" cy=\"10\" r=\"1.8\" fill=\"#F472B6\"/> <circle cx=\"26\" cy=\"24\" r=\"1.6\" fill=\"#FBBF24\"/> <circle cx=\"10\" cy=\"24\" r=\"1.6\" fill=\"#A78BFA\"/> <path d=\"M10 10L14 14M26 10L22 14M26 24L22 20M10 24L14 20\" stroke=\"rgba(255,255,255,0.45)\" stroke-width=\"1\" stroke-dasharray=\"1.5 1.5\"/> <defs> <linearGradient id=\"aiHubBrandGrad\" x1=\"0\" y1=\"0\" x2=\"36\" y2=\"36\" gradientUnits=\"userSpaceOnUse\"> <stop stop-color=\"#7C3AED\"/> <stop offset=\"1\" stop-color=\"#4C1D95\"/> </linearGradient> <linearGradient id=\"aiSparkleGrad\" x1=\"8\" y1=\"6\" x2=\"28\" y2=\"26\" gradientUnits=\"userSpaceOnUse\"> <stop stop-color=\"#FFFFFF\"/> <stop offset=\"0.6\" stop-color=\"#E0E7FF\"/> <stop offset=\"1\" stop-color=\"#A5B4FC\"/> </linearGradient> </defs> </svg>",
    "pooya": "<svg width=\"36\" height=\"36\" viewBox=\"0 0 36 36\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\"> <rect width=\"36\" height=\"36\" rx=\"9\" fill=\"url(#pooyaBrandGrad)\" /> <rect x=\"0.5\" y=\"0.5\" width=\"35\" height=\"35\" rx=\"8.5\" stroke=\"rgba(255,255,255,0.22)\" stroke-width=\"1\" /> <path d=\"M18 7L8 11.5L18 16L28 11.5L18 7Z\" fill=\"#FFFFFF\"/> <path d=\"M11.5 13.5V18.5C11.5 21 14 23 18 23C22 23 24.5 21 24.5 18.5V13.5L18 16.5L11.5 13.5Z\" fill=\"#E0F2FE\"/> <path d=\"M28 12V18.5\" stroke=\"#FBBF24\" stroke-width=\"1.6\" stroke-linecap=\"round\"/> <circle cx=\"28\" cy=\"19.5\" r=\"1.3\" fill=\"#FBBF24\"/> <path d=\"M13 25.5C14.8 24.8 16.5 25 18 25.8C19.5 25 21.2 24.8 23 25.5V28.5C21.2 27.8 19.5 28 18 28.8C16.5 28 14.8 27.8 13 28.5V25.5Z\" fill=\"#FBBF24\"/> <path d=\"M18 23.5V28.5\" stroke=\"#FFFFFF\" stroke-width=\"1\" stroke-linecap=\"round\"/> <defs> <linearGradient id=\"pooyaBrandGrad\" x1=\"0\" y1=\"0\" x2=\"36\" y2=\"36\" gradientUnits=\"userSpaceOnUse\"> <stop stop-color=\"#0284C7\"/> <stop offset=\"1\" stop-color=\"#1E3A8A\"/> </linearGradient> </defs> </svg>"
  };
  const BRAND_HOSTS = { "pooya.um.ac.ir": "pooya" };

  function renderBrand(container, kind) {
    if (!Object.hasOwn(BRANDS, kind)) return false;
    container.classList.remove("site-monogram");
    container.hidden = false;
    container.innerHTML = BRANDS[kind];
    container.firstElementChild?.setAttribute("aria-hidden", "true");
    return true;
  }

  function render(container, url, title = "") {
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
      if (Object.hasOwn(BRAND_HOSTS, host) && renderBrand(container, BRAND_HOSTS[host])) return;
    } catch {}
    const source = urlFor(url);
    let name = title;
    if (!String(name).trim()) {
      try { name = new URL(url).hostname.replace(/^www\./, ""); } catch { name = ""; }
    }
    const initial = String(name).normalize("NFC").match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() || "؟";
    const showInitial = () => {
      container.replaceChildren();
      container.hidden = false;
      container.classList.add("site-monogram");
      container.textContent = initial;
    };
    container.replaceChildren();
    container.hidden = false;
    container.classList.remove("site-monogram");
    if (!source) {
      showInitial();
      return;
    }
    const image = document.createElement("img");
    image.className = source === "icons/sites/fum.png" ? "site-logo--fum" : "";
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.src = source;
    image.addEventListener("error", () => {
      showInitial();
    }, { once: true });
    container.append(image);
  }

  root.StudashSiteIcons = { urlFor, render, renderBrand };
})(globalThis);
