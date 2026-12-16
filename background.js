// ===============================================================
// StuDash Focus Timer - Background Service Worker (Manifest V3)
// ===============================================================

// Shared date helpers (local calendar day, never UTC-shifted).
importScripts("jalali.js");
importScripts("notifications.js");
importScripts("weather.js");
importScripts("repository-updates.js");

const DEFAULT_TIMER_STATE = {
  isRunning: false,
  isPaused: false,
  mode: "study", // "study" | "break" | "stopwatch"
  studyMinutes: 45,
  breakMinutes: 10,
  preset: "45_10",
  subjectTitle: "مطالعه آزاد",
  courseId: null,
  targetEndTime: null,
  elapsedSeconds: 0,
  remainingSeconds: 45 * 60,
  totalSeconds: 45 * 60,
  todayCompletedSessions: 0,
  todayStudyMinutes: 0,
  todayDateIso: StudashDate.todayIso(),
  showFloatingWidget: true,
  soundEnabled: true,
};

async function getTimerState() {
  const data = await chrome.storage.local.get("focusTimerState");
  let state = data.focusTimerState ? { ...DEFAULT_TIMER_STATE, ...data.focusTimerState } : { ...DEFAULT_TIMER_STATE };

  // Reset daily stats if day changed
  const todayIso = StudashDate.todayIso();
  if (state.todayDateIso !== todayIso) {
    state.todayDateIso = todayIso;
    state.todayCompletedSessions = 0;
    state.todayStudyMinutes = 0;
    await saveTimerState(state);
  }

  // Calculate live remaining seconds if timer is actively running
  if (state.isRunning && !state.isPaused) {
    if (state.mode === "stopwatch") {
      if (state.startedAt) {
        const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
        state.elapsedSeconds = Math.max(0, elapsed);
      }
    } else if (state.targetEndTime) {
      const left = Math.ceil((state.targetEndTime - Date.now()) / 1000);
      if (left <= 0) {
        // Timer completed while worker or tabs were idle
        await handleTimerCompleted(state);
        return state;
      }
      state.remainingSeconds = Math.max(0, left);
    }
    const logged = await flushAccruedStudyTime(state);
    if (logged > 0) {
      await saveTimerState(state);
    }
  }

  return state;
}

async function saveTimerState(state) {
  await chrome.storage.local.set({ focusTimerState: state });
  updateBadge(state);
  broadcastState(state);
}

function updateBadge(state) {
  try {
    if (!state.isRunning) {
      if (state.isPaused) {
        chrome.action.setBadgeText({ text: "II" });
        chrome.action.setBadgeBackgroundColor({ color: "#ffd166" });
      } else {
        applyVuBadge();
      }
      return;
    }

    if (state.mode === "stopwatch") {
      const m = Math.floor(state.elapsedSeconds / 60);
      chrome.action.setBadgeText({ text: `${m}m` });
      chrome.action.setBadgeBackgroundColor({ color: "#6fc8f2" });
    } else {
      const m = Math.max(1, Math.ceil(state.remainingSeconds / 60));
      const prefix = state.mode === "break" ? "☕" : "";
      chrome.action.setBadgeText({ text: `${prefix}${m}m` });
      chrome.action.setBadgeBackgroundColor({
        color: state.mode === "break" ? "#6fcf97" : "#f2a65a",
      });
    }
  } catch (err) {
    // Ignore badge errors if context invalidated
  }
}

function broadcastState(state) {
  try {
    chrome.runtime.sendMessage({ action: "TIMER_STATE_UPDATED", state }).catch(() => {});
  } catch (e) {}
}

async function flushAccruedStudyTime(state) {
  if (!state || (state.mode !== "study" && state.mode !== "stopwatch")) return 0;

  let currentElapsed = 0;
  if (state.mode === "stopwatch") {
    if (state.isRunning && !state.isPaused && state.startedAt) {
      currentElapsed = Math.floor((Date.now() - state.startedAt) / 1000);
    } else {
      currentElapsed = state.elapsedSeconds || 0;
    }
  } else {
    const total = state.totalSeconds || ((state.studyMinutes || 45) * 60);
    let rem = state.remainingSeconds || 0;
    if (state.isRunning && !state.isPaused && state.targetEndTime) {
      rem = Math.max(0, Math.ceil((state.targetEndTime - Date.now()) / 1000));
    }
    currentElapsed = Math.max(0, total - rem);
  }

  state.loggedSeconds = state.loggedSeconds || 0;
  const unloggedSecs = Math.max(0, currentElapsed - state.loggedSeconds);
  const unloggedMins = Math.floor(unloggedSecs / 60);

  if (unloggedMins >= 1) {
    await logDailyStudyStat(unloggedMins, state.courseId || null, state.subjectTitle || "مطالعه آزاد");
    if (state.courseId) {
      await logStudyTimeToCourse(state.courseId, unloggedMins);
    }
    state.todayStudyMinutes = (state.todayStudyMinutes || 0) + unloggedMins;
    state.loggedSeconds += unloggedMins * 60;
  }

  return unloggedMins;
}

async function handleTimerCompleted(state) {
  const completedMode = state.mode;
  state.isRunning = false;
  state.isPaused = false;
  state.targetEndTime = null;

  if (completedMode === "study") {
    state.todayCompletedSessions = (state.todayCompletedSessions || 0) + 1;

    // Flush any remaining unlogged minutes so the total exactly matches full session
    const total = state.studyMinutes || 45;
    const remainingToLog = Math.max(0, total - (Math.floor((state.loggedSeconds || 0) / 60)));
    if (remainingToLog > 0) {
      await logDailyStudyStat(remainingToLog, state.courseId || null, state.subjectTitle || "مطالعه آزاد");
      if (state.courseId) {
        await logStudyTimeToCourse(state.courseId, remainingToLog);
      }
      state.todayStudyMinutes = (state.todayStudyMinutes || 0) + remainingToLog;
    }

    state.loggedSeconds = 0;
    state.sessionStartedAt = null;

    // Send Chrome Notification
    showNotification(
      "🎯 پارت مطالعه تکمیل شد!",
      `آفرین! پارت مطالعه «${state.subjectTitle || "مطالعه آزاد"}» تمام شد. الان وقت ${state.breakMinutes || 10} دقیقه استراحت است ☕`
    );

    // Switch to break mode
    state.mode = "break";
    state.totalSeconds = (state.breakMinutes || 10) * 60;
    state.remainingSeconds = state.totalSeconds;
  } else if (completedMode === "break") {
    showNotification(
      "🔔 وقت استراحت تمام شد!",
      "استراحت به پایان رسید. برای شروع پارت جدید مطالعه آماده‌ای؟ 🚀"
    );

    // Switch back to study mode
    state.mode = "study";
    state.totalSeconds = (state.studyMinutes || 45) * 60;
    state.remainingSeconds = state.totalSeconds;
    state.loggedSeconds = 0;
  }

  await saveTimerState(state);
  chrome.alarms.clear("focusTimerAlarm");
  broadcastState(state);
}

