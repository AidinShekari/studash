// Pooya page parsers that need a real DOM. Markup mirrors pooya.um.ac.ir (Dec 2026); names are made up.
const results = [];
function eq(actual, expected) { if (actual !== expected) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); }
async function test(name, run) { try { await run(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: e.message }); } }
const doc = html => new DOMParser().parseFromString(html, "text/html");

const tooltip = (count, dates) => `<span class="tooltip">${count}<div class="tooltiptext"><table><tbody>
  <tr><th>تاریخ تشکیل کلاس</th><th>ساعت شروع</th><th>نوع جلسه</th></tr>
  ${dates.map(d => `<tr><td>${d}</td><td>14</td><td>عادی</td></tr>`).join("")}
</tbody></table></div></span>`;
const ABS_REPORT = `<html><body><table><tr><td>
  <div>گزارش حضور و غیاب ثبت شده در سال 1405 نیمسال 1</div>
  <table>
    <tr><th>ردیف</th><th>درس</th><th>کد درس</th><th>گروه</th><th>استاد</th><th>تعداد جلسات تشکیل شده</th><th>تعداد جلسات غیبت</th></tr>
    <tr><td>1</td><td>مبانی برنامه نویسی</td><td>30111222</td><td>1</td><td>استاد نمونه</td><td>3</td><td>${tooltip(1, ["1405/08/20"])}</td></tr>
    <tr><td>2</td><td>ریاضی عمومی ۲</td><td>۲۲۱۰۰۰۱۲</td><td>۳</td><td>استاد دیگر</td><td>8</td><td>${tooltip(2, ["1405/8/3", "1405/09/01"])}</td></tr>
    <tr><td>3</td><td>زبان فارسی</td><td>22100099</td><td>2</td><td>استاد سوم</td><td>6</td><td>${tooltip(0, [])}</td></tr>
  </table>
</td></tr></table></body></html>`;

const GRADE_ITEMS = `<html><body><table><tr><td><table>
  <tr><th>اولویت</th><th>درس</th><th>استاد</th><th>عنوان</th><th>دسته</th><th>بارم</th><th>مهلت</th><th>تکلیف</th><th>توضیح استاد</th><th>نمره</th></tr>
  <tr><td>1</td><td>مبانی برنامه نویسی</td><td>استاد نمونه</td><td>تمرین اول</td><td>تمرین</td><td>5</td><td>1405/08/25</td><td></td><td>خوب بود</td><td>4.50</td></tr>
  <tr><td>2</td><td>مبانی برنامه نویسی</td><td>استاد نمونه</td><td>کوئیز</td><td>آزمون</td><td>2</td><td></td><td></td><td>-</td><td></td></tr>
</table></td></tr></table></body></html>`;


const ISSUE_ACK = `<html><body><script>function ShowCourseSyllabus(a,b){}</script><table><tr><td><table>
  <tr><th>ردیف</th><th>کد درس</th><th>گروه</th><th>نام درس</th><th>واحد</th><th>استاد</th><th>وضعیت</th><th>نحوه ارائه</th></tr>
  <tr><td>1</td><td>30111222</td><td>1</td><td>ساختمان داده</td><td>3</td><td>استاد نمونه</td><td>انتخاب</td><td><a href="https://webinar.um.ac.ir/room/123">ورود به وبینار</a></td></tr>
  <tr><td>2</td><td>30111333</td><td>2</td><td>فیزیک ۱</td><td>3</td><td>استاد دیگر</td><td>حذف</td><td><a href="https://didar.um.ac.ir/r/9">دیدار</a></td></tr>
  <tr><td>3</td><td>30111444</td><td>1</td><td>زبان</td><td>2</td><td>استاد سوم</td><td>انتخاب</td><td><a href="javascript:alert(1)">x</a></td></tr>
</table></td></tr></table></body></html>`;

(async () => {
  await test("absence report: summary counts, code-group keys, tooltip dates", () => {
    const rows = Pooya.parseAbsenceReport(doc(ABS_REPORT));
    eq(rows.length, 3);
    eq(rows[0].key, "30111222-1"); eq(rows[0].count, 1); eq(rows[0].dates.join(","), "1405/08/20");
    eq(rows[1].key, "22100012-3"); eq(rows[1].count, 2); eq(rows[1].dates.join(","), "1405/08/03,1405/09/01");
    eq(rows[2].count, 0); eq(rows[2].dates, undefined);
  });
  await test("absence report matches imported courses by code-group", () => {
    const rows = Pooya.parseAbsenceReport(doc(ABS_REPORT));
    eq(Pooya.reportedAbsences({ pooyaKey: "22100012-3", title: "ریاضی" }, rows), 2);
  });
  await test("gradebook: real GradeItems header, grade and teacher feedback", () => {
    const items = StudashPooyaGradebook.parse(doc(GRADE_ITEMS));
    eq(items.length, 2);
    eq(items[0].course, "مبانی برنامه نویسی"); eq(items[0].title, "تمرین اول");
    eq(items[0].grade, "4.5"); eq(items[0].maxGrade, "5"); eq(items[0].feedback, "خوب بود");
    eq(items[1].grade, null); eq(items[1].feedback, "");
  });
  await test("IssueAck: only «انتخاب» rows, direct webinar link, no javascript: links", () => {
    const rows = Pooya.parseIssueAck(doc(ISSUE_ACK), "https://pooya.um.ac.ir/educ/educfac/IssueAck.php");
    eq(rows.length, 2);
    eq(rows[0].pooyaKey, "30111222-1");
    eq(rows[0].candidates.directCandidates[0].url, "https://webinar.um.ac.ir/room/123");
    eq(rows[1].title, "زبان");
    eq(rows[1].candidates.directCandidates.length, 0);
  });
  const out = document.createElement("pre"); out.id = "results"; out.textContent = JSON.stringify(results); document.body.append(out);
})().catch(e => { const out = document.createElement("pre"); out.id = "results"; out.textContent = JSON.stringify([{ name: "setup", ok: false, error: e.stack }]); document.body.append(out); });
