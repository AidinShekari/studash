// Add Solar Linear icons to icons/solar-data.js (idempotent).
// Usage: node scripts/add-solar-icons.mjs [name ...]   (names without the "-linear" suffix)
// Source: @iconify-json/solar 1.2.14 (CC BY 4.0, see icons/solar-LICENSE.md).
import { readFileSync, writeFileSync } from "node:fs";

const DEFAULT = ["add", "close", "add-circle", "widget", "menu-dots", "maximize-square-minimalistic"];
const names = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;

const set = JSON.parse(readFileSync("node_modules/@iconify-json/solar/icons.json", "utf8"));
const file = "icons/solar-data.js";
let src = readFileSync(file, "utf8");
const marker = "  icons: {\n";
if (!src.includes(marker)) throw new Error("unexpected solar-data.js layout");

let added = 0;
for (const name of names) {
  if (src.includes(`\n  ${JSON.stringify(name)}:`)) continue;
  const icon = set.icons[`${name}-linear`];
  if (!icon) throw new Error(`Solar has no "${name}-linear"`);
  if ((icon.width || set.width || 24) !== 24) throw new Error(`${name}: not a 24px icon`);
  src = src.replace(marker, `${marker}  ${JSON.stringify(name)}: ${JSON.stringify(icon.body)},\n`);
  added++;
}
writeFileSync(file, src);
console.log(`solar: ${added} icon(s) added`);
