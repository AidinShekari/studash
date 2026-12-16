const test = require("node:test");
const assert = require("node:assert/strict");

require("../icons/brand-data.js");
require("../brand-icons.js");
const B = globalThis.StudashBrands;

test("brand matching picks the most specific host and path", () => {
  const cases = {
    "https://web.telegram.org/k/": "telegram",
    "t.me/somechannel": "telegram",
    "https://twitter.com/home": "x",
    "https://web.bale.ai/chat": "bale",
    "https://vu.um.ac.ir/my/": "fumvu",
    "https://pooya.um.ac.ir/": "fumpooya",
    "https://www.um.ac.ir": "fum",
    "https://scholar.google.com/": "gscholar",
    "https://docs.google.com/spreadsheets/d/1": "gsheets",
    "https://www.google.com/search?q=1": "google",
    "https://gemini.google.com/app": "gemini",
    "https://chatgpt.com/": "chatgpt",
    "https://music.youtube.com": "youtubemusic",
    "https://github.com/copilot": "copilot",
    "https://github.com/user/repo": "github",
  };
  for (const [url, id] of Object.entries(cases)) assert.equal(B.match(url), id, url);
});

test("unknown or invalid URLs do not match", () => {
  assert.equal(B.match("https://example.com"), null);
  assert.equal(B.match("notgoogle.com"), null);
  assert.equal(B.match(""), null);
  assert.equal(B.match(null), null);
});

test("every catalog entry renders an icon; unknown sites get a monogram", () => {
  for (const group of B.CATALOG) for (const id of group.items) assert.ok(B.icon(id).includes("sd-brand"), id);
  const mono = B.siteIcon({ title: "<b>Example</b>", url: "https://example.com" });
  assert.ok(mono.includes("sd-brand--mono"));
  assert.ok(!mono.includes("<b>"), "title is escaped");
});
