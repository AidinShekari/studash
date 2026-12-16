// Pooya announcements (SPuyaLeft.php script arrays) and the bell feed (notification.php?action=getall).
// Fixtures follow the real markup seen on pooya.um.ac.ir in Dec 2026, with made-up text.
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

// Pooya escapes apostrophes as \' inside the array literal, which isn't valid JSON on its own.
const item = (body) => JSON.stringify(body).replace(/'/g, "\\'");
const LEFT_FRAME = `
<script>
var pausecontent2 = [ ${[
  item('<div class="news"><a href="../framework/GetMessageFile.php?MsgID=4512" target="_blank">برنامه امتحانات پایان ترم<span class="date">تاریخ ایجاد: 1405/09/10</span></a><div class="icons"><i class="trash"></i></div></div>'),
  item('<div class="news"><a href="https://www.um.ac.ir/news/1" target="_blank">همایش سالانه دانشگاه<span>تاریخ ایجاد: ۱۴۰۵/۰۹/۰۸</span></a></div>'),
  item("<div><font color=red>تعطیلی کلاس'ها در روز پنجشنبه</font><span>تاریخ ایجاد: 1405/09/12</span></div>"),
].join(",\n")} ];
var pausecontent3 = [ ${item('<div><font>دانشجوی محترم برای شما در درس 30111222 غیبت برای جلسه روز 1405/08/20 ثبت شده است</font></div>')} ];
</script>`;

test("reads news and personal notices from the left frame", () => {
  const items = Pooya.parseAnnouncements(LEFT_FRAME, "https://pooya.um.ac.ir/gateway/SPuyaLeft.php");
  assert.equal(items.length, 4);
  const notice = items[0];
  assert.equal(notice.kind, "notice");
  assert.match(notice.title, /غیبت برای جلسه روز 1405\/08\/20/);
  const [exam, conf, closed] = items.slice(1);
  assert.deepEqual([exam.id, exam.kind, exam.date, exam.title], ["m4512", "news", "1405/09/10", "برنامه امتحانات پایان ترم"]);
  assert.equal(exam.url, "https://pooya.um.ac.ir/framework/GetMessageFile.php?MsgID=4512");
  assert.equal(conf.url, "https://www.um.ac.ir/news/1");
  assert.equal(conf.date, "1405/09/08");
  assert.equal(closed.title, "تعطیلی کلاس'ها در روز پنجشنبه");
  assert.equal(closed.url, "https://pooya.um.ac.ir/");
});

test("announcement ids are stable between syncs", () => {
  const a = Pooya.parseAnnouncements(LEFT_FRAME).map((x) => x.id);
  const b = Pooya.parseAnnouncements(LEFT_FRAME).map((x) => x.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});

test("pages without the arrays yield nothing", () => {
  assert.deepEqual(Array.from(Pooya.parseAnnouncements("<html><body>ورود</body></html>")), []);
  assert.deepEqual(Array.from(Pooya.parseAnnouncements("var pausecontent2 = [ broken ];")), []);
});

test("bell feed: maps fields, keeps the seen flag, drops javascript links", () => {
  const feed = JSON.stringify([
    { id: 17, text: "نمره درس <b>ریاضی</b> ثبت شد", date: "1405/09/15", link: "/educ/stu_portal/GradeItems.php", onClickLink: "", isSeen: "0" },
    { id: 18, text: "پیام جدید", date: "1405/09/16", link: "javascript:void(0)", onClickLink: "", isSeen: "1" },
    { id: 19, text: "", message: "" },
  ]);
  const items = Pooya.parseNotificationFeed(feed);
  assert.equal(items.length, 2);
  assert.deepEqual([items[0].id, items[0].title, items[0].seen], ["f17", "نمره درس ریاضی ثبت شد", false]);
  assert.equal(items[0].url, "https://pooya.um.ac.ir/educ/stu_portal/GradeItems.php");
  assert.deepEqual([items[1].url, items[1].seen], ["https://pooya.um.ac.ir/", true]);
  assert.deepEqual(Array.from(Pooya.parseNotificationFeed("[]")), []);
  assert.equal(Pooya.parseNotificationFeed("<html>"), null);
});

test("sync: an empty run doesn't seed, the first real run seeds silently, later runs notify (capped)", async () => {
  const source = fs.readFileSync(require.resolve("../background.js"), "utf8");
  const start = source.indexOf("async function syncPooyaAnnouncements(");
  const end = source.indexOf("chrome.notifications.onClicked", start);
  const store = { pooyaCredentials: { connectedAt: 1 } };
  const alerts = [];
  let reply;
  const context = vm.createContext({
    chrome: { storage: { local: {
      get: async (key) => ({ [key]: store[key] }),
      set: async (data) => Object.assign(store, data),
      remove: async () => {},
    } }, runtime: { sendMessage: async () => reply } },
    withOffscreen: (task) => task(),
    StudashNotifications: { add: async (item) => alerts.push(item) },
  });
  vm.runInContext(source.slice(start, end), context);
  const run = () => vm.runInContext("syncPooyaAnnouncements()", context);
  const items = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `m${from + i}`, kind: "news", title: `خبر ${from + i}`, date: "1405/09/01" }));

  reply = { ok: true, items: [] };
  await run();
  assert.equal(store.pooyaAnnouncementsSeenV2, undefined);
  reply = { ok: true, items: items(20) };
  await run();
  assert.equal(alerts.length, 0);
  reply = { ok: true, items: [...items(20), ...items(8, 100), { id: "f9", kind: "notification", title: "دیده شده", seen: true }] };
  await run();
  assert.equal(alerts.length, 5);
  assert.equal(alerts[0].id, "pooya_msg_m100");
  await run();
  assert.equal(alerts.length, 5);
});
