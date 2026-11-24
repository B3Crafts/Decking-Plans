// Angled corners edge cases (T1 iteration 39): degenerate cuts, stairs on shortened edges, posts inside outline.
import { calculateDeck, deckShape } from "/tmp/decktest/deck.mjs";
import { buildDrawing, footingPoints } from "/tmp/decktest/diagram.mjs";

let pass = 0, fail = 0;
const t = (name, ok, info = "") => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", name, ok ? "" : info); };
const base = { widthIn: 192, depthIn: 144, heightIn: 36, joistSpacing: 16, joistSize: "2x10", boardType: "wood", pattern: "straight", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, attached: true, shape: "rect", wingPos: "front-left", wingWidthIn: 0, wingDepthIn: 0, landings: { top: null, mid: null, bottom: null } };
const C = new Proxy({}, { get: () => "#000" });
const inPoly = (poly, p) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) ins = !ins; } return ins; };
const onOrIn = (poly, p) => inPoly(poly, p) || poly.some((a, i) => { const b = poly[(i + 1) % poly.length]; const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); const len = Math.hypot(b.x - a.x, b.y - a.y); return Math.abs(cr) / len < 2 && p.x >= Math.min(a.x, b.x) - 2 && p.x <= Math.max(a.x, b.x) + 2 && p.y >= Math.min(a.y, b.y) - 2 && p.y <= Math.max(a.y, b.y) + 2; });

const safe = (name, fn) => { try { fn(); } catch (e) { t(name + " (threw)", false, e.message); } };

// 1. Square 12x12 attached deck, both front corners at max (6') -> front edge length 0
safe("12x12 both front corners max", () => {
  const p = calculateDeck({ ...base, widthIn: 144, depthIn: 144, corners: { 2: 72, 3: 72 } });
  const zero = p.shape.edges.filter((e) => e.len < 1);
  t("12x12 max cuts: no zero-length edges", zero.length === 0, JSON.stringify(zero.map((e) => e.key)));
  t("12x12 max cuts: area", Math.abs(p.areaSqFt - (144 - 36)) < 0.1, String(p.areaSqFt));
  t("12x12 max cuts: no NaN in posts", p.frames.every((f) => f.posts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))));
  buildDrawing(p, C, "framing");
});
// 2. freestanding 12x12 all four at max -> diamond
safe("freestanding diamond", () => {
  const p = calculateDeck({ ...base, widthIn: 144, depthIn: 144, attached: false, corners: { 0: 72, 1: 72, 2: 72, 3: 72 } });
  t("diamond: no zero-length edges", p.shape.edges.every((e) => e.len >= 1), JSON.stringify(p.shape.edges.map((e) => [e.key, Math.round(e.len)])));
  t("diamond: area 72", Math.abs(p.areaSqFt - 72) < 0.1, String(p.areaSqFt));
  const posts = p.frames.flatMap((f) => f.posts);
  const out = posts.filter((q) => !onOrIn(p.shape.outline, q));
  t("diamond: posts inside", out.length === 0, JSON.stringify(out));
  for (const v of ["framing", "decking", "footings"]) buildDrawing(p, C, v);
});
// 3. stair on front edge shortened below stair width: 16 wide, cuts 6'+6' -> front 4' (48"), stair 60"
safe("stair wider than shortened front", () => {
  const p = calculateDeck({ ...base, corners: { 2: 72, 3: 72 }, stairSide: "front", stairWidth: 60 });
  const fe = p.shape.edges.find((e) => e.key === "front");
  const fl = p.flights?.[0] ?? p.stairs?.flights?.[0];
  console.log("  front len", fe?.len, "warnings:", p.warnings.filter((w) => /stair/i.test(w)));
  t("stair: has a warning or fits", p.warnings.some((w) => /stair/i.test(w)) || (fe && fe.len >= 60), "");
});
// 4. stair positions start/end with cut on front
for (const pos of ["start", "center", "end"]) safe(`stair ${pos}`, () => {
  const p = calculateDeck({ ...base, corners: { 2: 48, 3: 48 }, stairSide: "front", stairPos: pos, stairWidth: 48 });
  const fe = p.shape.edges.find((e) => e.key === "front");
  const s = JSON.stringify(p).match(/"flights":\[[^\]]*\]/);
  t(`stair ${pos}: front edge exists`, !!fe);
});
// 5. Side stair with front corner cut (right edge shortened)
safe("right stair w/ front-right cut", () => {
  const p = calculateDeck({ ...base, corners: { 2: 72 }, stairSide: "right", stairPos: "end", stairWidth: 60 });
  t("right edge exists", !!p.shape.edges.find((e) => e.key === "right"));
});
// 6. L shapes all wings, all corners max, posts inside
for (const wp of ["front-left", "front-right", "side-left", "side-right"]) safe(`L ${wp}`, () => {
  const sh = deckShape({ ...base, shape: "l", wingPos: wp, wingWidthIn: 96, wingDepthIn: 96 });
  const corners = Object.fromEntries(sh.cornerOptions.map((o) => [o.idx, o.maxIn]));
  const p = calculateDeck({ ...base, shape: "l", wingPos: wp, wingWidthIn: 96, wingDepthIn: 96, corners });
  const posts = p.frames.flatMap((f) => f.posts);
  const out = posts.filter((q) => !onOrIn(p.shape.outline, q));
  t(`L ${wp} max cuts: posts inside`, out.length === 0, JSON.stringify(out));
  t(`L ${wp} max cuts: no zero-length edge`, p.shape.edges.every((e) => e.len >= 1), JSON.stringify(p.shape.edges.filter((e) => e.len < 1).map((e) => e.key)));
  for (const v of ["framing", "decking", "footings"]) buildDrawing(p, C, v);
  const fp = footingPoints ? footingPoints(p) : [];
  const fout = (fp || []).filter((q) => q && q.x !== undefined && !onOrIn(p.shape.outline, q));
  t(`L ${wp} footing points inside`, fout.length === 0, JSON.stringify(fout.slice(0, 3)));
});
// 7. too-large cut warning
safe("limited warning", () => {
  const p = calculateDeck({ ...base, corners: { 2: 240 } });
  t("limited warning", p.warnings.some((w) => w.includes("limited")), JSON.stringify(p.warnings));
});
// 8. stale corner index (freestanding back corners then switch to attached) ignored
safe("stale idx", () => {
  const p = calculateDeck({ ...base, corners: { 0: 24, 1: 24 } });
  t("stale back corners ignored on attached", p.shape.cuts.length === 0 && Math.abs(p.areaSqFt - 192) < 0.1, String(p.areaSqFt));
});
console.log(`${pass} passed, ${fail} failed`);
