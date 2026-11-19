// Unit tests (iteration 37 retest): landing boards on the deck's world 45° grid, seam visibility over label backing,
// legend/warning seam counts incl. landings, landing seam joists in LANDINGS group.
// Run: node /app/tests/unit/footing_build.cjs && node /app/tests/unit/landing_world_grid.test.mjs
import { calculateDeck, landingPattern } from "/tmp/decktest/deck.mjs";
import { buildDrawing, legendEntries } from "/tmp/decktest/diagram.mjs";

const C = { info: "#007AFF", success: "#34C759", error: "#F00", onDiagram: "#0A0A0A", brand: "#B5651D", brandPrimary: "#111111", brandSecondary: "#427A64", diagram: "#FFF", diagramFill: "#F4F4F4", diagramMuted: "#8A8A8A", diagramStairs: "#E2E2E2", diagramFrame: "#D5E6DC" };
const base = { shape: "rect", wingPos: "front-left", widthIn: 192, depthIn: 144, wingWidthIn: 96, wingDepthIn: 96, attached: true, heightIn: 72, joistSpacing: 16, joistSize: "2x8", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "front", stairPos: "center", stairWidth: 48, landings: { top: null, mid: null, bottom: null } };
const STEP = 5.625 * Math.SQRT2;
let pass = 0, fail = 0;
const fails = [];
const t = (name, cond, extra = "") => { if (cond) pass++; else { fail++; fails.push(`FAIL ${name} ${extra}`); } };
const slope = (g) => Math.round((g.y1 - g.y0) / (g.x1 - g.x0));
const onGrid = (g) => { const s = slope(g); const c = (g.y0 - s * g.x0) / STEP; return Math.abs(c - Math.round(c)) < 0.01; };

const scen = {
  front: ["front", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 48, depthIn: 48, turn: "straight" }, bottom: { lenIn: 48, depthIn: 48 } }],
  "front-midL": ["front", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "left" }, bottom: { lenIn: 60, depthIn: 48 } }],
  "front-midR": ["front", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "right" }, bottom: { lenIn: 60, depthIn: 48 } }],
  "left-midR": ["left", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "right" }, bottom: { lenIn: 60, depthIn: 48 } }],
  "left-midL": ["left", { top: { lenIn: 48, depthIn: 48, turn: "straight" }, mid: { lenIn: 48, depthIn: 48, turn: "left" }, bottom: { lenIn: 48, depthIn: 48 } }],
  "right-topR-midL": ["right", { top: { lenIn: 72, depthIn: 48, turn: "right" }, mid: { lenIn: 60, depthIn: 48, turn: "left" }, bottom: { lenIn: 96, depthIn: 60 } }],
  "right-4x4": ["right", { top: { lenIn: 48, depthIn: 48, turn: "straight" }, mid: { lenIn: 48, depthIn: 48, turn: "straight" }, bottom: { lenIn: 48, depthIn: 48 } }],
};

