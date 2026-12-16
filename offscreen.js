// Offscreen document: runs VU and Pooya syncs for the service worker (which has no DOMParser).
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== "offscreen") return false;
  const reply = (promise) => {
    promise
      .then(items => sendResponse({ ok: true, items }))
      .catch(err => sendResponse({ ok: false, code: err.code || "UNKNOWN" }));
    return true;
  };
  if (message.action === "POOYA_ABSENCES_OFFSCREEN") return reply(Pooya.fetchAbsenceReport());
  if (message.action === "POOYA_GRADES_OFFSCREEN") return reply(Pooya.fetchGradeItems());
  if (message.action === "POOYA_ANNOUNCEMENTS_OFFSCREEN") return reply(Pooya.fetchAnnouncements());
  if (message.action === "POOYA_VIRTUAL_OFFSCREEN") return reply(Pooya.syncVirtualClasses());
  if (message.action !== "VU_SYNC_OFFSCREEN") return false;
  VU.syncAll({ force: Boolean(message.force) })
    .then((data) => sendResponse({
      ok: true,
      count: data.items.length,
      warning: data.syncWarnings?.length
        ? "دریافت اطلاعات بعضی درس‌ها کامل نشد. اطلاعات قبلی آن‌ها حفظ شد. دوباره همگام‌سازی کن."
        : "",
    }))
    .catch((err) => sendResponse({ ok: false, code: err.code || "UNKNOWN", error: VU.errorMessage(err) }));
  return true;
});
