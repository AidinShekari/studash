// Online-class features ported from the Online Edition: IssueAck matching and the live-class window.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadPooya() {
  const context = vm.createContext({ chrome: { storage: { local: {} } }, console, URL, TextDecoder });
  context.self = context;
  for (const file of ["../jalali.js", "../vu-client.js", "../pooya-gradebook.js", "../pooya-client.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve(file), "utf8"), context);
  }
  return context.Pooya;
}
const Pooya = loadPooya();

test("only «انتخاب» counts as a selected registration", () => {
  assert.equal(Pooya.isSelectedRegistrationStatus("انتخاب"), true);
  assert.equal(Pooya.isSelectedRegistrationStatus(" (انتخاب) "), true);
  assert.equal(Pooya.isSelectedRegistrationStatus("حذف"), false);
  assert.equal(Pooya.isSelectedRegistrationStatus("انتخاب - حذف شده"), false);
  assert.equal(Pooya.isSelectedRegistrationStatus(""), false);
});

test("IssueAck rows match courses by code-group first, then by title", () => {
  const courses = [
    { id: "a", title: "ساختمان داده", pooyaKey: "30111222-2" },
    { id: "b", title: "ساختمان داده", pooyaKey: "30111222-1" },
    { id: "c", title: "ریاضی عمومی ۲", instructor: "استاد نمونه" },
  ];
  assert.equal(Pooya.matchCourseToIssueAck(courses, { code: "30111222", group: "01", title: "x" }).id, "b");
  assert.equal(Pooya.matchCourseToIssueAck(courses, { code: "", group: "", title: "ریاضی عمومی 2" }).id, "c");
  assert.equal(Pooya.matchCourseToIssueAck(courses, { code: "", title: "زبان" }), null);
});

test("merging links only touches selected courses with a link", () => {
  const classes = [{ id: "a", title: "ساختمان داده", pooyaKey: "30111222-1" }, { id: "b", title: "فیزیک" }];
  const { classes: out, linkedCount, selectedCount } = Pooya.mergeVirtualLinksIntoClasses(classes, [
    { title: "ساختمان داده", code: "30111222", group: "1", status: "انتخاب", onlineClassUrl: "https://webinar.um.ac.ir/x", onlineClassService: "وبینار" },
    { title: "فیزیک", status: "حذف", onlineClassUrl: "https://didar.um.ac.ir/y" },
  ]);
  assert.deepEqual([linkedCount, selectedCount], [1, 1]);
  assert.equal(out[0].onlineClassUrl, "https://webinar.um.ac.ir/x");
  assert.equal(out[1].onlineClassUrl, undefined);
  assert.equal(classes[0].onlineClassUrl, undefined, "input is not mutated");
});

test("live-class window: live now, soon within the lead time, muted courses ignored", () => {
  const source = fs.readFileSync(require.resolve("../app.js"), "utf8");
  const start = source.indexOf("function getLiveClassAlertState(");
  const end = source.indexOf("const POOYA_ISSUE_ACK_URL", start);
  const context = vm.createContext({ classNotifyLeadMinutes: 10, sessions: [], nowFrac: 9 });
  vm.runInContext(`var getTodayClassState = () => ({ sessions, nowFrac });\n${source.slice(start, end)}`, context);
  const s = (id, start, end, extra = {}) => ({ key: id, course: { id, notifyEnabled: true, ...extra }, start, end });
  const check = (sessions, nowFrac) => {
    context.sessions = sessions;
    context.nowFrac = nowFrac;
    return vm.runInContext("getLiveClassAlertState()", context);
  };
  let r = check([s("a", 8, 10)], 9);
  assert.deepEqual([r.entry.key, r.isLive, r.minsDiff], ["a", true, 60]);
  r = check([s("a", 10, 12)], 9 + 52 / 60);
  assert.deepEqual([r.isLive, r.minsDiff], [false, 8]);
  assert.equal(check([s("a", 10, 12)], 9.5), null, "30 minutes away is outside a 10-minute lead");
  assert.equal(check([s("a", 8, 10, { notifyEnabled: false })], 9), null);
});
