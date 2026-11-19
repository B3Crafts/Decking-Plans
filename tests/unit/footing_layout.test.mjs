// Unit tests: PDF footing layout sheet (footingPoints + blueprintHtml). Run: node /app/tests/unit/footing_build.cjs && node /app/tests/unit/footing_layout.test.mjs
import { calculateDeck } from "/tmp/decktest/deck.mjs";
import { footingPoints, buildDrawing, legendEntries, drawingToSvg } from "/tmp/decktest/diagram.mjs";
import { blueprintHtml } from "/tmp/decktest/pdf.mjs";

const C = { info: "#007AFF", success: "#34C759", error: "#FF3B30", onDiagram: "#0A0A0A", brand: "#B5651D", brandPrimary: "#111", brandSecondary: "#427A64", diagram: "#FFF", diagramFill: "#F4F4F4", diagramMuted: "#8A8A8A", diagramStairs: "#E2E2E2", diagramFrame: "#D5E6DC" };
const base = { shape: "rect", wingPos: "front-left", widthIn: 144, depthIn: 120, wingWidthIn: 96, wingDepthIn: 96, attached: true, heightIn: 36, joistSpacing: 16, joistSize: "2x8", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, landings: { top: null, mid: null, bottom: null } };
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const xy = (fs) => fs.map((f) => `${f.n}:${f.kind[0]}(${+f.x.toFixed(1)},${+f.y.toFixed(1)})`).join(" ");
const sorted = (fs) => fs.every((f, i) => i === 0 || fs[i - 1].y < f.y || (fs[i - 1].y === f.y && fs[i - 1].x <= f.x));
const rows = (html) => [...html.matchAll(/<tr><td><b>(\d+)<\/b><\/td><td>(\w+)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => m.slice(1));

// 1. 12x10 attached rect
let p = calculateDeck(base);
let fs = footingPoints(p);
console.log("  rect attached:", xy(fs));
t("rect attached 3 footings", fs.length === 3);
t("rect attached X 0/72/144, Y 108", JSON.stringify(fs.map((f) => [f.x, f.y])) === "[[0,108],[72,108],[144,108]]");
let html = blueprintHtml(p, C, "TEST_Cust");
let r = rows(html);
console.log("  table rows:", JSON.stringify(r));
t("table rows 0\"/6'/12' at 9'", r.length === 3 && r[0][3] && r[0][3].startsWith("9'") && r[1][2].startsWith("6'") && r[2][2].startsWith("12'") && r[0][2] === '0"');
t("html has FOOTING LAYOUT after DECKING PLAN, before MATERIAL LIST", html.indexOf("DECKING PLAN") < html.indexOf("FOOTING LAYOUT") && html.indexOf("FOOTING LAYOUT") < html.indexOf("MATERIAL LIST"));
t("html headers", html.includes("<th>#</th><th>Type</th><th>X (from left)</th><th>Y (from back)</th>"));
t("html has 3 svgs (framing/decking/footing + logo=4)", (html.match(/<svg /g) || []).length === 4, (html.match(/<svg /g) || []).length);
t("note mentions ledger origin", html.includes("ledger line"));

// footing svg contents
const fd = buildDrawing(p, "footing", C);
const blue = fd.prims.filter((q) => q.t === "rect" && q.fill === "#007AFF");
t("footing svg blue squares = footings", blue.length === 3, blue.length);
t("footing svg numbered labels", ["1", "2", "3"].every((n) => fd.prims.some((q) => q.t === "text" && q.text === n)));
t("footing svg red 0,0 marker", fd.prims.filter((q) => q.t === "line" && q.stroke === "#FF3B30").length === 2 && fd.prims.some((q) => q.t === "text" && q.text === "0,0"));
t("footing svg dashed beam lines", fd.prims.some((q) => q.t === "line" && q.dash && q.stroke === "#8A8A8A"));
t("footing svg no green rail", !fd.prims.some((q) => q.fill === "#34C759" || q.stroke === "#34C759"));
const lg = legendEntries(p, "footing", C);
console.log("  legend:", lg.map((e) => e.label).join(" | "));
t("footing legend 3 entries", lg.length === 3 && lg[0].swatch === "#007AFF" && lg[0].label.includes("3 deck"));

// 2. free-standing
p = calculateDeck({ ...base, attached: false });
fs = footingPoints(p);
console.log("  free:", xy(fs));
t("free 6 footings back row Y0 first", fs.length === 6 && fs.slice(0, 3).every((f) => f.y === 0) && fs.slice(3).every((f) => f.y === 108));
t("free note no ledger", !blueprintHtml(p, C).includes("ledger line"));

// 3. wide deck 20ft -> bays 3 (<=8')
p = calculateDeck({ ...base, widthIn: 240 });
fs = footingPoints(p);
console.log("  20ft:", xy(fs));
t("20ft wide 4 posts (bay 80in)", fs.length === 4 && Math.abs(fs[1].x - 80) < 0.01);

// 4. L shapes dedupe
for (const wp of ["side-left", "side-right", "front-left", "front-right"]) for (const att of [true, false]) {
  p = calculateDeck({ ...base, shape: "l", wingPos: wp, wingDepthIn: 72, attached: att });
  fs = footingPoints(p);
  const raw = p.frames.flatMap((f) => f.posts);
  const uniq = new Set(raw.map((q) => `${Math.round(q.x)},${Math.round(q.y)}`)).size;
  console.log(`  L ${wp} att=${att}: raw=${raw.length} uniq=${uniq} footings=${fs.length} postCount=${p.postCount} | ${xy(fs)}`);
  t(`L ${wp} att=${att} deduped & sorted`, fs.length === uniq && sorted(fs) && fs.every((f, i) => f.n === i + 1));
  if (p.postCount !== fs.length) console.log(`  NOTE: material list postCount ${p.postCount} != footing count ${fs.length} (${wp}, attached=${att})`);
}

// 5. Landings: corners 4 / 6 when len > 8'
for (const [len, exp] of [[48, 2], [96, 2], [120, 3]]) { // top landing hangs off the deck rim: outer posts only
  p = calculateDeck({ ...base, stairSide: "front", heightIn: 60, landings: { top: { lenIn: len, depthIn: 48, turn: "straight" }, mid: null, bottom: null } });
  fs = footingPoints(p);
  const land = fs.filter((f) => f.kind === "landing");
  const matLand = p.groups.flatMap((g) => g.items).filter((i) => /landing/i.test(i.key) && i.key.endsWith("-posts"));
  console.log(`  landing len ${len}: landing footings=${land.length}, material posts=${matLand.map((i) => i.qty)} | ${xy(fs)}`);
  t(`landing len ${len} -> ${exp} landing footings`, land.length === exp, land.length);
  t(`landing len ${len} sorted`, sorted(fs));
  t(`landing len ${len} legend counts landing`, legendEntries(p, "footing", C)[0].label.includes(`${exp} landing`));
}

// 6. Stairs on left side -> negative X with '-'
p = calculateDeck({ ...base, stairSide: "left", heightIn: 60, landings: { top: { lenIn: 48, depthIn: 48, turn: "straight" }, mid: null, bottom: null } });
fs = footingPoints(p);
console.log("  left stairs:", xy(fs));
html = blueprintHtml(p, C);
r = rows(html);
console.log("  rows:", JSON.stringify(r.filter((x) => x[1] === "Landing")));
t("left landing has negative X", fs.some((f) => f.x < 0));
t("negative X printed with '-'", r.some((x) => x[2].startsWith("-")));
t("all landing rows type Landing", r.filter((x) => x[1] === "Landing").length === fs.filter((f) => f.kind === "landing").length);

// 7. Mid + bottom landings, turns, all stair sides: no crash, sorted
for (const side of ["front", "left", "right"]) for (const turn of ["straight", "left", "right"]) {
  try {
    p = calculateDeck({ ...base, stairSide: side, heightIn: 120, landings: { top: { lenIn: 60, depthIn: 48, turn }, mid: { lenIn: 48, depthIn: 48, turn }, bottom: { lenIn: 120, depthIn: 48 } } });
    fs = footingPoints(p);
    const h = blueprintHtml(p, C);
    t(`stairs ${side}/${turn} multi-landing ok`, sorted(fs) && rows(h).length === fs.length && !h.includes("NaN") && !h.includes("undefined"));
  } catch (e) { t(`stairs ${side}/${turn}`, false, e.message); }
}

// 8. Existing sheets unchanged: framing/decking still render same prims as legend expectations
p = calculateDeck(base);
const fr = buildDrawing(p, "framing", C);
t("framing still has blue posts = postCount", fr.prims.filter((q) => q.t === "rect" && q.fill === "#007AFF").length === p.postCount);
t("framing has no 0,0 marker", !fr.prims.some((q) => q.t === "text" && q.text === "0,0"));
t("decking has no 0,0 marker", !buildDrawing(p, "decking", C).prims.some((q) => q.t === "text" && q.text === "0,0"));
t("svg ok", drawingToSvg(fd).startsWith("<svg"));

console.log(`\n${pass} passed, ${fail} failed`);