function showNotification(title, message) {
  try {
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: `StuDash | ${title}`,
      message: message,
      priority: 2,
      requireInteraction: true,
    });
  } catch (e) {}
}

async function logStudyTimeToCourse(courseId, minutes) {
  if (!minutes || minutes <= 0) return;
  try {
    const data = await chrome.storage.local.get("scheduleClasses");
    const classes = data.scheduleClasses || [];
    const course = classes.find((c) => c.id === courseId);
    if (course) {
      course.totalStudyMinutes = (course.totalStudyMinutes || 0) + minutes;
      await chrome.storage.local.set({ scheduleClasses: classes });
    }
  } catch (e) {}
}

// ---------------------------------------------------------------
// Daily Study History (for the Study Report / weekly stats panel)
// ---------------------------------------------------------------
async function logDailyStudyStat(minutes, courseId, subjectTitle) {
  if (!minutes || minutes <= 0) return;
  try {
    const data = await chrome.storage.local.get("studyDailyLog");
    const log = data.studyDailyLog || {};
    const todayIso = StudashDate.todayIso();

    if (!log[todayIso]) {
      log[todayIso] = { total: 0, courses: {}, sessions: [] };
    }
    if (!log[todayIso].courses) log[todayIso].courses = {};
    if (!log[todayIso].sessions) log[todayIso].sessions = [];

    log[todayIso].total = (log[todayIso].total || 0) + minutes;
    if (courseId) {
      log[todayIso].courses[courseId] = (log[todayIso].courses[courseId] || 0) + minutes;
    }

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    log[todayIso].sessions.unshift({
      time: timeStr,
      minutes: minutes,
      courseId: courseId || null,
      subject: subjectTitle || "مطالعه آزاد",
      timestamp: Date.now()
    });

    if (log[todayIso].sessions.length > 30) {
      log[todayIso].sessions = log[todayIso].sessions.slice(0, 30);
    }

    // Keep storage lean: retain only 90 days
    const dateKeys = Object.keys(log).sort();
    if (dateKeys.length > 90) {
      dateKeys.slice(0, dateKeys.length - 90).forEach((k) => delete log[k]);
    }

    await chrome.storage.local.set({ studyDailyLog: log });
  } catch (e) {
    console.warn("Failed to log daily study stat", e);
  }
}

// ---------------------------------------------------------------
// Alarm Listeners
// ---------------------------------------------------------------
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "focusTimerAlarm") {
    const state = await getTimerState();
    if (state.isRunning && !state.isPaused) {
      await handleTimerCompleted(state);
    }
  }
});

// ---------------------------------------------------------------
// Runtime Messages
// ---------------------------------------------------------------
const TIMER_ACTIONS = new Set([
  "GET_TIMER_STATE",
  "START_TIMER",
  "PAUSE_TIMER",
  "RESUME_TIMER",
  "RESET_TIMER",
  "SET_PRESET",
  "SWITCH_MODE",
  "TOGGLE_FLOATING_WIDGET",
  "SET_SUBJECT",
]);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.action === "GET_STUDASH_UPDATES") {
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    StudashUpdates.get(message.force === true).then(sendResponse, () => sendResponse({ items: [], stale: true }));
    return true;
  }
  // Only timer messages may claim a response here; everything else belongs to the
  // integration listener below (two listeners answering the same message race).
  if (!message || message.target === "offscreen" || !TIMER_ACTIONS.has(message.action)) return false;
  (async () => {
    let state = await getTimerState();

    switch (message.action) {
      case "GET_TIMER_STATE": {
        sendResponse(state);
        break;
      }

      case "START_TIMER": {
        state.isRunning = true;
        state.isPaused = false;
        if (message.subjectTitle !== undefined) state.subjectTitle = message.subjectTitle;
        if (message.courseId !== undefined) state.courseId = message.courseId;
        if (message.mode) state.mode = message.mode;

        state.loggedSeconds = state.loggedSeconds || 0;

        if (state.mode === "stopwatch") {
          state.startedAt = Date.now() - (state.elapsedSeconds || 0) * 1000;
          state.targetEndTime = null;
        } else {
          const duration = (state.remainingSeconds && state.remainingSeconds > 0)
            ? state.remainingSeconds
            : (state.totalSeconds || (state.studyMinutes * 60));
          state.remainingSeconds = duration;
          state.totalSeconds = state.totalSeconds || duration;
          state.targetEndTime = Date.now() + duration * 1000;
          state.startedAt = Date.now();
          chrome.alarms.create("focusTimerAlarm", { when: state.targetEndTime });
        }

        await saveTimerState(state);
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "PAUSE_TIMER": {
        if (state.isRunning) {
          state.isRunning = false;
          state.isPaused = true;
          if (state.mode === "stopwatch") {
            state.elapsedSeconds = Math.floor((Date.now() - state.startedAt) / 1000);
          } else {
            state.remainingSeconds = Math.max(0, Math.ceil((state.targetEndTime - Date.now()) / 1000));
          }
          state.targetEndTime = null;
          chrome.alarms.clear("focusTimerAlarm");

          await flushAccruedStudyTime(state);
          await saveTimerState(state);
        }
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "RESUME_TIMER": {
        if (state.isPaused) {
          state.isRunning = true;
          state.isPaused = false;
          if (state.mode === "stopwatch") {
            state.startedAt = Date.now() - (state.elapsedSeconds || 0) * 1000;
          } else {
            state.targetEndTime = Date.now() + state.remainingSeconds * 1000;
            chrome.alarms.create("focusTimerAlarm", { when: state.targetEndTime });
          }
          await saveTimerState(state);
        }
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "RESET_TIMER": {
        await flushAccruedStudyTime(state);

        state.isRunning = false;
        state.isPaused = false;
        state.targetEndTime = null;
        state.loggedSeconds = 0;
        state.sessionStartedAt = null;
        chrome.alarms.clear("focusTimerAlarm");

        if (state.mode === "stopwatch") {
          state.elapsedSeconds = 0;
        } else {
          const mins = state.mode === "break" ? state.breakMinutes : state.studyMinutes;
          state.totalSeconds = mins * 60;
          state.remainingSeconds = mins * 60;
        }

        await saveTimerState(state);
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "SET_PRESET": {
        await flushAccruedStudyTime(state);

        state.preset = message.preset;
        state.studyMinutes = message.studyMinutes || state.studyMinutes;
        state.breakMinutes = message.breakMinutes || state.breakMinutes;
        state.mode = message.mode || "study";
        state.isRunning = false;
        state.isPaused = false;
        state.targetEndTime = null;
        state.loggedSeconds = 0;
        chrome.alarms.clear("focusTimerAlarm");

        if (state.mode === "stopwatch") {
          state.elapsedSeconds = 0;
        } else {
          const mins = state.mode === "break" ? state.breakMinutes : state.studyMinutes;
          state.totalSeconds = mins * 60;
          state.remainingSeconds = mins * 60;
        }

        await saveTimerState(state);
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "SWITCH_MODE": {
        await flushAccruedStudyTime(state);

        state.mode = message.mode; // "study" | "break" | "stopwatch"
        state.isRunning = false;
        state.isPaused = false;
        state.targetEndTime = null;
        state.loggedSeconds = 0;
        state.sessionStartedAt = null;
        chrome.alarms.clear("focusTimerAlarm");

        if (state.mode === "stopwatch") {
          state.elapsedSeconds = 0;
        } else {
          const mins = state.mode === "break" ? state.breakMinutes : state.studyMinutes;
          state.totalSeconds = mins * 60;
          state.remainingSeconds = mins * 60;
        }

        await saveTimerState(state);
        sendResponse(state);
        broadcastState(state);
        break;
      }

      case "TOGGLE_FLOATING_WIDGET": {
        state.showFloatingWidget = message.show !== undefined ? message.show : !state.showFloatingWidget;
        await saveTimerState(state);
        sendResponse(state);
        break;
      }

      case "SET_SUBJECT": {
        state.subjectTitle = message.subjectTitle || "مطالعه آزاد";
        state.courseId = message.courseId || null;
        await saveTimerState(state);
        sendResponse(state);
        break;
      }

      default:
        sendResponse({ error: "Unknown action" });
    }
  })();

  return true; // Keep message channel open for async response
});

// ===============================================================
// VU (vu.um.ac.ir) integration: periodic sync, notifications, badge
// ===============================================================
const VU_SYNC_ALARM = "vuSyncAlarm";
const VU_OFFSCREEN_URL = "offscreen.html";
const VU_HEADER_RULE_IDS = [9101, 9102, 9103];
let vuPendingCount = 0;
let vuSyncPromise = null;

// Extension pages send Origin: chrome-extension://… — make POSTs to VU/Pooya/OAuth look same-origin.
async function installVuHeaderRules() {
  try {
    const hosts = ["vu.um.ac.ir", "oauth.um.ac.ir", "pooya.um.ac.ir"];
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: VU_HEADER_RULE_IDS,
      addRules: hosts.map((host, i) => ({
        id: VU_HEADER_RULE_IDS[i],
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "Origin", operation: "set", value: `https://${host}` }],
        },
        condition: {
          requestDomains: [host],
          initiatorDomains: [chrome.runtime.id],
          requestMethods: ["post"],
          resourceTypes: ["xmlhttprequest"],
        },
      })),
    });
  } catch (e) {
    console.warn("VU header rules failed", e);
  }
}

