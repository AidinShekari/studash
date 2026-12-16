const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
require("../pooya-gradebook.js");

test("gradebook parser distinguishes the score, maximum and feedback", () => {
  const row = (values, tagName) => ({ cells: values.map(textContent => ({ tagName, textContent })) });
  const table = { rows: [
    row(["نام درس", "عنوان", "بارم", "نمره کسب‌شده", "بازخورد"], "TH"),
    row(["ریاضی", "تمرین یک", "٢٠", "۰", "ندارد"], "TD"),
    row(["ریاضی", "آزمون", "۲۰", "۱۷٫۵ / ۲۰", "تصحیح شد"], "TD"),
  ] };
  const [first, second] = StudashPooyaGradebook.parse({ querySelectorAll: () => [table] });
  assert.deepEqual([first.grade, first.maxGrade, first.feedback], ["0", "20", ""]);
  assert.deepEqual([second.grade, second.maxGrade, second.feedback], ["17.5", "20", "تصحیح شد"]);
});

test("the first scan seeds silently, subsequent changes notify once", async () => {
  const source = fs.readFileSync(require.resolve("../background.js"), "utf8");
  const start = source.indexOf("async function handlePooyaGradesScraped(");
  const end = source.indexOf("chrome.notifications.onClicked", start);
  const store = {};
  const alerts = [];
  const context = vm.createContext({
    chrome: { storage: { local: { get: async () => store, set: async data => Object.assign(store, data) } } },
    StudashNotifications: { add: async item => alerts.push(item) },
    POOYA_GRADEBOOK_URL: "https://pooya.um.ac.ir/educ/stu_portal/GradeItems.php",
  });
  vm.runInContext(source.slice(start, end), context);
  const first = { id: "math", title: "آزمون", course: "ریاضی", grade: null, feedback: "" };
  const scan = item => context.handlePooyaGradesScraped([item]);
  await scan(first);
  assert.equal(alerts.length, 0);
  await scan({ ...first, grade: "0" });
  await scan({ ...first, grade: "0.00" });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].title, /ثبت نمره جدید/);
  await scan({ ...first, grade: "0", feedback: "بازبینی شد" });
  assert.equal(alerts.length, 2);
  assert.match(alerts[1].title, /بازخورد جدید/);
  await scan({ ...first, id: "new-item" });
  assert.match(alerts[2].title, /مورد جدید/);
});

test("attendance totals prefer an exact course and group match and preserve explicit zero", () => {
  const context = vm.createContext({
    VU: { _internal: { normalizeFa: String, cleanText: value => String(value || "").trim(), toEnglishDigits: value => value.replace(/[۰-۹]/g, n => "۰۱۲۳۴۵۶۷۸۹".indexOf(n)) } },
  });
  context.self = context;
  vm.runInContext(fs.readFileSync(require.resolve("../pooya-client.js"), "utf8"), context);
  const row = values => ({ cells: values.map(textContent => ({ textContent })) });
  const report = context.Pooya.parseAbsenceReport({ querySelectorAll: () => [{ rows: [
    row(["نام درس", "کد درس", "گروه", "تعداد غیبت"]),
    row(["ریاضی", "۱۲۳", "۱", "۰"]),
    row(["ریاضی", "۱۲۳", "۲", "۳"]),
  ] }] });
  assert.equal(context.Pooya.reportedAbsences({ title: "ریاضی", pooyaKey: "123-1" }, report), 0);
  assert.equal(context.Pooya.reportedAbsences({ title: "ریاضی", pooyaKey: "123-2" }, report), 3);
  assert.equal(context.Pooya.reportedAbsences({ title: "ریاضی" }, report), null);
});
