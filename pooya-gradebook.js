// Shared parser for the visible Pooya gradebook and background synchronization.
(function (root) {
  const normalize = value => String(value || "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ").trim();
  const digits = value => value.replace(/[۰-۹٠-٩]/g, digit =>
    String(digit.charCodeAt(0) - (digit <= "٩" ? 0x660 : 0x6f0)));
  const placeholder = /^(?:[-—–]+|ندارد)?$/;

  function parse(doc) {
    for (const table of doc.querySelectorAll("table")) {
      const rows = Array.from(table.rows);
      for (const [index, row] of rows.entries()) {
        const headers = Array.from(row.cells, cell => normalize(cell.textContent));
        const column = pattern => headers.findIndex(label => pattern.test(label));
        const courseCol = column(/^(?:(?:نام|عنوان)\s*)?درس(?:\s*[/–-]\s*گروه)?$/);
        const titleCol = headers.findIndex((label, i) => i !== courseCol && /عنوان|نام فعالیت/.test(label));
        const gradeCol = column(/^نمره(?:\s*(?:کسب[‌ ]شده|ثبت[‌ ]شده|دانشجو|اخذ[‌ ]شده))?$/);
        if (courseCol < 0 || titleCol < 0 || courseCol === titleCol || gradeCol < 0) continue;
        const categoryCol = column(/دسته|نوع فعالیت/);
        const maxCol = column(/بارم|حداکثر نمره|نمره کل/);
        const feedbackCol = column(/بازخورد|توضیح|نظر استاد/);
        const items = [];
        for (const entry of rows.slice(index + 1)) {
          const cell = col => normalize(entry.cells[col]?.textContent);
          if (entry.cells.length < headers.length || entry.cells[gradeCol]?.tagName !== "TD") continue;
          const course = cell(courseCol);
          const title = cell(titleCol);
          const category = cell(categoryCol);
          if (!course || !title || (course === headers[courseCol] && title === headers[titleCol])) continue;
          const rawGrade = digits(cell(gradeCol)).replace(/[٫،]/g, ".");
          const score = /^(\d+(?:\.\d+)?)(?:\s*[/⁄]\s*\d+(?:\.\d+)?)?$/.exec(rawGrade);
          const grade = score ? String(Number(score[1])) : null;
          const rawFeedback = cell(feedbackCol);
          const item = {
            id: `${course}_${title}_${category}`.replace(/[\s\-_.]+/g, "_"),
            course, title, category, grade, maxGrade: digits(cell(maxCol)),
          };
          if (feedbackCol >= 0) item.feedback = placeholder.test(rawFeedback) ? "" : rawFeedback;
          items.push(item);
        }
        if (items.length) return items;
      }
    }
    return [];
  }

  root.StudashPooyaGradebook = { parse };
})(globalThis);