async function getVuSettings() {
  const data = await chrome.storage.local.get("vuSettings");
  return { syncMinutes: 30, notifications: true, ...(data.vuSettings || {}) };
}

async function scheduleVuAlarm() {
  const { vuCredentials } = await chrome.storage.local.get("vuCredentials");
  if (!vuCredentials) {
    await chrome.alarms.clear(VU_SYNC_ALARM);
    return;
  }
  const { syncMinutes } = await getVuSettings();
  const period = Math.max(15, Number(syncMinutes) || 30);
  const existing = await chrome.alarms.get(VU_SYNC_ALARM);
  if (!existing || existing.periodInMinutes !== period) {
    chrome.alarms.create(VU_SYNC_ALARM, { delayInMinutes: 1, periodInMinutes: period });
  }
}

async function ensureVuOffscreen() {
  if (chrome.offscreen.hasDocument && (await chrome.offscreen.hasDocument())) return;
  try {
    await chrome.offscreen.createDocument({
      url: VU_OFFSCREEN_URL,
      reasons: ["DOM_PARSER"],
      justification: "Parse university assignment and gradebook pages.",
    });
  } catch (e) {
    if (!String(e.message || "").includes("single offscreen")) throw e;
  }
}

// VU and Pooya syncs share one offscreen document. Each sync holds a reference and
// the document closes only when the last one finishes (closing it mid-request kills
// the other sync's fetches).
let offscreenUsers = 0;
async function withOffscreen(task) {
  offscreenUsers++;
  try {
    await ensureVuOffscreen();
    return await task();
  } finally {
    offscreenUsers--;
    if (offscreenUsers === 0) {
      try { await chrome.offscreen.closeDocument(); } catch (e) {}
    }
  }
}

let vuActivityTimer = null;
let vuActivityLast = 0;
function queueVuActivitySync() {
  clearTimeout(vuActivityTimer);
  const wait = Math.max(4000, 45000 - (Date.now() - vuActivityLast));
  vuActivityTimer = setTimeout(() => {
    vuActivityLast = Date.now();
    runVuSync(true);
  }, wait);
}

async function runVuSync(force = false) {
  const { vuCredentials } = await chrome.storage.local.get("vuCredentials");
  if (!vuCredentials) return { ok: false, code: "NO_CREDENTIALS" };
  if (vuSyncPromise) return vuSyncPromise;

  vuSyncPromise = (async () => {
    try {
      const res = await withOffscreen(() =>
        chrome.runtime.sendMessage({ target: "offscreen", action: "VU_SYNC_OFFSCREEN", force }));
      const result = res || { ok: false, error: "پاسخی از همگام‌ساز دریافت نشد." };
      await chrome.storage.local.set({ vuLastSyncResult: { ...result, at: Date.now() } });
      return result;
    } catch (e) {
      return { ok: false, error: e.message };
    } finally {
      vuSyncPromise = null;
    }
  })();
  return vuSyncPromise;
}

// ---------- badge ----------
function computeVuPending(vuData) {
  const now = Date.now();
  return ((vuData && vuData.items) || []).filter(
    (it) => !it.submitted && it.due && it.due >= now && it.due - now <= 7 * 86400000
  ).length;
}

