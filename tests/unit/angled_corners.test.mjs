// Angled (45°) corners: geometry, framing, decking and materials. Run: node tests/unit/build.cjs && node tests/unit/angled_corners.test.mjs
import { calculateDeck, deckShape } from "/tmp/decktest/deck.mjs";
import { buildDrawing, footingPoints, legendEntries } from "/tmp/decktest/diagram.mjs";

let pass = 0, fail = 0;
const t = (name, ok, info = "") => { ok ? pass++ : fail++; if (!ok) console.log("FAIL", name, info); };
const base = { widthIn: 192, depthIn: 144, heightIn: 36, joistSpacing: 16, joistSize: "2x10", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, attached: true, shape: "rect", wingPos: "front-left", wingWidthIn: 0, wingDepthIn: 0, landings: { top: null, mid: null, bottom: null } };
const C = new Proxy({}, { get: () => "#000" });
const items = (p) => p.groups.flatMap((g) => g.items);

// Corner options
const opts = deckShape(base).cornerOptions;
t("attached rect: 2 front corners", opts.length === 2 && opts.map((o) => o.label).join() === "Front-right,Front-left", JSON.stringify(opts));
t("freestanding rect: 4 corners", deckShape({ ...base, attached: false }).cornerOptions.length === 4);
for (const wp of ["front-left", "front-right", "side-left", "side-right"]) {
  const o = deckShape({ ...base, shape: "l", wingPos: wp, wingWidthIn: 96, wingDepthIn: 96 }).cornerOptions;
  t(`L ${wp}: outer corners listed`, o.length >= 3, JSON.stringify(o.map((x) => x.label)));
}

for (const bt of ["wood", "composite"]) {
  for (const pattern of ["straight", "diagonal", "herringbone"]) {
    const plain = calculateDeck({ ...base, boardType: bt, pattern });
    const p = calculateDeck({ ...base, boardType: bt, pattern, corners: { 2: 36, 3: 48 } });
    const tag = `${bt}/${pattern}`;
    t(`${tag}: 2 cuts`, p.shape.cuts.length === 2);
    t(`${tag}: outline has 6 points`, p.shape.outline.length === 6);
    const expArea = (192 * 144 - 36 * 36 / 2 - 48 * 48 / 2) / 144;
    t(`${tag}: area reduced`, Math.abs(p.areaSqFt - expArea) < 0.01, `${p.areaSqFt} vs ${expArea}`);
    t(`${tag}: angled edges exist`, p.shape.edges.filter((e) => e.key.startsWith("angle-")).length === 2);
    t(`${tag}: angled rim item`, items(p).some((i) => i.key.startsWith("angle-rim")));
    t(`${tag}: skew hangers`, items(p).some((i) => i.key === "skew-hangers" && i.qty > 0));
    t(`${tag}: rail runs include angles`, p.rail.runs.length === plain.rail.runs.length + 2, `${p.rail.runs.length} vs ${plain.rail.runs.length}`);
    // posts all inside the outline (not in the cut triangles)
    const inCut = (pt) => p.shape.cuts.some((c) => {
      const [v, a, b] = [c.v, c.a, c.b];
      const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
      const d1 = s(pt, v, a), d2 = s(pt, a, b), d3 = s(pt, b, v);
      return (d1 > 0.5 && d2 > 0.5 && d3 > 0.5) || (d1 < -0.5 && d2 < -0.5 && d3 < -0.5);
    });
    t(`${tag}: no post inside a cut`, !footingPoints(p).some(inCut), JSON.stringify(footingPoints(p)));
    if (pattern === "straight") t(`${tag}: rows stop at cuts`, !p.rowLines.some((r) => inCut({ x: (r.x0 + r.x1) / 2, y: r.y }) || inCut({ x: r.x0 + 0.6, y: r.y }) || inCut({ x: r.x1 - 0.6, y: r.y })));
    else t(`${tag}: pattern lines stop at cuts`, !p.patternLines.some((g) => inCut({ x: g.x0 + (g.x1 - g.x0) * 0.02, y: g.y0 + (g.y1 - g.y0) * 0.02 }) || inCut({ x: g.x1 - (g.x1 - g.x0) * 0.02, y: g.y1 - (g.y1 - g.y0) * 0.02 })));
    if (bt === "composite") t(`${tag}: angled frame strips`, p.composite.angleStrips.length === 2);
    for (const layer of ["framing", "decking", "footing"]) {
      let ok = true;
      try { buildDrawing(p, layer, C); legendEntries(p, layer, C); } catch (e) { ok = false; console.log(e); }
      t(`${tag}: draws ${layer}`, ok);
    }
  }
}

// Clamp to half the shorter side, with a warning
const big = calculateDeck({ ...base, corners: { 2: 500 } });
t("clamped cut", big.shape.cuts[0].c === 66, String(big.shape.cuts[0]?.c));
t("clamp warning", big.warnings.some((w) => w.includes("limited")));
// House corners can't be cut on attached decks
t("house corner ignored", calculateDeck({ ...base, corners: { 0: 24 } }).shape.cuts.length === 0);
// Stairs still work on a shortened front edge
const st = calculateDeck({ ...base, stairSide: "front", corners: { 2: 36, 3: 36 } });
t("stairs on front with cuts", !!st.stairs && st.stairs.side === "front");
// L-shape with wing corner cut
const L = calculateDeck({ ...base, shape: "l", wingPos: "front-left", wingWidthIn: 96, wingDepthIn: 96, corners: { 4: 24, 5: 24 } });
t("L wing cuts", L.shape.cuts.length === 2, JSON.stringify(L.shape.cuts.map((c) => c.label)));

console.log(`\n${pass} passed, ${fail} failed`);