for (const [name, [side, landings]] of Object.entries(scen)) {
  for (const boardType of ["wood", "composite"]) {
    const comp = boardType === "composite";
    // Fix 2: diagonal world slope + global grid
    const pd = calculateDeck({ ...base, stairSide: side, boardType, pattern: "diagonal", landings });
    const deckSlopes = new Set(pd.patternLines.map(slope));
    t(`${name}/${boardType} deck diagonal single slope +1`, deckSlopes.size === 1 && deckSlopes.has(1), [...deckSlopes]);
    t(`${name}/${boardType} deck lines on grid`, pd.patternLines.every(onGrid));
    t(`${name}/${boardType} 3 landings`, pd.stairs?.landings.length === 3, pd.stairs?.landings.length);
    for (const l of pd.stairs.landings) {
      const lp = landingPattern(l, comp, "diagonal");
      const sl = new Set(lp.lines.map(slope));
      t(`${name}/${boardType}/diag ${l.kind} world slope == deck (+1)`, sl.size === 1 && sl.has(1), [...sl]);
      t(`${name}/${boardType}/diag ${l.kind} lines on deck grid`, lp.lines.every(onGrid));
      t(`${name}/${boardType}/diag ${l.kind} no seams`, lp.seams.length === 0);
    }
    // Herringbone
    const ph = calculateDeck({ ...base, stairSide: side, boardType, pattern: "herringbone", landings });
    let landingSeams = 0;
    for (const l of ph.stairs.landings) {
      const lp = landingPattern(l, comp, "herringbone");
      landingSeams += lp.seams.length;
      t(`${name}/${boardType}/hb ${l.kind} lines on deck grid`, lp.lines.every(onGrid));
      t(`${name}/${boardType}/hb ${l.kind} both slopes`, new Set(lp.lines.map(slope)).size === 2);
      // Fix 4: seam joists in LANDINGS group, qty 2/seam, none in DECKING
      const land = ph.groups.find((g) => g.title === "LANDINGS");
      const dec = ph.groups.find((g) => g.title === "DECKING");
      const sj = land?.items.find((i) => i.key === `landing-${l.kind}-seam-joists`);
      t(`${name}/${boardType}/hb ${l.kind} seam joists in LANDINGS qty 2xN`, sj && sj.qty === 2 * lp.seams.length, sj?.qty);
      t(`${name}/${boardType}/hb ${l.kind} seam joists NOT in DECKING`, !dec.items.some((i) => i.key.includes("seam-joists")));
    }
    // Fix 3: legend + warning
    const leg = legendEntries(ph, "decking", C).map((e) => e.label);
    const exp = `Herringbone seam (${ph.seams.length + landingSeams})`;
    t(`${name}/${boardType} legend ${exp}`, leg.includes(exp), leg.filter((x) => x.includes("seam")).join("|"));
    t(`${name}/${boardType} warning mentions landing seams`, ph.warnings.some((w) => /landing seams/.test(w)), ph.warnings.join(" | "));
    // Fix 1: seam drawn AFTER the label backing that covers it (decking = seam line, framing = doubled seam joist)
    const W = ph.shape.totalW, D = ph.shape.totalD, pad = Math.max(W, D) * 0.14;
    const fc = [...ph.stairs.flights.flatMap((f) => [f.a, f.b, { x: f.a.x + f.out.x * f.runIn, y: f.a.y + f.out.y * f.runIn }, { x: f.b.x + f.out.x * f.runIn, y: f.b.y + f.out.y * f.runIn }]), ...ph.stairs.landings.flatMap((l) => l.corners)];
    const ox = pad + Math.max(0, ...fc.map((q) => -q.x)), oy = pad + pad * 0.5 + Math.max(0, ...fc.map((q) => -q.y));
    for (const layer of ["decking", "framing"]) {
      const P = buildDrawing(ph, layer, C).prims;
      const backs = P.map((q, i) => [q, i]).filter(([q]) => q.t === "rect" && q.fill === C.diagram && !q.stroke);
      const col = layer === "decking" ? C.brandPrimary : C.brandSecondary;
      for (const l of ph.stairs.landings) for (const s of landingPattern(l, comp, "herringbone").seams) {
        const x0 = Math.min(s.x0, s.x1) + ox, x1 = Math.max(s.x0, s.x1) + ox, y0 = Math.min(s.y0, s.y1) + oy, y1 = Math.max(s.y0, s.y1) + oy;
        const idx = P.map((q, i) => [q, i]).filter(([q]) => q.t === "line" && q.stroke === col && Math.abs(Math.min(q.x1, q.x2) - x0) < 0.01 && Math.abs(Math.min(q.y1, q.y2) - y0) < 0.01 && Math.abs(Math.max(q.y1, q.y2) - y1) < 0.01).map(([, i]) => i);
        t(`${name}/${boardType}/${layer} ${l.kind} seam prim exists`, idx.length > 0);
        const bk = backs.filter(([b]) => x1 >= b.x && x0 <= b.x + b.w && y1 >= b.y && y0 <= b.y + b.h);
        if (!bk.length) continue;
        const last = Math.max(...bk.map(([, i]) => i));
        t(`${name}/${boardType}/${layer} ${l.kind} seam drawn above label backing`, idx.some((i) => i > last), `seamIdx=${idx} backIdx=${last}`);
      }
    }
  }
}

// Straight regression: no seams, no seam joists, legend has no seam entry
const ps = calculateDeck({ ...base, landings: scen["front-midR"][1] });
t("straight no landing seam joists", !ps.groups.flatMap((g) => g.items).some((i) => i.key.includes("seam")));
t("straight legend no seam", !legendEntries(ps, "decking", C).some((e) => e.label.includes("seam")));
// Herringbone without stairs: warning shouldn't claim landing seams
const pn = calculateDeck({ ...base, stairSide: "none", pattern: "herringbone" });
t("herringbone no-stairs warning doesn't mention landing seams", !pn.warnings.some((w) => /landing seams/.test(w)), pn.warnings.join(" | "));

fails.forEach((f) => console.log(f));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
