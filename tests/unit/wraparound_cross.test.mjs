// Wraparound (sh=corner) cross-framed side section. Run: node tests/unit/build.cjs && node tests/unit/wraparound_cross.test.mjs
import { calculateDeck, deckShape } from "/tmp/decktest/deck.mjs";
import { buildDrawing, footingPoints, legendEntries } from "/tmp/decktest/diagram.mjs";

let pass = 0, fail = 0;
const t = (name, ok, info = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : info); };
const C = new Proxy({}, { get: () => "#000" });
const base = { widthIn: 192, depthIn: 144, heightIn: 48, joistSpacing: 16, joistSize: "2x10", boardType: "composite", railing: "wood", footing: "concrete", stairSide: "front", stairPos: "center", stairWidth: 48, attached: true, shape: "corner", wingPos: "side-right", wingWidthIn: 96, wingDepthIn: 120, landings: { top: null, mid: null, bottom: null } };
const item = (p, re) => p.materials.flatMap((g) => g.items ?? [g]).filter((it) => re.test(it.key) || re.test(it.name));
const allItems = (p) => p.groups.flatMap((g) => g.items);

for (const wingPos of ["side-right", "side-left"]) {
  const tag = wingPos;
  const i = { ...base, wingPos };
  const p = calculateDeck(i);
  const side = p.frames.find((f) => f.s.name === "wing");
  const main = p.frames.find((f) => f.s.name === "main");
  t(`${tag}: side frame cross`, side.cross === true);
  t(`${tag}: side ledgerIn = wd`, side.s.ledgerIn === 120);
  // Joists left-right: in real coords, frameToReal(f, x, ts.y) and (x, ts.y+ts.d) share y.
  t(`${tag}: side ts covers depth`, side.ts.w === 120 + 144 && side.ts.d === 96, JSON.stringify(side.ts));
  // Side beam runs front-back near the outer edge
  const outerX = wingPos === "side-right" ? 192 + 96 : 0;
  const postsX = [...new Set(side.posts.map((q) => Math.round(q.x)))];
  t(`${tag}: side posts on one front-back line`, postsX.length === 1, JSON.stringify(postsX));
  t(`${tag}: side beam near outer edge`, Math.abs(postsX[0] - outerX) <= 30 && Math.abs(postsX[0] - outerX) > 0, `${postsX} vs ${outerX}`);
  const ys = side.posts.map((q) => q.y).sort((a, b) => a - b);
  t(`${tag}: side posts span 0..264`, Math.abs(ys[0]) < 1 && Math.abs(ys[ys.length - 1] - 264) < 1, JSON.stringify(ys));
  t(`${tag}: main joists front-back`, !main.cross && main.ts.y === 120);
  // Warnings
  const w = p.warnings.join(" | ");
  t(`${tag}: wraparound warning`, /Wraparound: side-section joists run perpendicular to the house side wall/.test(w) && /doubled end joist/.test(w), w);
  // Footings within outline bbox
  const fp = footingPoints(p);
  const sideF = fp.filter((q) => (wingPos === "side-right" ? q.x > 192 : q.x < 96));
  t(`${tag}: side footings on beam`, sideF.length > 0 && sideF.every((q) => Math.abs(q.x - postsX[0]) < 1), JSON.stringify(sideF));
  t(`${tag}: no footing inside house`, !fp.some((q) => q.y < 119 && (wingPos === "side-right" ? q.x < 191 : q.x > 97)), JSON.stringify(fp));
  for (const layer of ["framing", "decking", "footing", "drainage"]) {
    let ok = true;
    try { buildDrawing({ ...p, input: { ...p.input, rainEscape: true } }, layer, C); legendEntries(p, layer, C); } catch (e) { ok = false; console.log(e); }
    t(`${tag}: ${layer} renders`, ok);
  }
  // Composite: breakers = 1 divider at seam only (main 16' field < 20')
  const br = p.composite?.breakers ?? [];
  const seamX = wingPos === "side-right" ? 192 : 96 - 5.5;
  t(`${tag}: composite divider at seam only`, br.length >= 1 && br.every((b) => Math.abs(b.x - seamX) < 1), JSON.stringify(br.map((b) => [b.x, b.y, b.d])));
  // Composite boards max 20': side-section column boards (front-back, wd + D long) must be split by a breaker
  const longCols = p.rowLines.filter((r) => r.vertical && r.x1 - r.x0 > 240.5);
  t(`${tag}: side column boards <= 20'`, longCols.length === 0, `${longCols.length} columns up to ${Math.max(0, ...longCols.map((r) => r.x1 - r.x0)).toFixed(1)}"`);
  t(`${tag}: no misleading '0 breaker line(s)' warning`, !p.warnings.some((x) => /Field over 20': 0 breaker/.test(x)), p.warnings.join(" | "));
  console.log(`  ${tag} materials:`);
  for (const it of allItems(p)) if (/ledger|lag|hanger|joist|beam|rim|post|break|divid/i.test(it.name + it.key)) console.log(`    ${it.key}: ${it.name} | ${it.spec} | ${it.qty}`);
}
// Ledger pieces & lags
{
  const p = calculateDeck(base);
  const its = allItems(p);
  const led = its.filter((x) => /ledger/i.test(x.name) && !/lag|bolt|flash/i.test(x.name));
  console.log("  ledger items:", JSON.stringify(led));
  const lags = its.filter((x) => /lag/i.test(x.name + x.spec));
  console.log("  lag items:", JSON.stringify(lags));
  t("ledger lags total 40", lags.some((x) => x.qty === 40), JSON.stringify(lags.map((x) => x.qty)));
  t("joist hangers present", its.some((x) => /hanger/i.test(x.name)));
}
// RainEscape on wraparound
{
  const p = calculateDeck({ ...base, rainEscape: true });
  const d = buildDrawing(p, "drainage", C);
  t("rain: drainage drawing has prims", d.prims.length > 20);
  console.log("  rain items:", JSON.stringify(allItems(p).filter((x) => /rain/.test(x.key)).map((x) => [x.key, x.qty, x.spec])));
}
// Regression: rect 24' composite has exactly one breaker
{
  const p = calculateDeck({ ...base, shape: "rect", widthIn: 288, wingPos: "front-left" });
  t("rect 24' composite one breaker", (p.composite?.breakers ?? []).length === 1, JSON.stringify(p.composite?.breakers));
  t("rect: no cross frames", p.frames.every((f) => !f.cross));
  t("rect: no wraparound warning", !p.warnings.some((w) => /Wraparound/.test(w)));
  const p2 = calculateDeck({ ...base, shape: "rect", widthIn: 192, wingPos: "front-left" });
  t("rect 16' composite no breaker", (p2.composite?.breakers ?? []).length === 0, JSON.stringify(p2.composite?.breakers));
}
for (const [shape, wingPos] of [["l", "side-right"], ["l", "side-left"], ["l", "front-left"], ["u", "front-left"], ["wrap", "front-left"]]) {
  const p = calculateDeck({ ...base, shape, wingPos, wing2WidthIn: 96, wing2DepthIn: 60, wingDepthIn: 96 });
  t(`${shape}/${wingPos}: no cross frames`, p.frames.every((f) => !f.cross));
  t(`${shape}/${wingPos}: no ledgerIn`, p.frames.every((f) => f.s.ledgerIn === undefined));
}
console.log(`\n${pass} passed, ${fail} failed`);