function applyVuBadge() {
  try {
    if (vuPendingCount > 0) {
      chrome.action.setBadgeText({ text: String(vuPendingCount) });
      chrome.action.setBadgeBackgroundColor({ color: "#e8735a" });
      chrome.action.setTitle({ title: `StuDash — ${vuPendingCount} تکلیف تا ۷ روز آینده` });
    } else {
      chrome.action.setBadgeText({ text: "" });
      chrome.action.setTitle({ title: "StuDash" });
    }
  } catch (e) {}
}

async function refreshVuBadge(vuData) {
  if (vuData === undefined) vuData = (await chrome.storage.local.get("vuData")).vuData;
  vuPendingCount = computeVuPending(vuData);
  const { focusTimerState } = await chrome.storage.local.get("focusTimerState");
  if (focusTimerState && (focusTimerState.isRunning || focusTimerState.isPaused)) return; // timer owns the badge
  applyVuBadge();
}

// ---------- notifications ----------
function showVuNotification(id, title, message) {
  try {
    chrome.notifications.create(id, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: `StuDash | ${title}`,
      message,
      priority: 2,
    });
  } catch (e) {}
}

const faNum = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);

function vuTimeLeftText(ms) {
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return `${faNum(Math.max(1, Math.floor(ms / 60000)))} دقیقه`;
  return `${faNum(hours)} ساعت`;
}

async function processVuNotifications(newData, oldData) {
  if (!newData || !newData.items) return;
  const settings = await getVuSettings();
  if (!settings.notifications) return;

  const { scheduleClasses } = await chrome.storage.local.get("scheduleClasses");
  const isItemCourseAllowed = (courseName) => isCourseNotifyEnabled(scheduleClasses, courseName);

  const now = Date.now();
  const { vuNotified = {} } = await chrome.storage.local.get("vuNotified");
  const kindLabel = (it) => (it.type === "quiz" ? "آزمون" : "تکلیف");

  // 1) New activities (skip the very first sync, which would flag everything).
  if (!newData.firstSync && oldData && oldData.items) {
    const oldIds = new Set(oldData.items.map((it) => it.id));
    const fresh = newData.items.filter(
      (it) => !oldIds.has(it.id) && !it.submitted && (!it.due || it.due > now) && !vuNotified[`${it.id}:new`]
        && isItemCourseAllowed(it.courseName)
    );
    if (fresh.length > 3) {
      showVuNotification("vu|dashboard", "تکالیف جدید در VU", `${faNum(fresh.length)} تکلیف/آزمون جدید اضافه شد.`);
    } else {
      for (const it of fresh) {
        showVuNotification(`vu|${it.url}`, `${kindLabel(it)} جدید: ${it.courseName}`, it.title);
      }
    }
    fresh.forEach((it) => (vuNotified[`${it.id}:new`] = now));
  }

  // 2) Deadline reminders: 24h and 3h before due.
  for (const it of newData.items) {
    if (it.submitted || !it.due || it.due <= now) continue;
    if (!isItemCourseAllowed(it.courseName)) continue;
    const left = it.due - now;
    const k3 = `${it.id}:3`;
    const k24 = `${it.id}:24`;
    let fire = false;
    if (left <= 3 * 3600000 && !vuNotified[k3]) {
      vuNotified[k3] = now;
      vuNotified[k24] = vuNotified[k24] || now;
      fire = true;
    } else if (left <= 24 * 3600000 && !vuNotified[k24]) {
      vuNotified[k24] = now;
      fire = true;
    }
    if (fire) {
      showVuNotification(
        `vu|${it.url}|${left <= 3 * 3600000 ? 3 : 24}`,
        `⏰ ${vuTimeLeftText(left)} تا مهلت ${kindLabel(it)}`,
        `${it.title} — ${it.courseName}`
      );
    }
  }

  // Prune old entries.
  for (const [k, t] of Object.entries(vuNotified)) {
    if (!t || now - t > 30 * 86400000) delete vuNotified[k];
  }
  await chrome.storage.local.set({ vuNotified });
}

// ===============================================================
// Weekly Thursday Food Reservation Reminder (رزرو غذای سلف دانشگاه)
// ===============================================================
const FOOD_REMINDER_ALARM = "studashFoodReminderAlarm";

async function scheduleFoodReminderAlarm() {
  const existing = await chrome.alarms.get(FOOD_REMINDER_ALARM);
  if (!existing) {
    chrome.alarms.create(FOOD_REMINDER_ALARM, { periodInMinutes: 30 });
  }
}

async function checkWeeklyFoodReminder() {
  const { foodReminderNotifyEnabled } = await chrome.storage.local.get("foodReminderNotifyEnabled");
  if (foodReminderNotifyEnabled === false) return;
  const now = new Date();
  // 4 is Thursday (پنجشنبه) in JavaScript Date.getDay() (0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat)
  if (now.getDay() !== 4) return;
  const hour = now.getHours();
  // Target window: Thursday morning between 09:00 and 11:00
  if (hour < 9 || hour > 11) return;

  const { lastFoodReminderDateIso } = await chrome.storage.local.get("lastFoodReminderDateIso");
  const todayIso = typeof StudashDate !== "undefined" ? StudashDate.todayIso() : now.toISOString().slice(0, 10);

  if (lastFoodReminderDateIso === todayIso) return; // Already reminded today

  await chrome.storage.local.set({ lastFoodReminderDateIso: todayIso });

  if (typeof StudashNotifications !== "undefined") {
    await StudashNotifications.add({
      id: `food_reservation_${todayIso}`,
      type: "food",
      title: "یادآوری رزرو غذای سلف دانشگاه 🍱",
      message: "رزرو غذای هفته آینده فراموش نشود! مهلت رزرو غذای دانشجویی در حال اتمام است.",
      icon: "🍱",
      url: "https://pooya.um.ac.ir",
      timestamp: Date.now(),
    });
  }
}

// ===============================================================
// Smart Weather & Clothing Advisor (هوشمند هواشناسی و لباس)
// ===============================================================
const WEATHER_ADVISOR_ALARM = "studashWeatherAdvisorAlarm";

async function scheduleWeatherAdvisorAlarm() {
  const existing = await chrome.alarms.get(WEATHER_ADVISOR_ALARM);
  if (!existing) {
    chrome.alarms.create(WEATHER_ADVISOR_ALARM, { periodInMinutes: 60 });
  }
}

