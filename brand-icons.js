// ===============================================================
// StuDash brand icons: platform logos for pinned sites, the "+" picker
// and the hub dialogs. Glyphs come from icons/brand-data.js (Simple Icons,
// CC0); brands it lacks ship as bundled files in icons/brands/.
//
//   StudashBrands.match(url)      → brand id or null (by hostname)
//   StudashBrands.icon(id)        → HTML for a squircle app icon
//   StudashBrands.siteIcon(site)  → brand icon, else a letter monogram
//   StudashBrands.CATALOG         → picker groups [{id, title, items:[brand]}]
// ===============================================================
(function (g) {
  const DATA = g.StudashBrandData || {};

  // id → { name, url, hosts, si (Simple Icons slug) | img (bundled file), bg?, fg? }
  // hosts: most specific first; a host also matches its subdomains.
  const BRANDS = {
    // ---- messengers & social ----
    telegram: { name: "Telegram", url: "https://web.telegram.org/", hosts: ["telegram.org", "t.me"], si: "telegram" },
    bale: { name: "بله", url: "https://web.bale.ai/", hosts: ["bale.ai"], img: "icons/brands/bale.png" },
    eitaa: { name: "ایتا", url: "https://web.eitaa.com/", hosts: ["eitaa.com", "eitaa.ir"], img: "icons/brands/eitaa.svg" },
    rubika: { name: "روبیکا", url: "https://web.rubika.ir/", hosts: ["rubika.ir"], img: "icons/brands/rubika.png" },
    whatsapp: { name: "WhatsApp", url: "https://web.whatsapp.com/", hosts: ["whatsapp.com"], si: "whatsapp" },
    instagram: { name: "Instagram", url: "https://www.instagram.com/", hosts: ["instagram.com"], si: "instagram", bg: "linear-gradient(45deg,#f9ce34 0%,#ee2a7b 50%,#6228d7 100%)" },
    x: { name: "X", url: "https://x.com/", hosts: ["x.com", "twitter.com"], si: "x" },
    linkedin: { name: "LinkedIn", url: "https://www.linkedin.com/", hosts: ["linkedin.com"], img: "icons/brands/linkedin.png" },
    discord: { name: "Discord", url: "https://discord.com/app", hosts: ["discord.com", "discord.gg"], si: "discord" },
    youtube: { name: "YouTube", url: "https://www.youtube.com/", hosts: ["music.youtube.com:youtubemusic", "youtube.com", "youtu.be"], si: "youtube" },
    youtubemusic: { name: "YouTube Music", url: "https://music.youtube.com/", hosts: [], si: "youtubemusic" },
    aparat: { name: "آپارات", url: "https://www.aparat.com/", hosts: ["aparat.com"], si: "aparat" },
    reddit: { name: "Reddit", url: "https://www.reddit.com/", hosts: ["reddit.com"], si: "reddit" },
    // ---- AI ----
    chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/", hosts: ["chatgpt.com", "chat.openai.com", "openai.com"], img: "icons/brands/chatgpt.png" },
    claude: { name: "Claude", url: "https://claude.ai/", hosts: ["claude.ai", "anthropic.com"], si: "claude" },
    gemini: { name: "Gemini", url: "https://gemini.google.com/", hosts: ["gemini.google.com", "aistudio.google.com"], si: "googlegemini", bg: "linear-gradient(135deg,#1c7df3,#9168c0 60%,#d6645d)" },
    perplexity: { name: "Perplexity", url: "https://www.perplexity.ai/", hosts: ["perplexity.ai"], si: "perplexity" },
    deepseek: { name: "DeepSeek", url: "https://chat.deepseek.com/", hosts: ["deepseek.com"], si: "deepseek" },
    copilot: { name: "Copilot", url: "https://github.com/copilot", hosts: ["github.com/copilot"], si: "githubcopilot" },
    huggingface: { name: "Hugging Face", url: "https://huggingface.co/", hosts: ["huggingface.co"], si: "huggingface" },
    mistral: { name: "Le Chat", url: "https://chat.mistral.ai/", hosts: ["mistral.ai"], si: "mistralai" },
    metaai: { name: "Meta AI", url: "https://www.meta.ai/", hosts: ["meta.ai"], si: "metaai" },
    poe: { name: "Poe", url: "https://poe.com/", hosts: ["poe.com"], si: "poe" },
    v0: { name: "v0", url: "https://v0.dev/", hosts: ["v0.dev", "v0.app"], si: "v0" },
    // ---- Google ----
    gmail: { name: "Gmail", url: "https://mail.google.com/", hosts: ["mail.google.com"], si: "gmail" },
    gdrive: { name: "Google Drive", url: "https://drive.google.com/", hosts: ["drive.google.com"], si: "googledrive" },
    gcalendar: { name: "Google Calendar", url: "https://calendar.google.com/", hosts: ["calendar.google.com"], si: "googlecalendar" },
    gmeet: { name: "Google Meet", url: "https://meet.google.com/", hosts: ["meet.google.com"], si: "googlemeet" },
    gclassroom: { name: "Classroom", url: "https://classroom.google.com/", hosts: ["classroom.google.com"], si: "googleclassroom" },
    gscholar: { name: "Google Scholar", url: "https://scholar.google.com/", hosts: ["scholar.google.com"], si: "googlescholar" },
    gtranslate: { name: "Translate", url: "https://translate.google.com/", hosts: ["translate.google.com"], si: "googletranslate" },
    gmaps: { name: "Maps", url: "https://maps.google.com/", hosts: ["maps.google.com", "google.com/maps"], si: "googlemaps" },
    gdocs: { name: "Docs", url: "https://docs.google.com/document/", hosts: ["docs.google.com/document", "docs.google.com"], si: "googledocs" },
    gsheets: { name: "Sheets", url: "https://docs.google.com/spreadsheets/", hosts: ["docs.google.com/spreadsheets", "sheets.google.com"], si: "googlesheets" },
    gslides: { name: "Slides", url: "https://docs.google.com/presentation/", hosts: ["docs.google.com/presentation", "slides.google.com"], si: "googleslides" },
    gforms: { name: "Forms", url: "https://docs.google.com/forms/", hosts: ["docs.google.com/forms", "forms.google.com"], si: "googleforms" },
    gkeep: { name: "Keep", url: "https://keep.google.com/", hosts: ["keep.google.com"], si: "googlekeep" },
    gphotos: { name: "Photos", url: "https://photos.google.com/", hosts: ["photos.google.com"], si: "googlephotos" },
    gtasks: { name: "Tasks", url: "https://tasks.google.com/", hosts: ["tasks.google.com"], si: "googletasks" },
    glens: { name: "Lens", url: "https://lens.google/", hosts: ["lens.google"], si: "googlelens" },
    gearth: { name: "Earth", url: "https://earth.google.com/", hosts: ["earth.google.com"], si: "googleearth" },
    gnews: { name: "News", url: "https://news.google.com/", hosts: ["news.google.com"], si: "googlenews" },
    gplay: { name: "Play", url: "https://play.google.com/", hosts: ["play.google.com"], si: "googleplay" },
    google: { name: "Google", url: "https://www.google.com/", hosts: ["google.com"], si: "google", bg: "#fff", fg: "#4285F4" },
    // ---- Ferdowsi University ----
    fumvu: { name: "سامانه درسی دانشگاه فردوسی", short: "سامانه درسی", url: "https://vu.um.ac.ir/", hosts: ["vu.um.ac.ir"], img: "icons/brands/fum.png", badge: "VU" },
    fumpooya: { name: "پویا", url: "https://pooya.um.ac.ir/", hosts: ["pooya.um.ac.ir"], img: "icons/brands/fum.png", badge: "پویا" },
    fummail: { name: "ایمیل دانشگاه", url: "https://webmail.um.ac.ir/", hosts: ["webmail.um.ac.ir", "mail.um.ac.ir"], img: "icons/brands/fum.png", badge: "@" },
    fum: { name: "دانشگاه فردوسی", url: "https://www.um.ac.ir/", hosts: ["um.ac.ir"], img: "icons/brands/fum.png" },
    // ---- study & research ----
    github: { name: "GitHub", url: "https://github.com/", hosts: ["github.com"], si: "github" },
    stackoverflow: { name: "Stack Overflow", url: "https://stackoverflow.com/", hosts: ["stackoverflow.com"], si: "stackoverflow" },
    leetcode: { name: "LeetCode", url: "https://leetcode.com/", hosts: ["leetcode.com"], si: "leetcode" },
    kaggle: { name: "Kaggle", url: "https://www.kaggle.com/", hosts: ["kaggle.com"], si: "kaggle" },
    overleaf: { name: "Overleaf", url: "https://www.overleaf.com/", hosts: ["overleaf.com"], si: "overleaf" },
    notion: { name: "Notion", url: "https://www.notion.so/", hosts: ["notion.so", "notion.site"], si: "notion" },
    figma: { name: "Figma", url: "https://www.figma.com/", hosts: ["figma.com"], si: "figma" },
    wikipedia: { name: "Wikipedia", url: "https://fa.wikipedia.org/", hosts: ["wikipedia.org"], si: "wikipedia" },
    coursera: { name: "Coursera", url: "https://www.coursera.org/", hosts: ["coursera.org"], si: "coursera" },
    udemy: { name: "Udemy", url: "https://www.udemy.com/", hosts: ["udemy.com"], si: "udemy" },
    duolingo: { name: "Duolingo", url: "https://www.duolingo.com/", hosts: ["duolingo.com"], si: "duolingo" },
    researchgate: { name: "ResearchGate", url: "https://www.researchgate.net/", hosts: ["researchgate.net"], si: "researchgate" },
    arxiv: { name: "arXiv", url: "https://arxiv.org/", hosts: ["arxiv.org"], si: "arxiv" },
    semanticscholar: { name: "Semantic Scholar", url: "https://www.semanticscholar.org/", hosts: ["semanticscholar.org"], si: "semanticscholar" },
    ieee: { name: "IEEE Xplore", url: "https://ieeexplore.ieee.org/", hosts: ["ieee.org"], si: "ieee" },
    scopus: { name: "Scopus", url: "https://www.scopus.com/", hosts: ["scopus.com"], si: "scopus" },
    sciencedirect: { name: "ScienceDirect", url: "https://www.sciencedirect.com/", hosts: ["sciencedirect.com", "elsevier.com"], si: "elsevier" },
    acm: { name: "ACM DL", url: "https://dl.acm.org/", hosts: ["acm.org"], si: "acm" },
    orcid: { name: "ORCID", url: "https://orcid.org/", hosts: ["orcid.org"], si: "orcid" },
    mendeley: { name: "Mendeley", url: "https://www.mendeley.com/", hosts: ["mendeley.com"], si: "mendeley" },
    zotero: { name: "Zotero", url: "https://www.zotero.org/", hosts: ["zotero.org"], si: "zotero" },
    zoom: { name: "Zoom", url: "https://zoom.us/", hosts: ["zoom.us"], si: "zoom" },
    spotify: { name: "Spotify", url: "https://open.spotify.com/", hosts: ["spotify.com"], si: "spotify" },
  };

  const CATALOG = [
    { id: "fum", title: "دانشگاه فردوسی", items: ["fum", "fumvu", "fumpooya", "fummail"] },
    { id: "social", title: "پیام‌رسان‌ها و شبکه‌ها", items: ["telegram", "bale", "eitaa", "rubika", "whatsapp", "instagram", "x", "linkedin", "discord", "youtube", "aparat"] },
    { id: "ai", title: "هوش مصنوعی", items: ["chatgpt", "claude", "gemini", "perplexity", "deepseek", "copilot", "huggingface", "mistral", "metaai"] },
    { id: "google", title: "گوگل", items: ["gmail", "gdrive", "gcalendar", "gmeet", "gclassroom", "gscholar", "gtranslate", "gmaps", "gdocs", "gsheets", "gslides", "gforms", "gkeep", "gphotos"] },
    { id: "study", title: "مطالعه و پژوهش", items: ["github", "stackoverflow", "leetcode", "kaggle", "overleaf", "notion", "wikipedia", "coursera", "researchgate", "arxiv", "ieee", "sciencedirect"] },
  ];

  // Host table: "host[/path]" → id, longest (most specific) first.
  const RULES = [];
  for (const [id, b] of Object.entries(BRANDS)) {
    for (const h of b.hosts) {
      const [pattern, override] = h.split(":");
      RULES.push({ pattern, id: override || id });
    }
  }
  RULES.sort((a, b) => b.pattern.length - a.pattern.length);

  function parse(url) {
    try {
      const u = new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`);
      return { host: u.hostname.toLowerCase().replace(/^www\./, ""), path: u.pathname.toLowerCase() };
    } catch (e) {
      return null;
    }
  }

  function match(url) {
    const p = url && parse(String(url));
    if (!p) return null;
    for (const { pattern, id } of RULES) {
      const [h, ...rest] = pattern.split("/");
      const path = rest.length ? "/" + rest.join("/") : "";
      if ((p.host === h || p.host.endsWith("." + h)) && (!path || p.path.startsWith(path))) return id;
    }
    return null;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Light brand colours get a dark glyph (WCAG-ish luminance check).
  function glyphColor(hex) {
    const n = parseInt(hex, 16);
    const [r, g2, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g2 + 0.0722 * b > 0.45 ? "#1a1a1a" : "#fff";
  }

  // App icon: brand-coloured squircle with a white glyph, or the bundled logo on white.
  function icon(id) {
    const b = BRANDS[id];
    if (!b) return "";
    const label = esc(b.name);
    if (b.img) {
      const badge = b.badge ? `<span class="sd-brand__badge">${esc(b.badge)}</span>` : "";
      return `<span class="sd-brand sd-brand--img" data-brand="${id}" aria-hidden="true"><img src="${b.img}" alt="" loading="lazy" decoding="async" draggable="false">${badge}</span>`;
    }
    const si = DATA[b.si];
    if (!si) return "";
    const bg = b.bg || `#${si.hex}`;
    const fg = b.fg || glyphColor(si.hex);
    return `<span class="sd-brand" data-brand="${id}" style="--brand-bg:${bg};--brand-fg:${fg}" aria-hidden="true" title="${label}"><svg viewBox="0 0 24 24" focusable="false"><path d="${si.d}"/></svg></span>`;
  }

  // Fallback for unknown sites: first letter on a colour derived from the hostname.
  function monogram(site) {
    const p = parse(site.url || "") || { host: "" };
    const text = (site.title || p.host || "?").trim();
    const letter = [...text][0] || "?";
    let h = 0;
    for (const c of p.host || text) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<span class="sd-brand sd-brand--mono" style="--brand-bg:oklch(0.62 0.13 ${h});--brand-fg:#fff" aria-hidden="true">${esc(letter.toUpperCase())}</span>`;
  }

  function siteIcon(site) {
    const id = match(site && site.url);
    return id ? icon(id) : monogram(site || {});
  }

  g.StudashBrands = { BRANDS, CATALOG, match, icon, monogram, siteIcon, brand: (id) => BRANDS[id] || null };
})(typeof window !== "undefined" ? window : globalThis);
