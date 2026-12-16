// ===============================================================
// StuDash: Pooya IssueAck.php (تأییدیه انتخاب واحد) → online-class links.
// Runs only on that page (see manifest). Reads the courses whose status is
// «انتخاب» and sends their webinar/Didar links to the background
// (POOYA_ISSUE_ACK_SCRAPED). Ported from StuDash Online Edition.
// ===============================================================
(function () {
  "use strict";
  // Live auto-scraper for IssueAck.php (تاییدیه انتخاب واحد / لینک کلاس مجازی)
  let issueAckScrapedOnce = false;
  async function tryScrapePooyaIssueAck() {
    if (issueAckScrapedOnce) return;
    try {
      const isIssueAck = window.location.pathname.includes("IssueAck");
      const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
      const toEngDigits = (s) => (s || "").replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
      const normFa = (s) => clean(s).replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ");

      const allTables = [...document.querySelectorAll("table")];
      const matching = allTables.filter((t) => {
        const txt = normFa(t.textContent || "");
        return (/نام\s*درس|عنوان\s*درس/.test(txt) || (/درس/.test(txt) && /واحد/.test(txt))) &&
          (/وضعیت/.test(txt) || /انتخاب/.test(txt) || /نحوه\s*ارائه|کلاس\s*مجازی|وبینار/.test(txt));
      });
      const table = matching.find((t) => !matching.some((other) => other !== t && t.contains(other))) || matching[matching.length - 1];
      if (!table && !isIssueAck) return;
      if (!table) return;

      const rows = [...table.querySelectorAll("tr")];
      const headerRow = rows.find((r) => {
        const txt = normFa(r.textContent || "");
        return (r.querySelector("th") || r.children.length >= 4) && (/درس/.test(txt) || /وضعیت/.test(txt));
      });
      if (!headerRow) return;

      const headerCells = [...headerRow.children].map((c) => normFa(c.textContent));
      const colIndex = {
        code: headerCells.findIndex((t) => /کد\s*درس|شماره\s*درس|مشخصه/.test(t)),
        group: headerCells.findIndex((t) => /گروه/.test(t)),
        title: headerCells.findIndex((t) => (/نام\s*درس|عنوان\s*درس/.test(t) || (t.includes("درس") && !/کد|شماره|نحوه|نوع/.test(t)))),
        instructor: headerCells.findIndex((t) => t.includes("استاد")),
        status: headerCells.findIndex((t) => t.includes("وضعیت")),
        delivery: headerCells.findIndex((t) => /نحوه\s*ارائه|مجازی|وبینار|لینک|کلاس\s*آنلاین|مشاهده/.test(t)),
      };

      const VIRTUAL_HOST_RE = /webinar|didar|adobe|connect\.|bigbluebutton|\bbbb\b|skyroom|vc\.|jitsi|meet\.|zoom\.|lms\.|onlineclass|virtualclass/i;
      const SKIP_RE = /ShowCourseSyllabus|GradeItems|logout|SignOut|PuyaMainFrame|Help|print/i;
      const abs = (h, base = window.location.href) => {
        if (!h || h === "#" || /^javascript:/i.test(h)) return "";
        try { const u = new URL(h, base); return /^https?:$/.test(u.protocol) ? u.toString() : ""; } catch (e) { return ""; }
      };

      const items = [];
      for (const tr of rows) {
        if (tr === headerRow || tr.closest("table") !== table) continue;
        const cells = [...tr.children].filter((c) => c.tagName === "TD" || c.tagName === "TH");
        if (cells.length < 3) continue;
        const getCol = (idx) => (idx >= 0 && idx < cells.length ? clean(cells[idx].textContent) : "");

        let statusText = getCol(colIndex.status);
        if (!statusText && colIndex.status === -1) {
          const sc = cells.find((c) => {
            const nt = normFa(c.textContent);
            return nt === "انتخاب" || /^(حذف|انتخاب|انصراف)(\s|$)/.test(nt);
          });
          if (sc) statusText = clean(sc.textContent);
        }

        const normStatus = normFa(toEngDigits(statusText)).replace(/[()[\]«»:\-_.،؛]/g, " ").trim();
        if (colIndex.status !== -1 || statusText) {
          if (!normStatus || /حذف|لغو|انصراف/.test(normStatus) || !(normStatus === "انتخاب" || /^انتخاب(\s|$)/.test(normStatus))) {
            continue;
          }
        }

        const title = getCol(colIndex.title);
        if (!title) continue;

        let code = toEngDigits(getCol(colIndex.code)).trim();
        let group = toEngDigits(getCol(colIndex.group)).trim();
        const sylEl = tr.querySelector('[onclick*="ShowCourseSyllabus"]');
        const sylMatch = sylEl && sylEl.getAttribute("onclick").match(/ShowCourseSyllabus\(\s*["'](\d+)["']\s*,\s*["'](\d+)["']/);
        if (sylMatch) {
          if (!code) code = sylMatch[1];
          if (!group) group = sylMatch[2];
        }

        const scanRoot = colIndex.delivery >= 0 && cells[colIndex.delivery] ? cells[colIndex.delivery] : tr;
        let directUrl = "";
        let detailUrl = "";
        let detailLabel = "";
        let serviceLabel = "";

        const scanElements = (root, base) => {
          for (const a of root.querySelectorAll("a[href]")) {
            const u = abs(a.getAttribute("href"), base);
            if (!u || SKIP_RE.test(u)) continue;
            if (VIRTUAL_HOST_RE.test(u) || (!u.includes("pooya.um.ac.ir") && /^https?:\/\//i.test(u))) {
              if (!directUrl) { directUrl = u; serviceLabel = clean(a.textContent); }
            } else if (u.includes("pooya.um.ac.ir") && !u.endsWith("/IssueAck.php") && !detailUrl) {
              detailUrl = u;
              detailLabel = clean(a.textContent || a.getAttribute("title"));
            }
          }
          for (const el of root.querySelectorAll("[onclick]")) {
            const oc = el.getAttribute("onclick") || "";
            const m = oc.match(/window\.open\s*\(\s*['"]([^'"]+)['"]|['"](https?:\/\/[^'"]+)['"]/i);
            if (m) {
              const u = abs(m[1] || m[2], base);
              if (u && !SKIP_RE.test(u)) {
                if (VIRTUAL_HOST_RE.test(u) || !u.includes("pooya.um.ac.ir")) {
                  if (!directUrl) { directUrl = u; serviceLabel = clean(el.textContent || el.value); }
                } else if (!detailUrl) {
                  detailUrl = u;
                  detailLabel = clean(el.textContent || el.value);
                }
              }
            }
          }
        };

        scanElements(scanRoot, window.location.href);
        // Only the delivery column's «نحوه ارائه / مشاهده» link is followed (GET, same origin).
        if (scanRoot === tr || !/نحوه\s*ارائه|مشاهده|وبینار|دیدار|کلاس\s*(?:آنلاین|مجازی)|لینک/.test(normFa(detailLabel))) detailUrl = "";
        if (!directUrl && !detailUrl && scanRoot !== tr) {
          scanElements(tr, window.location.href);
          detailUrl = ""; // never follow a link found outside the delivery column
        }

        if (!directUrl && detailUrl && new URL(detailUrl).origin === location.origin) {
          try {
            const res = await fetch(detailUrl, { credentials: "include" });
            if (res.ok) {
              const html = await res.text();
              const doc = new DOMParser().parseFromString(html, "text/html");
              const subLinks = [...doc.querySelectorAll("a[href]")].map((a) => ({
                url: abs(a.getAttribute("href"), detailUrl),
                txt: clean(a.textContent),
                green: /green|#008000|success|پیش\s*فرض/.test(((a.getAttribute("style") || "") + " " + (a.closest("tr")?.getAttribute("style") || "") + " " + (a.closest("tr")?.textContent || "")).toLowerCase()),
              })).filter((x) => x.url && !SKIP_RE.test(x.url) && (VIRTUAL_HOST_RE.test(x.url) || !x.url.includes("pooya.um.ac.ir")));
              subLinks.sort((a, b) => (b.green ? 1 : 0) - (a.green ? 1 : 0));
              if (subLinks.length > 0) {
                directUrl = subLinks[0].url;
                serviceLabel = subLinks[0].txt;
              }
            }
          } catch (e) {}
        }

        const finalUrl = directUrl || detailUrl;
        if (finalUrl) {
          const comb = `${finalUrl} ${serviceLabel}`.toLowerCase();
          const service = /didar|bbb|دیدار/.test(comb) ? "دیدار" : /webinar|adobe|وبینار/.test(comb) ? "وبینار" : "کلاس آنلاین";
          items.push({
            title,
            instructor: getCol(colIndex.instructor),
            code,
            group,
            pooyaKey: code && group ? `${code}-${group}` : code || "",
            status: "انتخاب",
            onlineClassUrl: finalUrl,
            onlineClassService: service,
            onlineClassLabel: serviceLabel,
          });
        }
      }

      if (items.length > 0) {
        issueAckScrapedOnce = true;
        chrome.runtime.sendMessage({
          action: "POOYA_ISSUE_ACK_SCRAPED",
          items,
        }).catch(() => {});
      }
    } catch (err) {
      console.warn("[StuDash ContentScript] IssueAck scrape error:", err);
    }
  }

  tryScrapePooyaIssueAck();
  setTimeout(tryScrapePooyaIssueAck, 1500);
})();
