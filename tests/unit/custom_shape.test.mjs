// Custom Shape Builder geometry + full plan. Run: node tests/unit/build.cjs && node tests/unit/custom_shape.test.mjs
import { calculateDeck, deckShape } from "/tmp/decktest/deck.mjs";
import { buildDrawing, footingPoints, legendEntries } from "/tmp/decktest/diagram.mjs";
import { customError, customGeometry, parseCustom, encodeCustom, tracePoints } from "/tmp/decktest/custom-shape.mjs";

let pass = 0, fail = 0;
const t = (name, ok, info = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : info); };
const C = new Proxy({}, { get: () => "#000" });
const base = { widthIn: 192, depthIn: 144, heightIn: 36, joistSpacing: 16, joistSize: "2x10", boardType: "composite", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, attached: true, shape: "custom", wingPos: "front-left", wingWidthIn: 0, wingDepthIn: 0, landings: { top: null, mid: null, bottom: null }, corners: {}, pattern: "straight" };
const allItems = (p) => p.groups.flatMap((g) => g.items);
const area = (pts) => Math.abs(pts.reduce((a, p, k) => { const q = pts[(k + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;

function fullPlan(tag, cs, extra = {}) {
  const custom = parseCustom(cs);
  const err = customError(custom, extra.attached ?? true);
  t(`${tag}: valid`, err === null, err);
  if (err) return null;
  let p;
  try { p = calculateDeck({ ...base, custom, ...extra }); } catch (e) { t(`${tag}: calculateDeck`, false, e.stack); return null; }
  for (const layer of ["framing", "decking", "footing", "drainage"]) {
    let ok = true;
    try { buildDrawing(p, layer, C); legendEntries(p, layer, C); } catch (e) { ok = false; console.log(e.stack); }
    t(`${tag}: draw ${layer}`, ok);
  }
  try { footingPoints(p); t(`${tag}: footings`, true); } catch (e) { t(`${tag}: footings`, false, e.stack); }
  const nan = JSON.stringify(p).includes("null") && /NaN|Infinity/.test(JSON.stringify(allItems(p)));
  t(`${tag}: no NaN in materials`, !nan);
  return p;
}

// 1. Default rectangle
{
  const cs = "192:R90:1|144:R90:0|192:R90:0|144:R90:0";
  const p = fullPlan("rect", cs);
  if (p) {
    t("rect: totals", p.shape.totalW === 192 && p.shape.totalD === 144, `${p.shape.totalW}x${p.shape.totalD}`);
    t("rect: area 192 sqft", Math.abs(p.areaSqFt - 192) < 0.1, p.areaSqFt);
    const r = calculateDeck({ ...base, shape: "rect", custom: [] });
    const cnt = (pl) => allItems(pl).map((i) => `${i.name}|${i.spec}|${i.qty}`).sort().join("\n");
    t("rect: materials match plain rectangle", cnt(p) === cnt(r), "\n--custom--\n" + cnt(p) + "\n--rect--\n" + cnt(r));
    t("rect: one ledger section", p.shape.sections.filter((s) => s.support === "ledger").length === 1, JSON.stringify(p.shape.sections));
  }
}
// 2. 45° corner
{
  const cs = "240:R90:1|96:R45:0|67.882:R45:0|192:R90:0|144:R90:0";
  const p = fullPlan("45corner", cs);
  if (p) {
    t("45corner: 1 cut", p.shape.cuts.length === 1, JSON.stringify(p.shape.cuts));
    t("45corner: area", Math.abs(p.areaSqFt - (240 * 144 - 48 * 48 / 2) / 144) < 0.5, p.areaSqFt);
    t("45corner: angle edge label", p.shape.edges.some((e) => e.label === "SIDE 3 (45°)"), p.shape.edges.map((e) => e.label));
  }
  // Stairs on each non-house side
  const custom = parseCustom(cs);
  for (const e of deckShape({ ...base, custom }).edges.filter((e) => !e.house && !e.key.startsWith("angle"))) {
    fullPlan(`45corner stairs ${e.key}`, cs, { stairSide: e.key, railing: "aluminum" });
    const p2 = calculateDeck({ ...base, custom, stairSide: e.key });
    t(`45corner stairs ${e.key} exist`, !!p2.stairs, "no stairs");
  }
}
// 3. CCW L, house side 1
{
  const cs = "240:L90:1|96:L90:0|96:L90:0|48:R90:0|144:L90:0|48:L90:0";
  const pts = tracePoints(parseCustom(cs));
  t("ccwL: closes", Math.hypot(pts.at(-1).x, pts.at(-1).y) < 1);
  const p = fullPlan("ccwL", cs, { stairSide: "side-3" });
  if (p) {
    const house = p.shape.edges.filter((e) => e.house);
    t("ccwL: house edge at top y=0", house.length === 1 && house[0].a.y === 0 && house[0].b.y === 0 && house[0].out.y === -1, JSON.stringify(house));
    t("ccwL: house edge len 240", house[0] && Math.abs(house[0].len - 240) < 0.1);
    t("ccwL: house label SIDE 1", house[0]?.label === "SIDE 1", house[0]?.label);
    t("ccwL: area", Math.abs(p.areaSqFt - (240 * 48 + 96 * 48) / 144) < 0.5, p.areaSqFt);
    t("ccwL: ledger section", p.shape.sections.some((s) => s.support === "ledger"), JSON.stringify(p.shape.sections));
    console.log("  ccwL sections", JSON.stringify(p.shape.sections), "edges", p.shape.edges.map((e) => `${e.label}:${e.house ? "H" : ""}${JSON.stringify(e.a)}->${JSON.stringify(e.b)}`).join(" "));
    t("ccwL: stairs on side-3", !!p.stairs, "none");
  }
}
// 4. House on left/right side (rotation by 90°)
for (const [tag, cs] of [["houseRight", "192:R90:0|144:R90:1|192:R90:0|144:R90:0"], ["houseLeft", "192:R90:0|144:R90:0|192:R90:0|144:R90:1"], ["houseBottom", "192:R90:0|144:R90:0|192:R90:1|144:R90:0"]]) {
  const p = fullPlan(tag, cs);
  if (p) {
    const h = p.shape.edges.find((e) => e.house);
    t(`${tag}: house at top`, h && h.a.y === 0 && h.b.y === 0, JSON.stringify(h));
    t(`${tag}: ledger len`, h && Math.abs(h.len - (tag === "houseBottom" ? 192 : 144)) < 0.1);
  }
}
// 5. Inner-corner chamfer (concave 45°) and T shape / notch at top
fullPlan("innerChamfer", "240:R90:1|96:R90:0|72:L45:0|33.941:L45:0|72:R90:0|144:R90:0|192:R90:0");
{
  // Top notch: house in a recessed segment (U opening up) -> house edge not topmost
  const p = fullPlan("notchHouse", "96:R90:0|48:L90:0|96:L90:1|48:R90:0|96:R90:0|144:R90:0|288:R90:0|144:R90:0", { attached: true });
  if (p) console.log("  notchHouse sections", JSON.stringify(p.shape.sections));
}
fullPlan("freestanding", "192:R90:0|144:R90:0|192:R90:0|144:R90:0", { attached: false });
fullPlan("two house sides", "240:R90:1|96:R90:0|96:R90:0|48:L90:0|144:R90:1|48:R90:0", { attached: true });

// 6. Errors
const E = (cs, at = true) => customError(parseCustom(cs), at);
t("err open", /doesn't close/.test(E("192:R90:1|144:R90:0|192:R90:0|100:R90:0") ?? ""), E("192:R90:1|144:R90:0|192:R90:0|100:R90:0"));
t("err short", /at least 1 ft/.test(E("192:R90:1|144:R90:0|192:R90:0|144:R90:0|6:R90:0") ?? ""));
t("err no house attached", /house wall/.test(E("192:R90:0|144:R90:0|192:R90:0|144:R90:0") ?? ""));
t("ok no house freestanding", E("192:R90:0|144:R90:0|192:R90:0|144:R90:0", false) === null);
t("err 45 house", /45° sides/.test(E("240:R90:1|96:R45:0|67.882:R45:1|192:R90:0|144:R90:0") ?? ""), E("240:R90:1|96:R45:0|67.882:R45:1|192:R90:0|144:R90:0"));
// figure-8 crossing: right 96, down 96, left 48, up 48, right ... build bow-tie with 90° turns
const cross = "96:R90:1|96:R90:0|48:R90:0|144:L90:0|48:L90:0|48:L90:0";
console.log("  cross trace", JSON.stringify(tracePoints(parseCustom(cross))), E(cross));
t("err crossing", /cross/.test(E("144:R90:1|48:R90:0|48:R90:0|96:L90:0|48:L90:0|48:L90:0|48:R90:0|0:R90:0") ?? "") || /cross/.test(E(cross) ?? ""), E(cross));
t("err 2 sides", /at least 3/.test(E("192:R90:1|144:R90:0") ?? ""));
t("encode/parse roundtrip", encodeCustom(parseCustom("240:R90:1|96:R45:0|67.882:R45:0|192:R90:0|144:R90:0")) === "240:R90:1|96:R45:0|67.88:R45:0|192:R90:0|144:R90:0");
t("rounded 67.88 still closes", E("240:R90:1|96:R45:0|67.88:R45:0|192:R90:0|144:R90:0") === null);

console.log(`\n${pass} passed, ${fail} failed`);
