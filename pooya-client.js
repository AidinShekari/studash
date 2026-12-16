// ===============================================================
// StuDash Pooya Client — pooya.um.ac.ir (Puya) login + class schedule import.
// Pooya uses the same oauth.um.ac.ir single sign-on as VU (form "LoginForm",
// fields UserID / password), so the login helpers come from vu-client.js.
// Requires vu-client.js to be loaded first.
// ===============================================================
(function (global) {
  const POOYA_ORIGIN = "https://pooya.um.ac.ir";
  const MAIN_FRAME_URL = `${POOYA_ORIGIN}/gateway/PuyaMainFrame2.php`;
  const SCHEDULE_URL = `${POOYA_ORIGIN}/educ/educfac/ShowStSchedule.php`;
  const ABSENCE_URL = `${POOYA_ORIGIN}/educ/stu_portal/AbsReport.php`;
  const GRADE_ITEMS_URL = `${POOYA_ORIGIN}/educ/stu_portal/GradeItems.php`;
  const ISSUE_ACK_URL = `${POOYA_ORIGIN}/educ/educfac/IssueAck.php`;
  const KEYS = { credentials: "pooyaCredentials", term: "pooyaTerm", parity: "weekParityRef", gradesCache: "pooyaGradesCache", issueAckCache: "pooyaIssueAckCache" };

  const {
    store,
    fetchPage,
    postForm,
    formAction,
    findOAuthLoginForm,
    buildCredentialPayload,
    followAutoPostForms,
    hasCaptcha,
    loginErrorText,
    cleanText,
    normalizeFa,
    nodeText,
    toEnglishDigits,
  } = global.VU._internal;
  const { VUError } = global.VU;

  const pad2 = (n) => String(n).padStart(2, "0");
  const SD = global.StudashDate; // shared, timezone-safe date helpers (jalali.js)

  // ---------------------------------------------------------------
  // Session / login
  // ---------------------------------------------------------------
  const isOAuthPage = (page) =>
    page.url.includes("oauth.um.ac.ir") || Boolean(page.doc.querySelector('input[name="UserID"]'));

  // Pooya's own "session ended / log in again" page (no OAuth form, just a message).
  const EXPIRED_RE = /(?:نشست|session)[^.\n]{0,30}(?:پایان|منقضی|expired|timed out)|مجدد(?:ا|اً)?\s*وارد|دوباره\s*وارد\s*شوید|please\s+log\s*in/i;
  const isExpiredPage = (page) => {
    const text = normalizeFa((page.doc.body && page.doc.body.textContent) || "").slice(0, 4000);
    return text.length < 4000 && EXPIRED_RE.test(text);
  };

  // Reads "سال تحصیلی: 1406-1405 نیمسال اول (هفته زوج)" from the Pooya header frame.
  function readTermInfo(page) {
    const text = normalizeFa(toEnglishDigits(page.doc.body ? page.doc.body.textContent : page.text));
    const parityMatch = text.match(/هفته\s*(زوج|فرد)/);
    const yearMatch = text.match(/سال\s*تحصیلی\s*:?\s*(\d{4}\s*-\s*\d{4})/);
    const semMatch = text.match(/نیمسال\s*(اول|دوم|سوم|تابستان)/);
    return {
      parity: parityMatch ? (parityMatch[1] === "زوج" ? "even" : "odd") : null,
      year: yearMatch ? yearMatch[1].replace(/\s+/g, "") : "",
      semester: semMatch ? semMatch[1] : "",
    };
  }

  // Same-origin frame/iframe URLs of a page (Pooya's main page is a frameset).
  function childFrameUrls(page) {
    const urls = [];
    for (const el of page.doc.querySelectorAll("frame[src], iframe[src]")) {
      try {
        const url = new URL(el.getAttribute("src"), page.url);
        if (url.origin === POOYA_ORIGIN && !urls.includes(url.href)) urls.push(url.href);
      } catch (e) {}
    }
    return urls.slice(0, 6);
  }

  const hasTerm = (term) => Boolean(term.year || term.parity);

  async function checkSession() {
    const page = await fetchPage(MAIN_FRAME_URL);
    if (isOAuthPage(page) || !page.url.includes("pooya.um.ac.ir")) return null;
    let term = readTermInfo(page);
    // The academic year may live in a child frame of the frameset, not the frameset itself.
    if (!hasTerm(term)) {
      for (const url of childFrameUrls(page)) {
        try {
          const child = await fetchPage(url);
          if (isOAuthPage(child)) return null;
          const t = readTermInfo(child);
          if (hasTerm(t)) { term = t; break; }
        } catch (e) {}
      }
    }
    // Logged-in header frame always shows the academic year.
    if (!hasTerm(term)) return null;
    return { term, page };
  }

  async function login(username, password) {
    if (!username || !password) throw new VUError("NO_CREDENTIALS");
    const existing = await checkSession();
    if (existing) return existing;

    // Opening Pooya redirects to oauth.um.ac.ir (or straight back if the SSO session is alive).
    let page = await fetchPage(`${POOYA_ORIGIN}/`);
    const form = findOAuthLoginForm(page.doc);
    if (form) {
      if (hasCaptcha(form)) throw new VUError("CAPTCHA");
      const payload = buildCredentialPayload(form, username, password, ["UserID", "username"], ["password"]);
      page = await followAutoPostForms(await postForm(formAction(form, page.url), payload));
      if (isOAuthPage(page)) {
        if (hasCaptcha(findOAuthLoginForm(page.doc))) throw new VUError("CAPTCHA");
        throw new VUError("BAD_CREDENTIALS", loginErrorText(page.doc) || undefined);
      }
    }

    const session = await checkSession();
    if (!session) throw new VUError("UNKNOWN", "ورود به پویا انجام نشد. یک بار پویا را در مرورگر باز کن و دوباره امتحان کن.");
    return session;
  }

  async function getCredentials() {
    const data = await store.get(KEYS.credentials);
    return data[KEYS.credentials] || null;
  }

  async function ensureSession() {
    const session = await checkSession();
    if (session) return session;
    const creds = await getCredentials();
    if (!creds || !creds.password) throw new VUError("NO_CREDENTIALS");
    return login(creds.username, creds.password);
  }

  // ---------------------------------------------------------------
  // Week parity: remember which week Pooya called odd/even.
  // ---------------------------------------------------------------
  // Iranian week starts on Saturday.
  // Iranian week starts on Saturday.
  const weekStartOf = (date) => SD.startOfWeek(date);

  function makeParityRef(parity, source = "pooya") {
    return { weekStart: SD.isoDate(weekStartOf(new Date())), parity, source, at: Date.now() };
  }

  // Parity ("odd" | "even") of the week containing `date`, from a stored reference.
  // Counts calendar days (not milliseconds), so DST changes can't flip the parity.
  function parityForDate(ref, date = new Date()) {
    if (!ref || !ref.parity) return null;
    const refStart = SD.parseIsoDate(ref.weekStart);
    if (!refStart) return null;
    const weeks = Math.round(SD.diffDays(refStart, weekStartOf(date)) / 7);
    if (weeks % 2 === 0) return ref.parity;
    return ref.parity === "even" ? "odd" : "even";
  }

  // ---------------------------------------------------------------
  // Schedule parsing (ShowStSchedule.php)
  // ---------------------------------------------------------------
  const DAY_INDEX = { شنبه: 0, یکشنبه: 1, دوشنبه: 2, سهشنبه: 3, چهارشنبه: 4, پنجشنبه: 5, جمعه: 6 };
  const dayKey = (t) => normalizeFa(t).replace(/[\s‌]+/g, "");

  function parseCell(td) {
    const clone = td.cloneNode(true);
    let weekType = "all";
    for (const font of clone.querySelectorAll("font")) {
      const t = normalizeFa(font.textContent);
      if (/زوج/.test(t)) weekType = "even";
      else if (/فرد/.test(t)) weekType = "odd";
      font.remove();
    }
    const infoSpan = clone.querySelector("span[title]");
    const locationFull = infoSpan ? cleanText(infoSpan.getAttribute("title")).replace(/\s*->\s*/g, " › ") : "";
    clone.querySelectorAll("span").forEach((s) => s.remove());
    const text = cleanText(clone.textContent);
    if (!text) return null;

    const syllabusEl = td.querySelector('[onclick*="ShowCourseSyllabus"]');
    const syllabus = (syllabusEl && syllabusEl.getAttribute("onclick").match(/ShowCourseSyllabus\(\s*["'](\d+)["']\s*,\s*["'](\d+)["']/)) || [];
    const m = text.match(/^(.+?)\s*\((\d+)\)\s*[,،]\s*([^,،]*?)\s*[,،]\s*\(([^)]*)\)\s*(\*)?/);
    if (!m) return { title: text, units: 0, instructor: "", location: "", locationFull, weekType, key: syllabus[1] || text };
    return {
      title: cleanText(m[1]),
      units: parseInt(m[2], 10) || 0,
      instructor: cleanText(m[3]),
      location: cleanText(m[4]),
      locationFull,
      weekType,
      key: syllabus[1] ? `${syllabus[1]}-${syllabus[2]}` : cleanText(m[1]),
    };
  }

  function parseSchedule(doc) {
    const table = [...doc.querySelectorAll("table")].find(
      (t) => t.querySelector("th") && /شنبه/.test(t.textContent)
    );
    if (!table) return null;

    const rows = [...table.querySelectorAll("tr")];
    const headerRow = rows.find((r) => r.querySelector("th"));
    const hours = [...headerRow.querySelectorAll("th")]
      .slice(1)
      .map((th) => parseInt(toEnglishDigits(th.textContent), 10));
    const firstHour = Number.isFinite(hours[0]) ? hours[0] : 6;
    const hourAt = (col) => (Number.isFinite(hours[col]) ? hours[col] : firstHour + col);

    const courses = new Map();
    for (const tr of rows) {
      if (tr === headerRow) continue;
      const cells = [...tr.children].filter((c) => c.tagName === "TD");
      if (cells.length < 2) continue;
      const day = DAY_INDEX[dayKey(cells[0].textContent)];
      if (day === undefined) continue;

      let col = 0;
      for (const td of cells.slice(1)) {
        const span = parseInt(td.getAttribute("colspan") || "1", 10) || 1;
        const info = parseCell(td);
        if (info) {
          const start = hourAt(col);
          const end = start + span;
          if (!courses.has(info.key)) {
            courses.set(info.key, {
              pooyaKey: info.key,
              title: info.title,
              units: info.units,
              instructor: info.instructor,
              sessions: [],
            });
          }
          courses.get(info.key).sessions.push({
            day,
            startTime: `${pad2(start)}:00`,
            endTime: `${pad2(end)}:00`,
            location: info.location || "—",
            locationFull: info.locationFull,
            weekType: info.weekType,
          });
        }
        col += span;
      }
    }

    const heading = nodeText(doc.querySelector("h3"));
    const unitsMatch = toEnglishDigits(doc.body ? doc.body.textContent : "").match(/تعداد\s*واحدهای\s*مورد\s*قبول\s*:\s*(\d+)/);
    const termInput = (name) => {
      const el = doc.querySelector(`input[name="${name}"]`);
      return el ? el.getAttribute("value") : "";
    };
    return {
      title: heading,
      eduYear: termInput("EduYear"),
      semester: termInput("semester"),
      totalUnits: unitsMatch ? parseInt(unitsMatch[1], 10) : null,
      courses: [...courses.values()],
    };
  }

  async function fetchSchedule() {
    const page = await fetchPage(SCHEDULE_URL);
    if (isOAuthPage(page)) throw new VUError("NO_CREDENTIALS");
    const schedule = parseSchedule(page.doc);
    if (!schedule) throw new VUError("UNKNOWN", "برنامه کلاسی در پویا پیدا نشد.");
    return schedule;
  }

  // ---------------------------------------------------------------
  // Merge into StuDash's scheduleClasses
  // ---------------------------------------------------------------
  const COLORS = ["#f2a65a", "#6fc8f2", "#6fcf97", "#bb6bd9", "#e8735a", "#ffd166"];
  const titleKey = (t = "") =>
    normalizeFa(toEnglishDigits(t)).replace(/\([^)]*\)/g, "").replace(/[\s‌\-_.]+/g, "").toLowerCase();

  function mergeIntoClasses(existing, schedule) {
    const classes = Array.isArray(existing) ? existing.map((c) => ({ ...c })) : [];
    let added = 0;
    let updated = 0;
    schedule.courses.forEach((course, i) => {
      const weekTypes = [...new Set(course.sessions.map((s) => s.weekType))];
      const courseWeekType = weekTypes.length === 1 ? weekTypes[0] : "all";
      const fields = {
        title: course.title,
        instructor: course.instructor,
        units: Math.min(3, Math.max(1, course.units || 3)),
        weekType: courseWeekType,
        sessions: course.sessions,
        pooyaKey: course.pooyaKey,
        importedFrom: "pooya",
      };
      const match = classes.find(
        (c) => (c.pooyaKey && c.pooyaKey === course.pooyaKey) || titleKey(c.title) === titleKey(course.title)
      );
      if (match) {
        Object.assign(match, fields);
        updated++;
      } else {
        classes.push({
          id: crypto.randomUUID(),
          color: COLORS[(classes.length + i) % COLORS.length],
          tasks: [],
          exams: [],
          notes: "",
          links: [],
          absences: 0,
          ...fields,
        });
        added++;
      }
    });
    return { classes, added, updated };
  }

  // Full import: ensure session → read week parity → fetch schedule → merge into storage.
  // ---------------------------------------------------------------
  // IssueAck / Virtual Classroom Parsing (educ/educfac/IssueAck.php)
  // ---------------------------------------------------------------
  const resolvePooyaUrl = (href, base = ISSUE_ACK_URL) => {
    if (!href) return "";
    const trimmed = String(href).trim();
    if (!trimmed || trimmed === "#" || /^javascript\s*:/i.test(trimmed) || /^mailto\s*:/i.test(trimmed)) {
      return "";
    }
    try {
      const url = new URL(trimmed, base);
      return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
    } catch (e) {
      return "";
    }
  };

  const VIRTUAL_HOST_RE = /webinar|didar|adobe|connect\.|bigbluebutton|\bbbb\b|skyroom|vc\.|jitsi|meet\.|zoom\.|lms\.|onlineclass|virtualclass/i;
  const VIRTUAL_TEXT_RE = /وبینار|دیدار|کلاس\s*(آنلاین|مجازی)|ورود\s*به\s*کلاس|adobe|webinar|didar|bbb|skyroom/i;
  const DETAIL_SKIP_RE = /ShowCourseSyllabus|GradeItems|logout|SignOut|PuyaMainFrame|Help|print/i;

  function detectOnlineService(url = "", label = "") {
    const combined = `${url} ${label}`.toLowerCase();
    if (/didar|bbb|bigbluebutton|دیدار/.test(combined)) return "دیدار";
    if (/webinar|adobe|connect|وبینار/.test(combined)) return "وبینار";
    if (/skyroom|اسکای/.test(combined)) return "اسکای‌روم";
    return "کلاس آنلاین";
  }

  function isDirectVirtualUrl(url = "", label = "") {
    if (!url) return false;
    if (VIRTUAL_HOST_RE.test(url)) return true;
    // External non-pooya HTTPS link with online class text
    if (!url.includes("pooya.um.ac.ir") && /^https?:\/\//i.test(url) && !DETAIL_SKIP_RE.test(url)) {
      return true;
    }
    if (VIRTUAL_TEXT_RE.test(label) && !url.includes("IssueAck.php") && /^https?:\/\//i.test(url)) {
      return true;
    }
    return false;
  }

  function isSelectedRegistrationStatus(statusText) {
    const norm = normalizeFa(toEnglishDigits(statusText || ""))
      .replace(/[()[\]«»:\-_.،؛]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!norm) return false;
    if (/حذف|لغو|انصراف|رد\s*شده|معلق/.test(norm)) return false;
    return norm === "انتخاب" || /^انتخاب(\s|$)/.test(norm);
  }

  // Extract script-defined helper functions like: function ShowPresentation(a,b){ window.open('Page.php?x='+a...) }
  function collectPageScriptsText(doc) {
    if (!doc) return "";
    return [...doc.querySelectorAll("script")]
      .map((s) => s.textContent || "")
      .join("\n");
  }

  function resolveOnclickUrl(onclickAttr, baseUrl, scriptsText = "") {
    if (!onclickAttr) return "";
    const raw = String(onclickAttr).trim();

    // 1. Direct URL inside window.open('...') or location.href='...' or quotes
    const directPatterns = [
      /window\.open\s*\(\s*['"]([^'"]+)['"]/i,
      /(?:window\.)?location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/i,
      /(https?:\/\/[^'"\s)]+)/i,
      /['"]([^'"]*\.php(?:\?[^'"]*)?)['"]/i,
    ];
    for (const re of directPatterns) {
      const m = raw.match(re);
      if (m && m[1] && !DETAIL_SKIP_RE.test(m[1])) {
        const u = resolvePooyaUrl(m[1], baseUrl);
        if (u) return u;
      }
    }

    // 2. Function call in onclick (e.g., openClass('123','01')) -> check inline script template
    const fnMatch = raw.match(/^([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/);
    if (fnMatch && scriptsText) {
      const fnName = fnMatch[1];
      if (DETAIL_SKIP_RE.test(fnName)) return "";
      const args = fnMatch[2]
        .split(",")
        .map((a) => a.trim().replace(/^['"]|['"]$/g, ""));

      const fnBodyRe = new RegExp(`function\\s+${fnName}\\s*\\(([^)]*)\\)\\s*\\{([\\s\\S]{0,1200}?)\\}`, "i");
      const def = scriptsText.match(fnBodyRe);
      if (def) {
        const params = def[1].split(",").map((p) => p.trim()).filter(Boolean);
        let body = def[2];
        // Substitute simple parameter concatenation like 'Page.php?id=' + param1
        const openMatch = body.match(/(?:window\.open|location\.href\s*=)\s*\(?([^;\n)]+)/i);
        if (openMatch) {
          let expr = openMatch[1];
          params.forEach((p, idx) => {
            if (idx < args.length) {
              expr = expr.replace(new RegExp(`\\b${p}\\b`, "g"), JSON.stringify(args[idx]));
            }
          });
          // Evaluate simple string concatenations safely (only string literals + '+')
          const parts = [];
          const litRe = /'([^']*)'|"([^"]*)"/g;
          let lm;
          let cleaned = expr.replace(/\s*\+\s*/g, "");
          if (/^(?:['"][^'"]*['"])+$/.test(cleaned)) {
            while ((lm = litRe.exec(cleaned)) !== null) {
              parts.push(lm[1] !== undefined ? lm[1] : lm[2]);
            }
            const joined = parts.join("");
            if (joined && !DETAIL_SKIP_RE.test(joined)) {
              const u = resolvePooyaUrl(joined, baseUrl);
              if (u) return u;
            }
          }
        }
      }
    }
    return "";
  }

  function extractRowCandidates(tr, baseUrl, scriptsText, preferredCells = []) {
    const seen = new Set();
    const directCandidates = [];
    const detailCandidates = [];
    const formCandidates = [];

    const cellsToScan = preferredCells.length > 0 ? [...preferredCells, tr] : [tr];

    for (const root of cellsToScan) {
      if (!root) continue;

      // <a> tags
      for (const a of root.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href");
        const url = resolvePooyaUrl(href, baseUrl);
        const text = cleanText(a.textContent || a.getAttribute("title") || "");
        if (url && !DETAIL_SKIP_RE.test(url) && !seen.has(url)) {
          seen.add(url);
          if (isDirectVirtualUrl(url, text)) {
            directCandidates.push({ url, text, isPreferredCell: root !== tr });
          } else if (url.includes("pooya.um.ac.ir") && !url.endsWith("/IssueAck.php")) {
            detailCandidates.push({ url, text, isPreferredCell: root !== tr });
          }
        }
      }

      // [onclick] elements
      for (const el of root.querySelectorAll("[onclick]")) {
        const onclick = el.getAttribute("onclick") || "";
        const text = cleanText(el.textContent || el.getAttribute("value") || el.getAttribute("title") || "");
        const url = resolveOnclickUrl(onclick, baseUrl, scriptsText);
        if (url && !DETAIL_SKIP_RE.test(url) && !seen.has(url)) {
          seen.add(url);
          if (isDirectVirtualUrl(url, text)) {
            directCandidates.push({ url, text, isPreferredCell: root !== tr });
          } else if (url.includes("pooya.um.ac.ir") && !url.endsWith("/IssueAck.php")) {
            detailCandidates.push({ url, text, isPreferredCell: root !== tr });
          }
        }
      }

      // <form> elements inside cells (e.g. POST button for مشاهده نحوه ارائه)
      for (const form of root.querySelectorAll("form")) {
        const actionUrl = resolvePooyaUrl(form.getAttribute("action") || baseUrl, baseUrl) || baseUrl;
        if (DETAIL_SKIP_RE.test(actionUrl)) continue;
        const payload = {};
        for (const inp of form.querySelectorAll("input[name], select[name]")) {
          const name = inp.getAttribute("name");
          if (name) payload[name] = inp.getAttribute("value") || inp.value || "";
        }
        const submitEl = form.querySelector('input[type="submit"], button[type="submit"], button');
        const label = cleanText(submitEl ? (submitEl.value || submitEl.textContent) : "");
        const method = (form.getAttribute("method") || "GET").toUpperCase();
        const formSig = `${method}:${actionUrl}:${JSON.stringify(payload)}`;
        if (!seen.has(formSig)) {
          seen.add(formSig);
          formCandidates.push({ url: actionUrl, method, payload, text: label, isPreferredCell: root !== tr });
        }
      }
    }

    return { directCandidates, detailCandidates, formCandidates };
  }

  function hasGreenOrDefaultCue(el) {
    let cur = el;
    for (let depth = 0; cur && depth < 4; depth++) {
      const style = (cur.getAttribute && cur.getAttribute("style")) || "";
      const cls = (cur.getAttribute && cur.getAttribute("class")) || "";
      const bgcolor = (cur.getAttribute && cur.getAttribute("bgcolor")) || "";
      const color = (cur.getAttribute && cur.getAttribute("color")) || "";
      const combined = `${style} ${cls} ${bgcolor} ${color}`.toLowerCase();
      if (/green|#008000|#0a0|#198754|#28a745|#2e7d32|0\s*,\s*128|success|default|active/.test(combined)) {
        return true;
      }
      const txt = normalizeFa(cur.textContent || "");
      if (depth > 0 && /پیش\s*فرض|اصلی|فعال/.test(txt) && txt.length < 80) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  // Inspects a "مشاهده نحوه ارائه درس" detail sub-page and selects the best/default webinar link.
  function extractBestWebinarFromDetailDoc(doc, pageUrl) {
    if (!doc) return null;
    const scriptsText = collectPageScriptsText(doc);
    const candidates = [];

    const addCandidate = (url, label, el) => {
      if (!url || DETAIL_SKIP_RE.test(url)) return;
      if (url === pageUrl || url.endsWith("/IssueAck.php")) return;
      let score = 0;
      if (VIRTUAL_HOST_RE.test(url)) score += 100;
      else if (!url.includes("pooya.um.ac.ir") && /^https?:\/\//i.test(url)) score += 70;
      else if (url.includes("pooya.um.ac.ir") && /join|webinar|didar|class|vc|online/i.test(url)) score += 50;

      if (VIRTUAL_TEXT_RE.test(label)) score += 30;
      if (/ورود/.test(label)) score += 20;
      if (el && hasGreenOrDefaultCue(el)) score += 60;

      // Ignore obvious portal navigation/footer links
      if (/um\.ac\.ir\/?$|pooya\.um\.ac\.ir\/?$|PuyaMainFrame/i.test(url)) score -= 120;

      if (score > 0) {
        candidates.push({ url, label, score });
      }
    };

    for (const a of doc.querySelectorAll("a[href]")) {
      const url = resolvePooyaUrl(a.getAttribute("href"), pageUrl);
      const label = cleanText(a.textContent || a.getAttribute("title") || "");
      addCandidate(url, label, a);
    }

    for (const el of doc.querySelectorAll("[onclick]")) {
      const url = resolveOnclickUrl(el.getAttribute("onclick"), pageUrl, scriptsText);
      const label = cleanText(el.textContent || el.getAttribute("value") || el.getAttribute("title") || "");
      addCandidate(url, label, el);
    }

    for (const iframe of doc.querySelectorAll("iframe[src]")) {
      const url = resolvePooyaUrl(iframe.getAttribute("src"), pageUrl);
      if (VIRTUAL_HOST_RE.test(url)) {
        addCandidate(url, "کلاس آنلاین", iframe);
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length > 0) {
      const best = candidates[0];
      return {
        url: best.url,
        service: detectOnlineService(best.url, best.label),
        label: best.label || detectOnlineService(best.url, best.label),
      };
    }
    return null;
  }

  function findIssueAckTable(doc) {
    if (!doc) return null;
    const allTables = [...doc.querySelectorAll("table")];
    const matching = allTables.filter((t) => {
      const txt = normalizeFa(t.textContent || "");
      const hasCourseHeader = /نام\s*درس|عنوان\s*درس/.test(txt) || (/درس/.test(txt) && /واحد/.test(txt));
      const hasStatusOrDelivery = /وضعیت/.test(txt) || /انتخاب/.test(txt) || /نحوه\s*ارائه|کلاس\s*مجازی|وبینار/.test(txt);
      return hasCourseHeader && hasStatusOrDelivery;
    });
    if (matching.length === 0) return null;
    // Prefer the innermost table (one that does NOT wrap another matching table)
    const innermost = matching.find((t) => !matching.some((other) => other !== t && t.contains(other)));
    return innermost || matching[matching.length - 1];
  }

  function parseIssueAck(doc, pageUrl = ISSUE_ACK_URL) {
    const table = findIssueAckTable(doc);
    if (!table) return [];

    const scriptsText = collectPageScriptsText(doc);
    const rows = [...table.querySelectorAll("tr")];
    if (rows.length < 2) return [];

    const headerRow = rows.find((r) => {
      const txt = normalizeFa(r.textContent || "");
      return (r.querySelector("th") || r.children.length >= 4) && (/درس/.test(txt) || /وضعیت/.test(txt));
    });
    if (!headerRow) return [];

    const headerCells = [...headerRow.children].map((c) => normalizeFa(cleanText(c.textContent)));
    const colIndex = {
      code: headerCells.findIndex((t) => /کد\s*درس|شماره\s*درس|مشخصه/.test(t)),
      group: headerCells.findIndex((t) => /گروه/.test(t)),
      title: headerCells.findIndex((t) => (/نام\s*درس|عنوان\s*درس/.test(t) || (t.includes("درس") && !/کد|شماره|نحوه|نوع/.test(t)))),
      instructor: headerCells.findIndex((t) => t.includes("استاد")),
      status: headerCells.findIndex((t) => t.includes("وضعیت")),
      delivery: headerCells.findIndex((t) => /نحوه\s*ارائه|مجازی|وبینار|لینک|کلاس\s*آنلاین|مشاهده/.test(t)),
    };

    const items = [];
    for (const tr of rows) {
      if (tr === headerRow) continue;
      // Ignore nested-table rows belonging to child tables
      if (tr.closest("table") !== table) continue;

      const cells = [...tr.children].filter((c) => c.tagName === "TD" || c.tagName === "TH");
      if (cells.length < 3) continue;

      const getCol = (idx) => (idx >= 0 && idx < cells.length ? cleanText(cells[idx].textContent) : "");

      let statusText = getCol(colIndex.status);
      if (!statusText && colIndex.status === -1) {
        // Fallback: inspect cells for a registration status cell
        const statusCell = cells.find((c) => {
          const nt = normalizeFa(cleanText(c.textContent));
          return nt === "انتخاب" || /^(حذف|انتخاب|انصراف)(\s|$)/.test(nt);
        });
        if (statusCell) statusText = cleanText(statusCell.textContent);
      }

      // User requirement: strictly only courses whose registration status is (انتخاب)
      if (colIndex.status !== -1 || statusText) {
        if (!isSelectedRegistrationStatus(statusText)) continue;
      }

      const rawTitle = getCol(colIndex.title);
      if (!rawTitle) continue;

      let code = toEnglishDigits(getCol(colIndex.code)).trim();
      let group = toEnglishDigits(getCol(colIndex.group)).trim();

      const syllabusEl = tr.querySelector('[onclick*="ShowCourseSyllabus"]');
      const syllabusMatch = syllabusEl && syllabusEl.getAttribute("onclick").match(/ShowCourseSyllabus\(\s*["'](\d+)["']\s*,\s*["'](\d+)["']/);
      if (syllabusMatch) {
        if (!code) code = syllabusMatch[1];
        if (!group) group = syllabusMatch[2];
      }

      const pooyaKey = code && group ? `${code}-${group}` : code || "";
      const preferredCells = colIndex.delivery >= 0 && cells[colIndex.delivery] ? [cells[colIndex.delivery]] : [];
      const candidates = extractRowCandidates(tr, pageUrl, scriptsText, preferredCells);

      items.push({
        title: rawTitle,
        instructor: getCol(colIndex.instructor),
        code,
        group,
        pooyaKey,
        status: normalizeFa(statusText) || "انتخاب",
        candidates,
      });
    }

    return items;
  }

  const DETAIL_LABEL_RE = /نحوه\s*ارائه|مشاهده|وبینار|دیدار|کلاس\s*(?:آنلاین|مجازی)|لینک/;
  const isDeliveryDetail = (c) => c && c.isPreferredCell && DETAIL_LABEL_RE.test(normalizeFa(c.text || ""));

  async function resolveVirtualClassItems(items) {
    const resolved = [];
    for (const item of items) {
      const { directCandidates = [], detailCandidates = [], formCandidates = [] } = item.candidates || {};
      let onlineClassUrl = "";
      let onlineClassService = "";
      let onlineClassLabel = "";

      if (directCandidates.length > 0) {
        // Prefer candidate from delivery column, or webinar/didar specifically
        directCandidates.sort((a, b) => {
          const scoreA = (a.isPreferredCell ? 20 : 0) + (VIRTUAL_HOST_RE.test(a.url) ? 50 : 0);
          const scoreB = (b.isPreferredCell ? 20 : 0) + (VIRTUAL_HOST_RE.test(b.url) ? 50 : 0);
          return scoreB - scoreA;
        });
        onlineClassUrl = directCandidates[0].url;
        onlineClassLabel = directCandidates[0].text || "";
        onlineClassService = detectOnlineService(onlineClassUrl, onlineClassLabel);
      } else if (detailCandidates.some(isDeliveryDetail)) {
        // Follow only the delivery column's «نحوه ارائه / مشاهده» link (GET). Forms on
        // the registration page are never submitted: they may change the registration.
        const detail = detailCandidates.find(isDeliveryDetail);
        try {
          const detailPage = await fetchPage(detail.url);

          if (detailPage && !isOAuthPage(detailPage) && new URL(detailPage.url).origin === POOYA_ORIGIN) {
            const best = extractBestWebinarFromDetailDoc(detailPage.doc, detailPage.url);
            if (best && best.url) {
              onlineClassUrl = best.url;
              onlineClassService = best.service;
              onlineClassLabel = best.label;
            } else if (detail && detail.url) {
              // Fallback to opening the course's "نحوه ارائه درس" page directly
              onlineClassUrl = detail.url;
              onlineClassService = "مشاهده لینک در پرتال";
              onlineClassLabel = detail.text || "ورود از پرتال";
            }
          }
        } catch (err) {
          if (detail && detail.url) {
            onlineClassUrl = detail.url;
            onlineClassService = "پرتال پویا";
          }
        }
      }

      resolved.push({
        title: item.title,
        instructor: item.instructor,
        code: item.code,
        group: item.group,
        pooyaKey: item.pooyaKey,
        status: item.status,
        onlineClassUrl,
        onlineClassService: onlineClassService || (onlineClassUrl ? "کلاس آنلاین" : ""),
        onlineClassLabel,
      });
    }
    return resolved;
  }

  async function fetchVirtualClasses() {
    const page = await fetchPooyaPage(ISSUE_ACK_URL);
    if (page.status !== 200) throw new VUError("NETWORK");
    const parsed = parseIssueAck(page.doc, page.url);
    return resolveVirtualClassItems(parsed);
  }

  const normalizeKeyPart = (v = "") => {
    const eng = toEnglishDigits(String(v || "")).trim();
    return /^\d+$/.test(eng) ? String(parseInt(eng, 10)) : eng;
  };

  function matchCourseToIssueAck(courses, ack) {
    if (!Array.isArray(courses) || !ack) return null;

    // 1. Match by Pooya code-group key
    if (ack.code) {
      const ackCode = normalizeKeyPart(ack.code);
      const ackGroup = normalizeKeyPart(ack.group);
      const byExactKey = courses.find((c) => {
        if (!c.pooyaKey) return false;
        const [cCode, cGroup] = String(c.pooyaKey).split("-");
        if (ackGroup && cGroup) {
          return normalizeKeyPart(cCode) === ackCode && normalizeKeyPart(cGroup) === ackGroup;
        }
        return normalizeKeyPart(cCode) === ackCode;
      });
      if (byExactKey) return byExactKey;
    }

    // 2. Match by normalized title
    const ackTitleKey = titleKey(ack.title);
    if (!ackTitleKey) return null;

    const exactTitleMatches = courses.filter((c) => titleKey(c.title) === ackTitleKey);
    if (exactTitleMatches.length === 1) return exactTitleMatches[0];
    if (exactTitleMatches.length > 1 && ack.instructor) {
      const ackInst = titleKey(ack.instructor);
      const byInst = exactTitleMatches.find((c) => titleKey(c.instructor) === ackInst || titleKey(c.instructor).includes(ackInst));
      if (byInst) return byInst;
      return exactTitleMatches[0];
    }

    // 3. Substring normalized title match (for slightly differing suffixes)
    if (ackTitleKey.length >= 4) {
      return (
        courses.find((c) => {
          const ck = titleKey(c.title);
          return ck.length >= 4 && (ck.includes(ackTitleKey) || ackTitleKey.includes(ck));
        }) || null
      );
    }
    return null;
  }

  function mergeVirtualLinksIntoClasses(existingClasses, issueAckItems) {
    const classes = Array.isArray(existingClasses) ? existingClasses.map((c) => ({ ...c })) : [];
    let linkedCount = 0;
    let selectedCount = 0;

    for (const ack of issueAckItems || []) {
      if (!isSelectedRegistrationStatus(ack.status)) continue;
      selectedCount++;
      const target = matchCourseToIssueAck(classes, ack);
      if (!target) continue;

      target.issueAckStatus = "انتخاب";
      target.issueAckSyncedAt = Date.now();
      if (ack.pooyaKey && !target.pooyaKey) target.pooyaKey = ack.pooyaKey;
      const userLink = target.onlineClassUrl && target.onlineClassUrlSource !== "pooya";
      if (ack.onlineClassUrl && !userLink) {
        target.onlineClassUrl = ack.onlineClassUrl;
        target.onlineClassUrlSource = "pooya";
        target.onlineClassService = ack.onlineClassService || detectOnlineService(ack.onlineClassUrl, ack.onlineClassLabel);
        if (ack.onlineClassLabel) target.onlineClassLabel = ack.onlineClassLabel;
        linkedCount++;
      }
    }

    return { classes, linkedCount, selectedCount };
  }

  async function syncVirtualClasses() {
    await ensureSession();
    const issueAckItems = await fetchVirtualClasses();
    const data = await store.get(["scheduleClasses"]);
    const existing = data.scheduleClasses || [];
    const { classes, linkedCount, selectedCount } = mergeVirtualLinksIntoClasses(existing, issueAckItems);
    await store.set({
      scheduleClasses: classes,
      [KEYS.issueAckCache]: {
        items: issueAckItems,
        syncedAt: Date.now(),
        selectedCount,
        linkedCount,
      },
    });
    return { totalParsed: issueAckItems.length, selectedCount, linkedCount };
  }

  async function importSchedule(options = {}) {
    const session = await ensureSession();
    const schedule = await fetchSchedule();
    const data = await store.get(["scheduleClasses"]);
    const existingClasses = options.replaceExisting ? [] : (data.scheduleClasses || []);
    let { classes, added, updated } = mergeIntoClasses(existingClasses, schedule);

    // Online-class links from the registration confirmation (IssueAck); optional.
    let virtualLinksCount = 0;
    try {
      const merged = mergeVirtualLinksIntoClasses(classes, await fetchVirtualClasses());
      classes = merged.classes;
      virtualLinksCount = merged.linkedCount;
    } catch (e) {
      console.warn("[Pooya] IssueAck links skipped during import:", e);
    }

    const toSave = {
      scheduleClasses: classes,
      [KEYS.term]: {
        title: schedule.title,
        year: session.term.year,
        semester: session.term.semester,
        eduYear: schedule.eduYear,
        semesterNo: schedule.semester,
        totalUnits: schedule.totalUnits,
        importedAt: Date.now(),
      },
    };
    if (session.term.parity) toSave[KEYS.parity] = makeParityRef(session.term.parity);
    await store.set(toSave);
    return { added, updated, courses: schedule.courses.length, virtualLinksCount, parity: session.term.parity, term: toSave[KEYS.term] };
  }

  async function connect(username, password) {
    const session = await login(cleanText(username), password);
    await store.set({ [KEYS.credentials]: { username: cleanText(username), password, connectedAt: Date.now() } });
    return session;
  }

  async function connectExistingSession() {
    const session = await checkSession();
    if (!session) throw new VUError("NO_CREDENTIALS");
    await store.set({ [KEYS.credentials]: { username: "", password: "", sessionOnly: true, connectedAt: Date.now() } });
    return session;
  }

  async function disconnect() {
    await store.remove([KEYS.credentials, KEYS.term, KEYS.gradesCache, KEYS.issueAckCache, "pooyaAbsenceReport", "pooyaAnnouncementsSeen", "pooyaAnnouncementsSeenV2", "pooyaAnnouncementsUrl"]);
  }

  // ---------------------------------------------------------------
  // Gradebook / Course Work parsing (GradeItems.php)
  // ---------------------------------------------------------------
  async function fetchGradeItems() {
    let page = await fetchPage(GRADE_ITEMS_URL);
    if (isOAuthPage(page) || isExpiredPage(page) || page.status === 401 || page.status === 403) {
      await ensureSession();
      page = await fetchPage(GRADE_ITEMS_URL);
    }
    if (isOAuthPage(page) || isExpiredPage(page) || new URL(page.url).origin !== POOYA_ORIGIN || page.status !== 200) {
      throw new VUError("NO_CREDENTIALS");
    }
    return global.StudashPooyaGradebook.parse(page.doc);
  }

  // AbsReport.php puts each absence count in a tooltip: <span class="tooltip">1<div class="tooltiptext"><table>…dates…</table></div></span>.
  // Read the cell's own text only, and keep the tooltip rows as the absence dates.
  const TOOLTIP_SEL = "table, .tooltiptext";
  function ownCellText(cell) {
    if (!cell) return "";
    if (typeof cell.querySelector !== "function" || !cell.querySelector(TOOLTIP_SEL)) return cell.textContent || "";
    const copy = cell.cloneNode(true);
    copy.querySelectorAll(TOOLTIP_SEL).forEach((node) => node.remove());
    return copy.textContent || "";
  }
  function tooltipDates(cell) {
    if (!cell || typeof cell.querySelectorAll !== "function") return [];
    const dates = [];
    for (const row of cell.querySelectorAll(".tooltiptext tr, table tr")) {
      const first = row.cells && row.cells[0]; // cells aren't space-separated in textContent
      const m = toEnglishDigits((first && first.textContent) || "").match(/\b(1[34]\d\d)\/(\d{1,2})\/(\d{1,2})\b/);
      if (m) dates.push(`${m[1]}/${pad2(m[2])}/${pad2(m[3])}`);
    }
    return [...new Set(dates)];
  }

  function parseAbsenceReport(doc) {
    const totals = new Map();
    for (const table of doc.querySelectorAll("table")) {
      const rows = Array.from(table.rows);
      const header = rows.findIndex(row => {
        const columns = Array.from(row.cells, cell => normalizeFa(cleanText(ownCellText(cell))));
        return columns.some(text => /(?:نام|عنوان)\s*درس|^درس$/.test(text))
          && columns.some(text => /غیبت|وضعیت حضور/.test(text));
      });
      if (header < 0) continue;
      const columns = Array.from(rows[header].cells, cell => normalizeFa(cleanText(ownCellText(cell))));
      const titleCol = columns.findIndex(text => /(?:نام|عنوان)\s*درس|^درس$/.test(text));
      const codeCol = columns.findIndex(text => /(?:کد|شماره)\s*درس/.test(text));
      const groupCol = columns.findIndex(text => /^(?:کد |شماره )?گروه$/.test(text));
      const countCol = columns.findIndex(text => /(?:تعداد|مجموع|جمع)\s*(?:جلسات? |جلسه‌های )?غیبت|^غیبت(?: کل)?$/.test(text));
      const statusCol = columns.findIndex(text => /وضعیت حضور|^وضعیت$/.test(text));
      for (const row of rows.slice(header + 1)) {
        const cell = index => normalizeFa(cleanText(ownCellText(row.cells[index])));
        const title = cell(titleCol);
        if (!title || row.cells.length < columns.length || /^(?:جمع|مجموع|عنوان درس|نام درس)$/.test(title)) continue;
        const code = toEnglishDigits(cell(codeCol));
        const group = toEnglishDigits(cell(groupCol));
        const key = code && group ? `${code}-${group}` : "";
        const rawCount = toEnglishDigits(cell(countCol));
        const status = cell(statusCol);
        const isCount = /^\d+(?:[.٫]\d+)?$/.test(rawCount);
        const absent = /^(?:غایب|غیبت)(?:\s+(?:غیرموجه|موجه))?$/.test(status);
        const present = /^حاضر$/.test(status);
        if (!isCount && !absent && !present) continue;
        const id = key || titleKey(title);
        const previous = totals.get(id);
        const count = isCount ? Number(rawCount.replace("٫", ".")) : Number(absent);
        if (!previous || isCount || !previous.summary) {
          const dates = isCount ? tooltipDates(row.cells[countCol]) : [];
          totals.set(id, { key, title, count: isCount ? count : (previous?.count || 0) + count, summary: isCount, dates });
        }
      }
    }
    return [...totals.values()].map(({ key, title, count, dates }) => ({ key, title, count, ...(dates && dates.length ? { dates } : {}) }));
  }

  async function fetchAbsenceReport() {
    await ensureSession();
    const page = await fetchPage(ABSENCE_URL);
    if (page.status !== 200 || isOAuthPage(page) || new URL(page.url).origin !== POOYA_ORIGIN) return [];
    return parseAbsenceReport(page.doc);
  }

  // ---------------------------------------------------------------
  // Announcements and personal notifications (checked on pooya.um.ac.ir, Dec 2026)
  //  - /gateway/SPuyaLeft.php (the main page's left frame) holds two script arrays of HTML strings:
  //    pausecontent2 = news («اخبار»), pausecontent3 = personal notices («اطلاعیه مهم»).
  //    Each item: <div><a href="../framework/GetMessageFile.php?MsgID=N">title<span>تاریخ ایجاد: 1405/09/10</span></a>…</div>
  //  - /gateway/notification/notification.php?action=getall returns the bell's JSON list.
  //    Never call action=seeall: it marks everything as seen on Pooya.
  // Both are parsed without the DOM so they can be unit-tested in Node.
  // ---------------------------------------------------------------
  const LEFT_FRAME_URL = `${POOYA_ORIGIN}/gateway/SPuyaLeft.php`;
  const NOTIFICATION_FEED_URL = `${POOYA_ORIGIN}/gateway/notification/notification.php?action=getall`;
  const ANNOUNCEMENT_ARRAYS = { pausecontent3: "notice", pausecontent2: "news" };
  const ID_PREFIX = { news: "w", notice: "p" }; // m = Pooya MsgID, f = bell feed

  const hashText = (text) => {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };

  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", zwnj: "‌" };
  function htmlToText(html) {
    return cleanText(String(html || "")
      .replace(/<(?:script|style)[\s\S]*?<\/(?:script|style)>/gi, " ")
      .replace(/<br\s*\/?>|<\/(?:div|p|li|span)>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
        if (e[0] === "#") {
          const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : m;
        }
        return ENTITIES[e.toLowerCase()] ?? m;
      }));
  }

  function readScriptArray(text, name) {
    const m = new RegExp(`${name}\\s*=\\s*(\\[[\\s\\S]*?\\])\\s*;`).exec(text || "");
    if (!m) return [];
    try {
      const list = JSON.parse(m[1].replace(/\\'/g, "'"));
      return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
    } catch (e) {
      return [];
    }
  }

  function announcementFromHtml(html, kind, pageUrl) {
    const text = normalizeFa(htmlToText(html));
    const dateMatch = toEnglishDigits(text).match(/تاریخ\s*(?:ایجاد|ثبت|انتشار)\s*:?\s*(\d{4}\/\d{1,2}\/\d{1,2})/);
    const title = cleanText(text.replace(/تاریخ\s*(?:ایجاد|ثبت|انتشار)\s*:?\s*[\d۰-۹/]+/, ""));
    if (!title || title.length < 3) return null;
    const href = (/href\s*=\s*["']([^"']+)["']/i.exec(html) || [])[1];
    let url = POOYA_ORIGIN + "/";
    if (href && !/^\s*javascript:/i.test(href)) {
      try {
        const u = new URL(href.replace(/&amp;/g, "&"), pageUrl);
        if (u.protocol === "https:" || u.protocol === "http:") url = u.href;
      } catch (e) {}
    }
    const msgId = (/[?&]MsgID=(\d+)/i.exec(href || "") || [])[1];
    const date = dateMatch ? dateMatch[1] : "";
    return {
      id: msgId ? `m${msgId}` : `${ID_PREFIX[kind] || "x"}${hashText(`${title}|${date}`)}`,
      kind,
      title: title.slice(0, 160),
      body: title.length > 160 ? title.slice(0, 300) : "",
      date,
      url,
    };
  }

  function parseAnnouncements(text, pageUrl = LEFT_FRAME_URL) {
    const items = [];
    const seen = new Set();
    for (const [name, kind] of Object.entries(ANNOUNCEMENT_ARRAYS)) {
      for (const html of readScriptArray(text, name)) {
        const item = announcementFromHtml(html, kind, pageUrl);
        if (item && !seen.has(item.id)) { seen.add(item.id); items.push(item); }
      }
    }
    return items.slice(0, 60);
  }

  // notification.php?action=getall → [{ id, text, date, link, onClickLink, isSeen, message, … }]
  function parseNotificationFeed(text) {
    let list;
    try { list = JSON.parse(String(text || "").trim() || "[]"); } catch (e) { return null; }
    if (!Array.isArray(list)) return null;
    const items = [];
    for (const n of list) {
      if (!n || typeof n !== "object") continue;
      const title = normalizeFa(htmlToText(n.text || n.message || ""));
      if (!title) continue;
      const rawLink = [n.link, n.onClickLink].find((l) => typeof l === "string" && l && !/^\s*javascript:/i.test(l));
      let url = POOYA_ORIGIN + "/";
      try { if (rawLink) { const u = new URL(rawLink, NOTIFICATION_FEED_URL); if (/^https?:$/.test(u.protocol)) url = u.href; } } catch (e) {}
      items.push({
        id: `f${n.id != null ? n.id : hashText(`${title}|${n.date || ""}`)}`,
        kind: "notification",
        title: title.slice(0, 160),
        body: title.length > 160 ? title.slice(0, 300) : "",
        date: toEnglishDigits(cleanText(String(n.date || ""))),
        url,
        seen: Boolean(Number(n.isSeen)),
      });
    }
    return items;
  }

  async function fetchPooyaPage(url) {
    let page = await fetchPage(url);
    if (isOAuthPage(page) || isExpiredPage(page) || page.status === 401 || page.status === 403) {
      await ensureSession();
      page = await fetchPage(url);
    }
    if (isOAuthPage(page) || isExpiredPage(page) || new URL(page.url).origin !== POOYA_ORIGIN) throw new VUError("NO_SESSION");
    return page;
  }

  async function fetchAnnouncements() {
    const left = await fetchPooyaPage(LEFT_FRAME_URL);
    if (left.status !== 200 || !/pausecontent[23]\s*=\s*\[/.test(left.text)) throw new VUError("NO_SESSION");
    const items = parseAnnouncements(left.text, left.url);
    try {
      const feed = await fetchPooyaPage(NOTIFICATION_FEED_URL);
      if (feed.status === 200) items.unshift(...(parseNotificationFeed(feed.text) || []));
    } catch (e) {
      // The bell feed is optional; the left-frame announcements still count.
    }
    return items;
  }

  function reportedAbsences(course, report) {
    if (!Array.isArray(report)) return null;
    const key = course.pooyaKey;
    const byCode = key && report.find(row => row.key && row.key === key);
    if (byCode) return byCode.count;
    const byTitle = report.filter(row => (!key || !row.key || !/^\d+-\d+$/.test(key)) && titleKey(row.title) === titleKey(course.title));
    return byTitle.length === 1 ? byTitle[0].count : null;
  }

  global.Pooya = {
    POOYA_ORIGIN,
    GRADE_ITEMS_URL,
    KEYS,
    checkSession,
    connect,
    connectExistingSession,
    disconnect,
    getCredentials,
    importSchedule,
    parseSchedule,
    fetchGradeItems,
    fetchAbsenceReport,
    parseAbsenceReport,
    fetchAnnouncements,
    fetchVirtualClasses,
    syncVirtualClasses,
    parseIssueAck,
    matchCourseToIssueAck,
    mergeVirtualLinksIntoClasses,
    isSelectedRegistrationStatus,
    parseAnnouncements,
    parseNotificationFeed,
    reportedAbsences,
    readTermInfo,
    parityForDate,
    makeParityRef,
    weekStartOf,
  };
})(typeof self !== "undefined" ? self : window);
