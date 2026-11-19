// Unit tests: patterned landings (diagonal / herringbone boards on top/mid/bottom landings, rotated landings, materials, drawing). Run: node /app/tests/unit/footing_build.cjs && node /app/tests/unit/landing_pattern.test.mjs
import { calculateDeck, landingPattern, LANDING_FRAME_IN } from "/tmp/decktest/deck.mjs";
import { buildDrawing, drawingToSvg } from "/tmp/decktest/diagram.mjs";
import { blueprintHtml } from "/tmp/decktest/pdf.mjs";

const C = { info: "#007AFF", success: "#34C759", error: "#F00", onDiagram: "#0A0A0A", brand: "#B5651D", brandPrimary: "#111111", brandSecondary: "#427A64", diagram: "#FFF", diagramFill: "#F4F4F4", diagramMuted: "#8A8A8A", diagramStairs: "#E2E2E2", diagramFrame: "#D5E6DC" };
const base = { shape: "rect", wingPos: "front-left", widthIn: 192, depthIn: 144, wingWidthIn: 96, wingDepthIn: 96, attached: true, heightIn: 72, joistSpacing: 16, joistSize: "2x8", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "front", stairPos: "center", stairWidth: 48, landings: { top: null, mid: null, bottom: null } };
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const items = (p) => p.groups.flatMap((g) => g.items);
const item = (p, k) => items(p).find((i) => i.key === k);

// Local coords of a world point in the landing frame (a across, d depth).
const local = (l, q) => {
  const [p0, p1, , p3] = l.corners;
  const uA = { x: (p1.x - p0.x) / l.lenIn, y: (p1.y - p0.y) / l.lenIn };
  const uD = { x: (p3.x - p0.x) / l.depthIn, y: (p3.y - p0.y) / l.depthIn };
  const v = { x: q.x - p0.x, y: q.y - p0.y };
  return { a: v.x * uA.x + v.y * uA.y, d: v.x * uD.x + v.y * uD.y, uA };
};

const checkLanding = (tag, l, comp, pat) => {
  const lp = landingPattern(l, comp, pat);
  const f = comp ? LANDING_FRAME_IN : 0;
  t(`${tag} ${l.kind} has lines`, lp.lines.length > 3, lp.lines.length);
  const ang = lp.lines.every((g) => {
    const dx = g.x1 - g.x0, dy = g.y1 - g.y0, L = Math.hypot(dx, dy);
    const { uA } = local(l, { x: 0, y: 0 });
    return Math.abs(Math.abs((dx * uA.x + dy * uA.y) / L) - Math.SQRT1_2) < 0.01;
  });
  t(`${tag} ${l.kind} 45° rel landing`, ang);
  const inside = lp.lines.every((g) => [{ x: g.x0, y: g.y0 }, { x: g.x1, y: g.y1 }].every((q) => {
    const { a, d } = local(l, q);
    return a >= f - 0.01 && a <= l.lenIn - f + 0.01 && d >= f - 0.01 && d <= l.depthIn - f + 0.01;
  }));
  t(`${tag} ${l.kind} clipped inside${comp ? " frame" : ""}`, inside);
  if (pat === "herringbone") {
    t(`${tag} ${l.kind} >=1 seam`, lp.seams.length >= 1, lp.seams.length);
    // alternating directions: slope sign in local frame
    const signs = new Set(lp.lines.map((g) => { const A = local(l, { x: g.x0, y: g.y0 }), B = local(l, { x: g.x1, y: g.y1 }); return Math.sign((B.d - A.d) * (B.a - A.a)); }));
    t(`${tag} ${l.kind} two directions`, signs.size === 2);
    const seamOk = lp.seams.every((g) => { const A = local(l, { x: g.x0, y: g.y0 }), B = local(l, { x: g.x1, y: g.y1 }); return Math.abs(A.a - B.a) < 0.01 && Math.abs(Math.abs(B.d - A.d) - (l.depthIn - 2 * f)) < 0.01; });
    t(`${tag} ${l.kind} seam runs full depth along joists`, seamOk);
  } else {
    const signs = new Set(lp.lines.map((g) => { const A = local(l, { x: g.x0, y: g.y0 }), B = local(l, { x: g.x1, y: g.y1 }); return Math.sign((B.d - A.d) * (B.a - A.a)); }));
    t(`${tag} ${l.kind} diagonal single direction, no seams`, lp.seams.length === 0 && signs.size === 1);
  }
  return lp;
};