async function checkWeatherAdvisorNotifications() {
  if (typeof StudashWeather === "undefined" || typeof StudashNotifications === "undefined") return;

  const settings = await StudashWeather.getSettings();
  if (!settings.enabled || !settings.notifyOnSevere) return;

  const weather = await StudashWeather.fetchWeather();
  if (!weather) return;

  const now = new Date();
  const hour = now.getHours();
  const todayIso = typeof StudashDate !== "undefined" ? StudashDate.todayIso() : now.toISOString().slice(0, 10);

  // Late night check (20:00 to 23:30): Check TOMORROW'S weather (snow, heavy rain, extreme cold)
  if (hour >= 20 && hour <= 23) {
    const advice = StudashWeather.getAdvice(weather, hour);
    if (advice && advice.isSevere) {
      const { lastWeatherNightAlertIso } = await chrome.storage.local.get("lastWeatherNightAlertIso");
      if (lastWeatherNightAlertIso !== todayIso) {
        await chrome.storage.local.set({ lastWeatherNightAlertIso: todayIso });
        await StudashNotifications.add({
          id: `weather_night_${todayIso}`,
          type: "weather",
          title: `${advice.title} ${advice.icon}`,
          message: advice.advice,
          icon: advice.icon,
          timestamp: Date.now(),
        });
      }
    }
  }

  // Morning check (06:30 to 09:30): Check TODAY'S weather before campus
  if (hour >= 6 && hour <= 9) {
    const advice = StudashWeather.getAdvice(weather, hour);
    if (advice && (advice.isSevere || advice.alertType === "cold")) {
      const { lastWeatherDayAlertIso } = await chrome.storage.local.get("lastWeatherDayAlertIso");
      if (lastWeatherDayAlertIso !== todayIso) {
        await chrome.storage.local.set({ lastWeatherDayAlertIso: todayIso });
        await StudashNotifications.add({
          id: `weather_day_${todayIso}`,
          type: "weather",
          title: `${advice.title} ${advice.icon}`,
          message: advice.advice,
          icon: advice.icon,
          timestamp: Date.now(),
        });
      }
    }
  }
}

// ===============================================================
// Pooya Grade Scraped Handler (ثبت نمرات پویا)
// ===============================================================
const POOYA_GRADE_ALARM = "studashPooyaGradeAlarm";
const POOYA_GRADEBOOK_URL = "https://pooya.um.ac.ir/educ/stu_portal/GradeItems.php";
let pooyaGradeQueue = Promise.resolve();

function queuePooyaGradeCheck(check) {
  const result = pooyaGradeQueue.then(check);
  pooyaGradeQueue = result.catch(() => {});
  return result;
}

async function schedulePooyaGradeAlarm() {
  const { pooyaCredentials } = await chrome.storage.local.get("pooyaCredentials");
  if (!pooyaCredentials) {
    await chrome.alarms.clear(POOYA_GRADE_ALARM);
  } else if (!await chrome.alarms.get(POOYA_GRADE_ALARM)) {
    await chrome.alarms.create(POOYA_GRADE_ALARM, { delayInMinutes: 1, periodInMinutes: 30 });
  }
}

async function syncPooyaGradebook() {
  return queuePooyaGradeCheck(async () => {
    const { pooyaCredentials } = await chrome.storage.local.get("pooyaCredentials");
    if (!pooyaCredentials) return;
    const result = await withOffscreen(() => chrome.runtime.sendMessage({ target: "offscreen", action: "POOYA_GRADES_OFFSCREEN" }));
    const current = (await chrome.storage.local.get("pooyaCredentials")).pooyaCredentials;
    if (result?.ok && current?.connectedAt === pooyaCredentials.connectedAt) {
      await handlePooyaGradesScraped(result.items);
    }
  });
}

let pooyaAbsenceSync = null;

function syncPooyaAbsences() {
  if (pooyaAbsenceSync) return pooyaAbsenceSync;
  pooyaAbsenceSync = (async () => {
    const { pooyaCredentials } = await chrome.storage.local.get("pooyaCredentials");
    if (!pooyaCredentials) return { ok: false };
    const result = await withOffscreen(() => chrome.runtime.sendMessage({ target: "offscreen", action: "POOYA_ABSENCES_OFFSCREEN" }));
    const current = (await chrome.storage.local.get("pooyaCredentials")).pooyaCredentials;
    if (!result?.ok || !result.items?.length || !current || current.connectedAt !== pooyaCredentials.connectedAt) {
      return { ok: false };
    }
    await chrome.storage.local.set({ pooyaAbsenceReport: result.items });
    return { ok: true };
  })().finally(() => { pooyaAbsenceSync = null; });
  return pooyaAbsenceSync;
}

async function handlePooyaGradesScraped(items) {
  if (!Array.isArray(items) || !items.length) return;
  const { pooyaGradesCache: cache, pooyaGradeNotifyEnabled, scheduleClasses } =
    await chrome.storage.local.get(["pooyaGradesCache", "pooyaGradeNotifyEnabled", "scheduleClasses"]);
  const updatedCache = { ...cache };
  for (const item of items) {
    if (typeof item?.id !== "string" || !item.id || typeof item.title !== "string") continue;
    const previous = Object.hasOwn(updatedCache, item.id) ? updatedCache[item.id] : null;
    const grade = typeof item.grade === "string" && /^\d+(?:\.\d+)?$/.test(item.grade) ? String(Number(item.grade)) : null;
    const oldGrade = previous?.grade == null ? null : String(Number(previous.grade));
    const feedback = typeof item.feedback === "string" ? item.feedback : previous?.feedback;
    const gradeChanged = grade !== null && grade !== oldGrade;
    const feedbackChanged = Boolean(feedback) && feedback !== previous?.feedback
      && (!previous || Object.hasOwn(previous, "feedback"));
    const alertsOn = pooyaGradeNotifyEnabled !== false && isCourseNotifyEnabled(scheduleClasses, item.course);
    if (cache && alertsOn && (!previous || gradeChanged || feedbackChanged)) {
      const title = gradeChanged ? (oldGrade === null ? "ثبت نمره جدید" : "تغییر نمره") : (feedbackChanged ? "بازخورد جدید" : "مورد جدید در دفتر نمره");
      const details = [item.title];
      if (gradeChanged) details.push(`نمره: ${grade}${item.maxGrade ? ` از ${item.maxGrade}` : ""}`);
      if (feedbackChanged) details.push(`بازخورد: ${feedback.slice(0, 200)}`);
      await StudashNotifications.add({
        id: `grade_${item.id}_${previous?.updatedAt ?? "new"}_${grade ?? "feedback"}`,
        type: "grade",
        title: `${title}: ${item.course}`,
        message: details.join(" · "),
        url: POOYA_GRADEBOOK_URL,
        meta: { course: item.course, title: item.title, grade, maxGrade: item.maxGrade },
      });
    }
    if (!previous || oldGrade !== grade || previous.feedback !== feedback) {
      Object.defineProperty(updatedCache, item.id, {
        value: { grade, ...(feedback !== undefined ? { feedback } : {}), updatedAt: Date.now() },
        enumerable: true, configurable: true, writable: true,
      });
    }
  }
  await chrome.storage.local.set({ pooyaGradesCache: updatedCache });
}


