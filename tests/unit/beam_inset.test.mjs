// Unit tests: front beam/posts inset 1' from front edge, blue structural posts, joist lengths (run: node /app/tests/unit/build.cjs && node /app/tests/unit/beam_inset.test.mjs)
import { calculateDeck } from "/tmp/decktest/deck.mjs";
import { buildDrawing, legendEntries, drawingToSvg } from "/tmp/decktest/diagram.mjs";

const C = { info: "#007AFF", success: "#34C759", onDiagram: "#0A0A0A", brand: "#B5651D", brandPrimary: "#111", brandSecondary: "#427A64", diagram: "#FFF", diagramFill: "#F4F4F4", diagramMuted: "#8A8A8A", diagramStairs: "#E2E2E2", diagramFrame: "#D5E6DC" };
const base = { shape: "rect", wingPos: "front-left", widthIn: 144, depthIn: 120, wingWidthIn: 96, wingDepthIn: 96, attached: true, heightIn: 36, joistSpacing: 16, joistSize: "2x8", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, landings: { top: null, mid: null, bottom: null } };
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const joists = (p) => p.groups[0].items.filter((i) => i.key.startsWith("joists-")).map((i) => `${i.spec}:${i.qty}`);
const front = (f) => f.s.y + f.s.d;

// 1. Rect attached 12x10, 2x8@16
let p = calculateDeck(base);
let f = p.frames[0];
t("rect attached beam at 108 (9ft)", JSON.stringify(f.beamYs) === "[108]", JSON.stringify(f.beamYs));
t("rect attached posts at y=108", f.posts.every((q) => q.y === 108), JSON.stringify(f.posts));
t("rect attached joists 10' stock", JSON.stringify(joists(p)) === JSON.stringify(["2x8 x 10':10"]), JSON.stringify(joists(p)));
console.log("  joists:", joists(p));

// 2. Free-standing
p = calculateDeck({ ...base, attached: false });
f = p.frames[0];
t("free back beam at 0, front at 108", JSON.stringify(f.beamYs) === "[0,108]", JSON.stringify(f.beamYs));
t("free posts at y=0 and 108", new Set(f.posts.map((q) => q.y)).size === 2 && f.posts.some((q) => q.y === 0) && f.posts.some((q) => q.y === 108));

// 3. Deep deck with intermediate beam (2x8@16 max 12ft): 16ft deep
p = calculateDeck({ ...base, depthIn: 192 });
f = p.frames[0];
t("deep deck spanCount 2, last beam at 180", f.spanCount === 2 && Math.abs(f.beamYs.at(-1) - 180) < 0.01, JSON.stringify(f.beamYs));
console.log("  deep 16ft joists:", joists(p), "beamYs", f.beamYs);

// 4. Shallow decks (< 3ft) skip inset; no crash
for (const d of [12, 24, 30, 35, 36]) {
  try {
    p = calculateDeck({ ...base, depthIn: d });
    f = p.frames[0];
    const exp = d >= 36 ? d - 12 : d;
    t(`depth ${d}in beam at ${exp}`, Math.abs(f.beamYs.at(-1) - exp) < 0.01 && joists(p).every((j) => !j.endsWith(":0")), JSON.stringify(f.beamYs) + JSON.stringify(joists(p)));
  } catch (e) { t(`depth ${d} no crash`, false, e.message); }
}

// 5. L side-left / side-right: both sections inset
for (const wp of ["side-left", "side-right"]) {
  p = calculateDeck({ ...base, shape: "l", wingPos: wp, wingDepthIn: 72 });
  const [m, w] = p.frames;
  t(`${wp} main beam inset`, Math.abs(m.beamYs.at(-1) - (front(m) - 12)) < 0.01, JSON.stringify(m.beamYs));
  t(`${wp} wing beam inset`, Math.abs(w.beamYs.at(-1) - (front(w) - 12)) < 0.01, JSON.stringify(w.beamYs));
  t(`${wp} posts on beams`, p.frames.every((fr) => fr.posts.every((q) => fr.beamYs.includes(q.y))));
}

// 6. L front-left / front-right: main beam at edge, wing inset
for (const wp of ["front-left", "front-right"]) {
  p = calculateDeck({ ...base, shape: "l", wingPos: wp });
  const [m, w] = p.frames;
  t(`${wp} main beam at edge (120)`, m.beamYs.at(-1) === 120 && m.inset === 0, JSON.stringify(m.beamYs));
  t(`${wp} wing support hung`, w.s.support === "hung");
  t(`${wp} wing beam inset to ${front(w) - 12}`, Math.abs(w.beamYs.at(-1) - (front(w) - 12)) < 0.01, JSON.stringify(w.beamYs));
  console.log(`  ${wp} joists:`, joists(p));
}

// 7. Zero-qty joist entries across a sweep of sizes
const zeros = [];
for (const js of ["2x8", "2x10", "2x12"]) for (const sp of [12, 16, 24]) for (let d = 12; d <= 360; d += 1) for (const att of [true, false]) {
  const pp = calculateDeck({ ...base, depthIn: d, joistSize: js, joistSpacing: sp, attached: att });
  const z = pp.groups[0].items.filter((i) => i.key.startsWith("joists-") && i.qty === 0);
  if (z.length) zeros.push(`${js}@${sp} d=${d} att=${att}: ${z.map((i) => i.spec).join(",")}`);
}
t("no zero-quantity joist items", zeros.length === 0, `${zeros.length} cases e.g. ${zeros.slice(0, 4).join(" | ")}`);

// 8. Diagram colours: structural posts blue, railing posts green, legend
p = calculateDeck(base);
const dr = buildDrawing(p, "framing", C);
const postRects = dr.prims.filter((q) => q.t === "rect" && q.fill === "#007AFF");
t("structural posts drawn blue", postRects.length === p.postCount, `${postRects.length} vs ${p.postCount}`);
const yTop = dr.prims.find((q) => q.t === "poly").pts[0].y; // outline origin y offset
t("blue posts centred at beam y (108)", postRects.every((r) => Math.abs(r.y + r.h / 2 - yTop - 108) < 0.01));
const rail = dr.prims.filter((q) => q.t === "rect" && q.fill === "#34C759");
t("railing posts still green", rail.length === p.rail.posts.length, `${rail.length} vs ${p.rail.posts.length}`);
const lg = legendEntries(p, "framing", C).find((e) => e.label.startsWith("Post"));
t("legend Post swatch blue", lg?.swatch === "#007AFF", JSON.stringify(lg));
const dk = buildDrawing(p, "decking", C);
t("decking layer has no blue posts", !dk.prims.some((q) => q.t === "rect" && q.fill === "#007AFF"));
t("svg export renders", drawingToSvg(dr).includes('fill="#007AFF"'));

// 9. Stairs + landing + composite still compute (no crash)
try {
  p = calculateDeck({ ...base, boardType: "composite", stairSide: "front", heightIn: 60, landings: { top: { lenIn: 48, depthIn: 48, turn: "straight" }, mid: null, bottom: null } });
  buildDrawing(p, "framing", C); buildDrawing(p, "decking", C);
  t("composite + stairs + landing no crash", true);
} catch (e) { t("composite + stairs no crash", false, e.message); }

console.log(`\n${pass} passed, ${fail} failed`);