const scenarios = [
  ["front", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 48, depthIn: 48, turn: "straight" }, bottom: { lenIn: 60, depthIn: 48 } }],
  ["front-midL", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "left" }, bottom: { lenIn: 60, depthIn: 48 } }],
  ["front-midR", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "right" }, bottom: { lenIn: 60, depthIn: 48 } }],
  ["left", { top: { lenIn: 72, depthIn: 48, turn: "straight" }, mid: { lenIn: 60, depthIn: 48, turn: "right" }, bottom: { lenIn: 60, depthIn: 48 } }],
  ["right", { top: { lenIn: 72, depthIn: 48, turn: "right" }, mid: { lenIn: 60, depthIn: 48, turn: "left" }, bottom: { lenIn: 96, depthIn: 60 } }],
];
for (const [name, landings] of scenarios) {
  const side = name.split("-")[0];
  for (const boardType of ["wood", "composite"]) {
    for (const pattern of ["diagonal", "herringbone"]) {
      const tag = `${name}/${boardType}/${pattern}`;
      const p = calculateDeck({ ...base, stairSide: side, boardType, pattern, landings });
      const st = p.stairs;
      t(`${tag} 3 landings`, st && st.landings.length === 3, st?.landings.length);
      if (!st) continue;
      const comp = boardType === "composite";
      const dec = buildDrawing(p, "decking", C);
      const fr = buildDrawing(p, "framing", C);
      const decLines = dec.prims ?? dec.P ?? dec;
      for (const l of st.landings) {
        const lp = checkLanding(tag, l, comp, pattern);
        const it = item(p, `landing-${l.kind}-decking`);
        const w = pattern === "diagonal" ? 15 : 20;
        t(`${tag} ${l.kind} decking spec`, it && it.spec.includes(`x 16'`) && it.spec.includes(`(+${w}% angled-cut waste)`), it?.spec);
        const expQty = Math.max(1, Math.ceil(((lp.fieldArea / 5.625 / 12) * (1 + w / 100)) / 16));
        t(`${tag} ${l.kind} decking qty`, it?.qty === expQty, `${it?.qty} vs ${expQty}`);
        const j = item(p, `landing-${l.kind}-joists`);
        t(`${tag} ${l.kind} joists @12`, j && j.qty === Math.floor(l.lenIn / 12) + 1 && j.spec.includes('@ 12" OC'), j?.spec);
        const sj = item(p, `landing-${l.kind}-seam-joists`);
        if (pattern === "herringbone") t(`${tag} ${l.kind} seam joists qty`, sj && sj.qty === 2 * lp.seams.length, sj?.qty);
        else t(`${tag} ${l.kind} no seam joists`, !sj);
        const fast = item(p, `landing-${l.kind}-fasteners`);
        t(`${tag} ${l.kind} fasteners`, fast && fast.qty >= 1 && (comp ? /Hidden clips \(\d+ ct\)/.test(fast.spec) : /\(\d+ ct\)/.test(fast.spec)), fast?.spec);
      }
      // Drawing: count prims colored brandSecondary in framing (seam joists) vs decking
      const allPrims = (d) => (Array.isArray(d) ? d : d.prims || d.P || []);
      const fp = allPrims(fr), dp = allPrims(dec);
      if (pattern === "herringbone") {
        const seams = st.landings.reduce((a, l) => a + landingPattern(l, comp, pattern).seams.length, 0);
        t(`${tag} framing has seam joists drawn`, fp.filter((q) => q.t === "line" && q.stroke === C.brandSecondary).length >= seams, `${fp.length}`);
        t(`${tag} decking seam lines drawn`, dp.filter((q) => q.t === "line" && q.stroke === C.brandPrimary).length >= seams);
      }
      t(`${tag} svg renders`, typeof drawingToSvg(dec) === "string");
    }
  }
}

// Straight regression
for (const boardType of ["wood", "composite"]) {
  const p = calculateDeck({ ...base, boardType, landings: scenarios[1][1] });
  for (const l of p.stairs.landings) {
    const it = item(p, `landing-${l.kind}-decking`);
    t(`straight/${boardType} ${l.kind} rows spec`, /rows across .* \(\+10%\)$/.test(it.spec), it.spec);
    t(`straight/${boardType} ${l.kind} no seam joists`, !item(p, `landing-${l.kind}-seam-joists`));
    t(`straight/${boardType} ${l.kind} joists @16`, item(p, `landing-${l.kind}-joists`).spec.includes('@ 16" OC'));
  }
}

// PDF smoke
try {
  const p = calculateDeck({ ...base, pattern: "herringbone", boardType: "composite", landings: scenarios[2][1] });
  const html = blueprintHtml(p, C);
  t("pdf herringbone landings renders", typeof html === "string" && html.includes("Middle landing seam joists"));
} catch (e) { t("pdf herringbone landings renders", false, e.message); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