// Pooya announcements / messages: new ones become StuDash notifications.
async function syncPooyaAnnouncements() {
  const { pooyaCredentials } = await chrome.storage.local.get("pooyaCredentials");
  if (!pooyaCredentials) return { ok: false };
  const result = await withOffscreen(() => chrome.runtime.sendMessage({ target: "offscreen", action: "POOYA_ANNOUNCEMENTS_OFFSCREEN" }));
  // An empty result would seed an empty list and flood notifications on the next good run.
  if (!result?.ok || !Array.isArray(result.items) || !result.items.length) return { ok: false };
  // V2: ids are now Pooya MsgIDs / feed ids, so the old hash-based list can't be reused.
  const { pooyaAnnouncementsSeenV2: seenList } = await chrome.storage.local.get("pooyaAnnouncementsSeenV2");
  const firstRun = !Array.isArray(seenList);
  const seen = new Set(seenList || []);
  let notified = 0;
  const KIND_LABEL = { news: "اخبار پویا", notice: "اطلاعیه پویا", notification: "پویا" };
  for (const item of result.items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    if (firstRun || item.seen) continue; // seed silently; skip what was already read on Pooya
    if (++notified > 5) continue; // cap per run; the rest stay marked as seen
    await StudashNotifications.add({
      id: `pooya_msg_${item.id}`,
      type: "pooya",
      title: `${KIND_LABEL[item.kind] || "پویا"}: ${item.title}`,
      message: item.body || (item.date ? `تاریخ: ${item.date}` : "اطلاعیه جدید در پویا"),
      url: item.url || "https://pooya.um.ac.ir/",
      meta: { source: "پویا", kind: item.kind, date: item.date },
    });
  }
  await chrome.storage.local.set({ pooyaAnnouncementsSeenV2: [...seen].slice(-300) });
  chrome.storage.local.remove(["pooyaAnnouncementsSeen", "pooyaAnnouncementsUrl"]).catch(() => {});
  return { ok: true, count: result.items.length };
}


// ===============================================================
// Online classes: IssueAck links, class-start alerts (Online Edition)
// ===============================================================
const POOYA_ISSUE_ACK_URL = "https://pooya.um.ac.ir/educ/educfac/IssueAck.php";
const CLASS_START_MONITOR_ALARM = "studashClassStartMonitorAlarm";

function normCourseTitleKey(t = "") {
  return String(t || "")
    .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/‌/g, " ")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/\([^)]*\)/g, "").replace(/[\s\-_.]+/g, "").toLowerCase();
}

