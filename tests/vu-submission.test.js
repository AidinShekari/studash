const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadVU() {
  const context = vm.createContext({ chrome: { storage: { local: {} } }, console, URL, TextDecoder });
  context.self = context;
  vm.runInContext(fs.readFileSync(require.resolve("../vu-client.js"), "utf8"), context);
  return context.VU._internal;
}

// Minimal stand-in for a table cell: only what classifySubmission reads.
const cell = (text, classes = [], inner = null) => ({
  textContent: text,
  classList: { contains: (c) => classes.includes(c) },
  querySelector: () => inner,
});

const { classifySubmission } = loadVU();

test("submitted only on Moodle's class or an exact submitted phrase", () => {
  assert.equal(classifySubmission(cell("", ["submissionstatussubmitted"])), "submitted");
  assert.equal(classifySubmission(cell("x", [], { classList: { contains: (c) => c === "submissionstatussubmitted" } })), "submitted");
  assert.equal(classifySubmission(cell("ارسال شده برای نمره‌دهی")), "submitted");
  assert.equal(classifySubmission(cell("Submitted for grading")), "submitted");
  // Exact strings from vu.um.ac.ir's mod/assign/index.php (Dec 2026)
  assert.equal(classifySubmission(cell("برای تصحیح تحویل داده شده است")), "submitted");
  assert.equal(classifySubmission(cell("No submission")), "new");
  assert.equal(classifySubmission(cell("No submissions have been made yet")), "new");
});

test("phrases that contain «ارسال» but mean not submitted", () => {
  for (const text of [
    "عدم ارسال",
    "شما هنوز ارسال نکرده‌اید",
    "ارسال نشد",
    "ارسال جدید",
    "New submission",
    "No submission",
    "هیچ تلاشی",
    "پیش‌نویس (ارسال نشده)",
  ]) {
    assert.notEqual(classifySubmission(cell(text)), "submitted", text);
  }
  assert.equal(classifySubmission(cell("پیش‌نویس (ارسال نشده)")), "draft");
});

test("ambiguous text is unknown so the assignment page is checked", () => {
  assert.equal(classifySubmission(cell("ارسال تکلیف")), "unknown");
  assert.equal(classifySubmission(cell("مشاهده ارسال")), "unknown");
  assert.equal(classifySubmission(cell("-")), "unknown");
  assert.equal(classifySubmission(null), "unknown");
});