function normKeyInt(v = "") {
  const s = String(v || "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).trim();
  return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s;
}

function findCourseByTitle(classes, name) {
  const key = normCourseTitleKey(name);
  if (!key) return null;
  return classes.find((c) => normCourseTitleKey(c.title) === key)
    || (key.length >= 4 ? classes.find((c) => {
      const ck = normCourseTitleKey(c.title);
      return ck.length >= 4 && (ck.includes(key) || key.includes(ck));
    }) : null)
    || null;
}

// Alerts for a course are on unless its switch in Settings → Notifications is off.
function isCourseNotifyEnabled(scheduleClasses, courseName) {
  const classes = Array.isArray(scheduleClasses) ? scheduleClasses : [];
  const match = findCourseByTitle(classes, courseName);
  return !match || match.notifyEnabled !== false;
}

const httpUrl = (raw) => {
  try {
    const u = new URL(String(raw || ""));
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
};

// Links scraped by the content script on Pooya's IssueAck page.
async function handlePooyaIssueAckScraped(items) {
  if (!Array.isArray(items) || !items.length) return { linkedCount: 0 };
  const data = await chrome.storage.local.get("scheduleClasses");
  const classes = Array.isArray(data.scheduleClasses) ? data.scheduleClasses.map((c) => ({ ...c })) : [];
  if (!classes.length) return { linkedCount: 0 };
  let linkedCount = 0;
  for (const ack of items.slice(0, 60)) {
    const url = httpUrl(ack?.onlineClassUrl);
    if (!url) continue;
    let target = null;
    if (ack.code) {
      const ac = normKeyInt(ack.code);
      const ag = normKeyInt(ack.group);
      target = classes.find((c) => {
        if (!c.pooyaKey) return false;
        const [cc, cg] = String(c.pooyaKey).split("-");
        return ag && cg ? normKeyInt(cc) === ac && normKeyInt(cg) === ag : normKeyInt(cc) === ac;
      }) || null;
    }
    target = target || findCourseByTitle(classes, ack.title);
    if (!target) continue;
    if (target.onlineClassUrl && target.onlineClassUrlSource !== "pooya") continue; // keep a link the user typed
    target.issueAckStatus = "انتخاب";
    target.issueAckSyncedAt = Date.now();
    target.onlineClassUrl = url;
    target.onlineClassUrlSource = "pooya";
    target.onlineClassService = String(ack.onlineClassService || "کلاس آنلاین").slice(0, 40);
    if (ack.onlineClassLabel) target.onlineClassLabel = String(ack.onlineClassLabel).slice(0, 80);
    linkedCount++;
  }
  if (linkedCount) await chrome.storage.local.set({ scheduleClasses: classes });
  return { linkedCount };
}

// Background refresh of the links, at most once a day (they rarely change).
async function syncPooyaVirtualClasses() {
  const { pooyaCredentials, pooyaIssueAckCache } = await chrome.storage.local.get(["pooyaCredentials", "pooyaIssueAckCache"]);
  if (!pooyaCredentials) return { ok: false };
  if (pooyaIssueAckCache?.syncedAt && Date.now() - pooyaIssueAckCache.syncedAt < 24 * 3600000) return { ok: true, skipped: true };
  return withOffscreen(() => chrome.runtime.sendMessage({ target: "offscreen", action: "POOYA_VIRTUAL_OFFSCREEN" }));
}

async function scheduleClassMonitorAlarm() {
  const existing = await chrome.alarms.get(CLASS_START_MONITOR_ALARM);
  if (!existing || existing.periodInMinutes !== 1) chrome.alarms.create(CLASS_START_MONITOR_ALARM, { periodInMinutes: 1 });
}

function bgParityForDate(ref, date = new Date()) {
  if (!ref || !ref.parity || typeof StudashDate === "undefined") return null;
  const refStart = StudashDate.parseIsoDate(ref.weekStart);
  if (!refStart) return null;
  const weeks = Math.round(StudashDate.diffDays(refStart, StudashDate.startOfWeek(date)) / 7);
  if (weeks % 2 === 0) return ref.parity;
  return ref.parity === "even" ? "odd" : "even";
}

// Same rule as the dashboard: a stored "00:00" means 12:00 (noon).
function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const [hRaw, mRaw] = String(timeStr).split(":").map(Number);
  if (isNaN(hRaw)) return null;
  return (hRaw === 0 ? 12 : hRaw) * 60 + (isNaN(mRaw) ? 0 : mRaw);
}

async function saveNotifTargetUrl(notifId, targetUrl) {
  const { notifTargetUrls } = await chrome.storage.local.get("notifTargetUrls");
  const map = { ...(notifTargetUrls || {}), [notifId]: targetUrl };
  const keys = Object.keys(map);
  if (keys.length > 40) keys.slice(0, keys.length - 40).forEach((k) => delete map[k]);
  await chrome.storage.local.set({ notifTargetUrls: map });
}

async function createVirtualClassNotification(notifId, title, message, targetUrl) {
  if (targetUrl) await saveNotifTargetUrl(notifId, targetUrl).catch(() => {});
  let permissionLevel = "granted";
  try { permissionLevel = await chrome.notifications.getPermissionLevel(); } catch (e) {}
  const base = { type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"), title: `StuDash | ${title}`, message, priority: 2 };
  try {
    await chrome.notifications.create(notifId, { ...base, requireInteraction: true, buttons: [{ title: "ورود به کلاس آنلاین" }] });
    return { ok: true, notifId, permissionLevel };
  } catch (e) {
    try {
      await chrome.notifications.create(notifId, base); // platforms without buttons
      return { ok: true, notifId, permissionLevel };
    } catch (err) {
      return { ok: false, error: err.message, permissionLevel };
    }
  }
}

async function checkClassStartNotifications() {
  try {
    const data = await chrome.storage.local.get(["scheduleClasses", "weekParityRef", "virtualClassNotifyEnabled", "classNotifyLeadMinutes", "classStartNotified"]);
    if (data.virtualClassNotifyEnabled === false) return;
    const classes = Array.isArray(data.scheduleClasses) ? data.scheduleClasses : [];
    if (!classes.length) return;
    const leadMins = Number.isFinite(Number(data.classNotifyLeadMinutes)) ? Math.max(0, Math.min(30, Number(data.classNotifyLeadMinutes))) : 5;
    const now = new Date();
    const todayIdx = typeof StudashDate !== "undefined" ? StudashDate.weekdaySat(now) : (now.getDay() + 1) % 7;
    const todayIso = typeof StudashDate !== "undefined" ? StudashDate.todayIso(now) : now.toISOString().slice(0, 10);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const weekParity = bgParityForDate(data.weekParityRef, now);
    const notified = { ...(data.classStartNotified || {}) };
    let changed = false;

    for (const course of classes) {
      if (course.notifyEnabled === false) continue;
      const sessions = Array.isArray(course.sessions) && course.sessions.length
        ? course.sessions
        : (Array.isArray(course.days) ? course.days.map((d) => ({ day: Number(d), startTime: course.startTime || "08:00" })) : []);
      for (const s of sessions) {
        if (Number(s.day) !== todayIdx) continue;
        const wt = s.weekType && s.weekType !== "all" ? s.weekType : course.weekType;
        if ((wt === "odd" || wt === "even") && weekParity && weekParity !== wt) continue;
        const startMins = parseTimeToMinutes(s.startTime);
        if (startMins === null || nowMins < startMins - leadMins || nowMins > startMins + 15) continue;
        const dedupKey = `${todayIso}|${course.id}|${s.startTime}`;
        if (notified[dedupKey]) continue;
        notified[dedupKey] = Date.now();
        changed = true;

        const directUrl = httpUrl(course.onlineClassUrl);
        const targetUrl = directUrl || POOYA_ISSUE_ACK_URL;
        const title = nowMins < startMins ? `🟡 کلاس «${course.title}» به‌زودی شروع می‌شود` : `🔴 زمان کلاس «${course.title}» رسید`;
        const svc = course.onlineClassService ? ` (${course.onlineClassService})` : "";
        const inst = course.instructor ? ` · ${course.instructor}` : "";
        const message = directUrl
          ? `برای ورود به کلاس آنلاین${svc} کلیک کن · ساعت ${faNum(s.startTime)}${inst}`
          : `لینک کلاس در تأییدیه پویا · ساعت ${faNum(s.startTime)}${inst}`;
        await StudashNotifications.add({
          id: `class_${course.id}_${todayIso}_${s.startTime}`,
          type: "class", title, message, icon: "🎥", url: targetUrl,
          meta: { courseId: course.id, courseTitle: course.title, startTime: s.startTime, hasDirectLink: Boolean(directUrl) },
        }, { notify: false });
        await createVirtualClassNotification(`class_join_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title, message, targetUrl);
      }
    }
    if (changed) {
      const cutoff = Date.now() - 7 * 86400000;
      for (const [k, ts] of Object.entries(notified)) if (!ts || ts < cutoff) delete notified[k];
      await chrome.storage.local.set({ classStartNotified: notified });
    }
  } catch (e) {
    console.warn("[StuDash] class start check failed:", e);
  }
}

async function sendClassNotificationTest() {
  const { scheduleClasses } = await chrome.storage.local.get("scheduleClasses");
  const list = Array.isArray(scheduleClasses) ? scheduleClasses : [];
  const course = list.find((c) => c.notifyEnabled !== false) || list[0];
  const directUrl = httpUrl(course?.onlineClassUrl);
  const title = course ? `🔴 تست اعلان کلاس «${course.title}»` : "🔴 تست اعلان شروع کلاس آنلاین";
  const url = directUrl || POOYA_ISSUE_ACK_URL;
  const message = directUrl ? "با کلیک روی این اعلان، لینک کلاس آنلاین باز می‌شود." : "اعلان شروع کلاس آنلاین فعال است.";
  await StudashNotifications.add({ id: `class_test_${Date.now()}`, type: "class", title, message, icon: "🎥", url }, { notify: false });
  const res = await createVirtualClassNotification(`class_join_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, title, message, url);
  return { ...res, title, message, url };
}

async function handleNotificationOpen(id) {
  let url = chrome.runtime.getURL("newtab.html");
  if (id.startsWith("class_join_")) {
    const { notifTargetUrls } = await chrome.storage.local.get("notifTargetUrls");
    url = httpUrl(notifTargetUrls?.[id]) || POOYA_ISSUE_ACK_URL;
  } else if (id.startsWith("vu|")) {
    const target = id.split("|")[1];
    if (target !== "dashboard") url = target;
  } else if (id.startsWith("grade_")) {
    url = POOYA_GRADEBOOK_URL;
  }
  chrome.tabs.create({ url });
  chrome.notifications.clear(id);
}

chrome.notifications.onClicked.addListener((id) => { handleNotificationOpen(id); });
chrome.notifications.onButtonClicked.addListener((id) => { handleNotificationOpen(id); });

// ---------- wiring ----------
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.vuData) {
    refreshVuBadge(changes.vuData.newValue || null);
    processVuNotifications(changes.vuData.newValue, changes.vuData.oldValue);
  }
  if (changes.vuSettings) scheduleVuAlarm();
  if (changes.pooyaCredentials) schedulePooyaGradeAlarm().catch(console.warn);
  if (changes.vuCredentials && !changes.vuCredentials.newValue) {
    chrome.alarms.clear(VU_SYNC_ALARM);
    vuPendingCount = 0;
    refreshVuBadge(null);
  }
  if (changes.focusTimerState) {
    const s = changes.focusTimerState.newValue;
    if (s && !s.isRunning && !s.isPaused) applyVuBadge();
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === VU_SYNC_ALARM) runVuSync();
  if (alarm.name === POOYA_GRADE_ALARM) {
    syncPooyaGradebook().catch(console.warn)
      .finally(() => syncPooyaAbsences().catch(console.warn))
      .finally(() => syncPooyaAnnouncements().catch(console.warn));
    // IssueAck links sync only on import, the «لینک کلاس‌ها» button or a visit to that
    // page, not unattended, until the page markup has been checked on the real site.
  }
  if (alarm.name === CLASS_START_MONITOR_ALARM) checkClassStartNotifications();
  if (alarm.name === FOOD_REMINDER_ALARM) checkWeeklyFoodReminder();
  if (alarm.name === WEATHER_ADVISOR_ALARM) checkWeatherAdvisorNotifications();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target === "offscreen") return false;
  switch (message.action) {
    case "POOYA_SYNC_ABSENCES":
      if (sender.tab && sender.url !== chrome.runtime.getURL("newtab.html")) return false;
      syncPooyaAbsences().then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    case "POOYA_SYNC_NOW":
      // Popup / dashboard "sync Pooya" button: grades, absences and announcements.
      if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
      Promise.allSettled([syncPooyaGradebook(), syncPooyaAbsences(), syncPooyaAnnouncements()])
        .then(() => sendResponse({ ok: true }));
      return true;
    case "POOYA_GRADES_SCRAPED":
      if (sender.url?.split(/[?#]/)[0] !== POOYA_GRADEBOOK_URL) return false;
      queuePooyaGradeCheck(() => handlePooyaGradesScraped(message.items))
        .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
      return true;

    case "POOYA_ISSUE_ACK_SCRAPED":
      if (!sender.url?.startsWith("https://pooya.um.ac.ir/")) return false;
      handlePooyaIssueAckScraped(message.items)
        .then((res) => sendResponse({ ok: true, ...res }), () => sendResponse({ ok: false }));
      return true;
    case "TRIGGER_CLASS_NOTIF_TEST":
      if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
      sendClassNotificationTest().then(sendResponse, (e) => sendResponse({ ok: false, error: e.message }));
      return true;

    case "TRIGGER_FOOD_REMINDER_TEST":
      if (typeof StudashNotifications !== "undefined") {
        StudashNotifications.add({
          type: "food",
          title: "یادآوری رزرو غذای سلف دانشگاه 🍱",
          message: "رزرو غذای هفته آینده فراموش نشود! مهلت رزرو غذای دانشجویی در حال اتمام است.",
          icon: "🍱",
          url: "https://pooya.um.ac.ir",
        }).then(() => sendResponse({ ok: true }));
      } else {
        sendResponse({ ok: false });
      }
      return true;

    case "VU_SYNC":
      runVuSync(Boolean(message.force)).then(sendResponse);
      return true;
    case "VU_ASSIGN_ACTIVITY":
      // A vu.um.ac.ir assignment page loaded (Moodle redirects there after a submit,
      // remove or save), so refresh soon instead of waiting for the 30-minute alarm.
      if (sender.url && sender.url.startsWith("https://vu.um.ac.ir/")) queueVuActivitySync();
      return false;
    case "VU_STORAGE": {
      // Storage proxy for the offscreen document (it has no chrome.storage).
      if (!sender.url || !sender.url.startsWith(`chrome-extension://${chrome.runtime.id}/`)) return false;
      const area = chrome.storage.local;
      const op = message.op === "set" ? area.set(message.items) : message.op === "remove" ? area.remove(message.keys) : area.get(message.keys);
      op.then((r) => sendResponse(r || {})).catch(() => sendResponse({}));
      return true;
    }
    case "VU_CONNECTED":
      scheduleVuAlarm();
      return false;
    case "VU_DISCONNECT":
      chrome.alarms.clear(VU_SYNC_ALARM);
      vuPendingCount = 0;
      applyVuBadge();
      return false;
    default:
      return false;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  installVuHeaderRules();
  scheduleVuAlarm();
  schedulePooyaGradeAlarm().catch(console.warn);
  scheduleFoodReminderAlarm();
  checkWeeklyFoodReminder();
  scheduleWeatherAdvisorAlarm();
  checkWeatherAdvisorNotifications();
  scheduleClassMonitorAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  // A sync that died with the previous browser session must not block new ones.
  await chrome.storage.local.remove("vuSyncLock");
  scheduleVuAlarm();
  schedulePooyaGradeAlarm().catch(console.warn);
  scheduleFoodReminderAlarm();
  checkWeeklyFoodReminder();
  scheduleWeatherAdvisorAlarm();
  checkWeatherAdvisorNotifications();
  scheduleClassMonitorAlarm();
  runVuSync();
});

// Session rules don't survive a browser restart, and the worker can be restarted any time.
schedulePooyaGradeAlarm().catch(console.warn);
installVuHeaderRules();
scheduleFoodReminderAlarm();
checkWeeklyFoodReminder();
scheduleWeatherAdvisorAlarm();
checkWeatherAdvisorNotifications();
refreshVuBadge();
scheduleClassMonitorAlarm();
