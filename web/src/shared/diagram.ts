// AUTO-COPIED from frontend/src/diagram.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
// Diagram primitives shared by the on-screen SVG and the PDF export.
import { clipSegs, cutsAt, cutTri, DeckPlan, FramePlan, frameToReal, ftIn, landingPattern, subtract, Landing, LANDING_FRAME_IN, landingDeckRows, landingHung, MAX_POST_SPACING_IN, Pt, TREAD_RUN_IN } from "@/src/deck";
import type { ThemeColors } from "@/src/theme";

export type Layer = "framing" | "decking" | "footing" | "drainage";
const WATER = "rgba(37,99,235,0.22)"; // RainEscape trough fill, same on light/dark backgrounds
const WATER_LINE = "#2563EB"; // flow arrows, downspouts, gutter
export type Prim =
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; stroke: string; w: number; dash?: string }
  | { t: "rect"; x: number; y: number; w: number; h: number; fill: string; stroke?: string; sw?: number }
  | { t: "poly"; pts: Pt[]; fill: string; stroke?: string; sw?: number }
  | { t: "text"; x: number; y: number; text: string; size: number; fill: string; rotate?: number };
export type LegendEntry = { swatch: string; label: string; thin?: boolean };

// Decking layer painted in the chosen Trex colours / wood tone (boards, border, breakers, stair treads).
const ROW_LINE = "rgba(0,0,0,0.35)"; // board edges on any board colour
function finishColors(plan: DeckPlan, layer: Layer, c: ThemeColors): ThemeColors {
  const f = plan.finish;
  if (!f || layer !== "decking") return c;
  return { ...c, diagramFill: f.field.hex, diagramFrame: f.frame.hex, brandPrimary: f.frame.hex, diagramStairs: f.frame.hex, diagramMuted: ROW_LINE };
}

const flightCorners = (f: NonNullable<DeckPlan["stairs"]>["flights"][number]): Pt[] => {
  const o = { x: f.out.x * f.runIn, y: f.out.y * f.runIn };
  return [f.a, f.b, { x: f.b.x + o.x, y: f.b.y + o.y }, { x: f.a.x + o.x, y: f.a.y + o.y }];
};
const LANDING_LABEL = { top: "LANDING", mid: "LANDING", bottom: "LANDING" };

// Every footing (post center) measured from the deck's back-left corner, numbered back-to-front, left-to-right.
// Landing posts sit at the landing corners (plus mid-length on long landings), matching the material list count;
// the top landing hangs off the deck rim, so only its outer corners get posts.
export type Footing = { n: number; x: number; y: number; kind: "deck" | "landing" };
// Measurement text for the footing table; negative = left of / behind the 0,0 corner.
export const footingCoord = (v: number) => (Math.abs(v) < 0.5 ? '0"' : `${v < 0 ? "-" : ""}${ftIn(Math.abs(v))}`);

export function footingPoints(plan: DeckPlan): Footing[] {
  const seen = new Map<string, Footing>();
  const add = (p: Pt, kind: Footing["kind"]) => {
    const k = `${Math.round(p.x)},${Math.round(p.y)}`;
    if (!seen.has(k)) seen.set(k, { n: 0, x: p.x, y: p.y, kind });
  };
  plan.frames.forEach((f) => f.posts.forEach((p) => add(p, "deck")));
  plan.stairs?.landings.forEach((l) => {
    const [p0, p1, p2, p3] = l.corners;
    const hung = landingHung(l); // back edge hangs off the deck rim: no posts there
    (hung ? [p2, p3] : [p0, p1, p2, p3]).forEach((p) => add(p, "landing"));
    if (l.lenIn > MAX_POST_SPACING_IN) {
      if (!hung) add({ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }, "landing");
      add({ x: (p3.x + p2.x) / 2, y: (p3.y + p2.y) / 2 }, "landing");
    }
  });
  return [...seen.values()].sort((a, b) => a.y - b.y || a.x - b.x).map((f, i) => ({ ...f, n: i + 1 }));
}

// Real-coordinate beam pieces at framing-space position y, split around angled corners.
function beamSegs(f: FramePlan, y: number, tris: Pt[][]): [Pt, Pt][] {
  const at = frameToReal(f, 0, y);
  const cut = f.cross ? cutsAt(tris, false, at.x) : cutsAt(tris, true, y);
  return subtract([[f.ts.x, f.ts.x + f.ts.w]], cut).map(([a, b]) => [frameToReal(f, a, y), frameToReal(f, b, y)]);
}

export function buildDrawing(plan: DeckPlan, layer: Layer, theme: ThemeColors) {
  const c = finishColors(plan, layer, theme);
  const { totalW: W, totalD: D, outline, edges } = plan.shape;
  const { attached } = plan.input;
  const st = plan.stairs;
  const sc = st ? [...st.flights.flatMap(flightCorners), ...st.landings.flatMap((l) => l.corners)] : [];
  const extL = Math.max(0, ...sc.map((p) => -p.x));
  const extR = Math.max(0, ...sc.map((p) => p.x - W));
  const extT = Math.max(0, ...sc.map((p) => -p.y));
  const extB = Math.max(0, ...sc.map((p) => p.y - D));
  const pad = Math.max(W, D) * 0.14;
  const vbW = W + pad * 2 + extL + extR;
  const vbH = D + pad * 2 + (attached ? pad * 0.5 : 0) + extT + extB;
  const top = pad + (attached ? pad * 0.5 : 0) + extT;
  const ox = pad + extL;
  const by = D + extB;
  const rx = W + extR;
  const u = Math.max(W, D) / 100; // relative stroke/text sizing
  const tris = plan.shape.cuts.map((t) => cutTri(t)); // angled corners
  const drawPost = Math.max(plan.postSize === "6x6" ? 5.5 : 3.5, u * 2.4);
  const P: Prim[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w: number, dash?: string) => P.push({ t: "line", x1: x1 + ox, y1: y1 + top, x2: x2 + ox, y2: y2 + top, stroke, w, dash });
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke?: string, sw?: number) => P.push({ t: "rect", x: x + ox, y: y + top, w, h, fill, stroke, sw });
  const poly = (pts: Pt[], fill: string, stroke?: string, sw?: number) => P.push({ t: "poly", pts: pts.map((p) => ({ x: p.x + ox, y: p.y + top })), fill, stroke, sw });
  const text = (x: number, y: number, s: string, size: number, rotate?: number) => P.push({ t: "text", x: x + ox, y: y + top, text: s, size, fill: c.onDiagram, rotate });
  const dash = `${u * 2} ${u}`;
  const railPost = (p: Pt) => rect(p.x - u * 1.3, p.y - u * 1.3, u * 2.6, u * 2.6, c.success, c.onDiagram, u * 0.3);

  // House hatching
  // Hatches lean along each house wall on its outward side; a wraparound keeps them off the deck at the inside corner.
  const inner = plan.input.shape === "corner" || plan.input.shape === "custom";
  for (const e of edges.filter((x) => x.house)) {
    const t = { x: (e.b.x - e.a.x) / e.len, y: (e.b.y - e.a.y) / e.len };
    const [from, to] = inner ? [0, e.len - pad * 0.5] : [-u * 4, e.len + u * 4];
    const n = Math.max(0, Math.ceil((to - from) / (u * 3)));
    for (let i = 0; i < n; i++) {
      const s = from + i * u * 3;
      const p = { x: e.a.x + t.x * s, y: e.a.y + t.y * s };
      line(p.x + e.out.x * u, p.y + e.out.y * u, p.x + t.x * (pad * 0.5 - u) + e.out.x * pad * 0.5, p.y + t.y * (pad * 0.5 - u) + e.out.y * pad * 0.5, c.onDiagram, u * 0.5);
    }
    // Rotated text grows toward -x from its baseline, so a wall facing +x needs the glyph height added.
    const diag = Math.abs(t.x) > 0.1 && Math.abs(t.y) > 0.1;
    if (diag) {
      // 45° wall: write along the wall (kept upright), past the hatch; add the glyph height when letters grow toward the deck.
      let deg = (Math.atan2(t.y, t.x) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg < -90) deg += 180;
      const r = (deg * Math.PI) / 180;
      const up = { x: Math.sin(r), y: -Math.cos(r) };
      const dOff = pad * 0.5 + u * 5.5 + (up.x * e.out.x + up.y * e.out.y < 0 ? u * 4 : 0);
      text((e.a.x + e.b.x) / 2 + e.out.x * dOff, (e.a.y + e.b.y) / 2 + e.out.y * dOff, "HOUSE", u * 4, deg);
      continue;
    }
    const off = pad * 0.5 + u * 1.5 + (e.vertical && e.out.x > 0 ? u * 4 : 0);
    text((e.a.x + e.b.x) / 2 + e.out.x * off, (e.a.y + e.b.y) / 2 + e.out.y * off, "HOUSE", u * 4, e.vertical ? -90 : undefined);
  }

  poly(outline, c.diagramFill);

  // Stairs
  // Landing geometry helpers: corners[0]->[1] runs across the stairs, corners[0]->[3] is the depth.
  const lerp = (p: Pt, q: Pt, t: number): Pt => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const landingBoards = (l: Landing, composite: boolean) => {
    const [p0, p1, , p3] = l.corners;
    const f = composite ? LANDING_FRAME_IN : 0;
    const uA = { x: (p1.x - p0.x) / l.lenIn, y: (p1.y - p0.y) / l.lenIn };
    const uD = { x: (p3.x - p0.x) / l.depthIn, y: (p3.y - p0.y) / l.depthIn };
    const at = (a: number, d: number): Pt => ({ x: p0.x + uA.x * a + uD.x * d, y: p0.y + uA.y * a + uD.y * d });
    if (composite) {
      poly([at(0, 0), at(l.lenIn, 0), at(l.lenIn, l.depthIn), at(0, l.depthIn)], c.diagramFrame, c.onDiagram, u * 0.3);
      poly([at(f, f), at(l.lenIn - f, f), at(l.lenIn - f, l.depthIn - f), at(f, l.depthIn - f)], c.diagramFill, c.onDiagram, u * 0.3);
    }
    const pat = plan.input.pattern ?? "straight";
    if (pat !== "straight") {
      const lp = landingPattern(l, composite, pat);
      lp.lines.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.diagramMuted, u * 0.25));
      lp.seams.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.brandPrimary, u * 0.8));
      return;
    }
    const rows = landingDeckRows(l, composite);
    const pitch = (l.depthIn - 2 * f) / rows;
    for (let i = 1; i < rows; i++) {
      const a = at(f, f + i * pitch);
      const b = at(l.lenIn - f, f + i * pitch);
      line(a.x, a.y, b.x, b.y, c.diagramMuted, u * 0.25);
    }
  };
  const landingJoists = (l: Landing) => {
    const [p0, p1, p2, p3] = l.corners;
    const n = Math.floor(l.lenIn / plan.input.joistSpacing);
    for (let i = 1; i <= n; i++) {
      const t = Math.min(1, (i * plan.input.joistSpacing) / l.lenIn);
      if (t >= 0.999) break;
      const a = lerp(p0, p1, t);
      const b = lerp(p3, p2, t);
      line(a.x, a.y, b.x, b.y, c.onDiagram, u * 0.4);
    }
    const pat = plan.input.pattern ?? "straight";
    if (pat === "herringbone") landingPattern(l, !!plan.composite, pat).seams.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.brandSecondary, u * 2));
  };

  if (st) {
    for (const l of st.landings) {
      poly(l.corners, c.diagramFill, c.onDiagram, u * 0.6);
    }
    for (const f of st.flights) {
      if (!f.treads) {
        line(f.a.x, f.a.y, f.b.x, f.b.y, c.onDiagram, u * 0.6); // single step off a landing
        continue;
      }
      const fc = flightCorners(f);
      poly(fc, c.diagramStairs, c.onDiagram, u * 0.6);
      if (plan.input.stairFrame) {
        // Picture-framed treads: field board inside a nosing + two side boards (frame = stair color).
        const F = 5.5;
        const len = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) || 1;
        const ax = { x: (f.b.x - f.a.x) / len, y: (f.b.y - f.a.y) / len };
        const at = (s0: number, d: number): Pt => ({ x: f.a.x + ax.x * s0 + f.out.x * d, y: f.a.y + ax.y * s0 + f.out.y * d });
        for (let k = 0; k < f.treads; k++) {
          const d0 = k * TREAD_RUN_IN;
          const d1 = (k + 1) * TREAD_RUN_IN - F;
          poly([at(F, d0), at(len - F, d0), at(len - F, d1), at(F, d1)], c.diagramFill, c.onDiagram, u * 0.25);
        }
      }
      for (let i = 1; i < f.treads; i++) {
        const d = i * TREAD_RUN_IN;
        line(f.a.x + f.out.x * d, f.a.y + f.out.y * d, f.b.x + f.out.x * d, f.b.y + f.out.y * d, c.onDiagram, u * 0.3);
      }
      text((fc[0].x + fc[2].x) / 2, (fc[0].y + fc[2].y) / 2 + u * 1.5, "DN", u * 4);
    }
    if (layer !== "footing") {
      st.rail?.lines.forEach(([p1, p2]) => line(p1.x, p1.y, p2.x, p2.y, c.success, u * 0.9, dash));
      st.rail?.posts.forEach(railPost);
    }
  }

  if (layer === "decking") {
    // Angled field boards first; picture-frame strips cover their ends.
    plan.patternLines.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.diagramMuted, u * 0.25));
    plan.seams.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.brandPrimary, u * 0.8));
    if (plan.composite) {
      plan.composite.strips.forEach((r) => rect(r.x, r.y, r.w, r.d, c.diagramFrame, c.onDiagram, u * 0.3));
      plan.composite.angleStrips.forEach((q) => poly(q, c.diagramFrame, c.onDiagram, u * 0.3));
      plan.composite.breakers.forEach((r) => rect(r.x, r.y, r.w, r.d, c.brandPrimary, c.onDiagram, u * 0.3));
    }
    plan.rowLines.forEach((r) => (r.vertical ? line(r.y, r.x0, r.y, r.x1, c.diagramMuted, u * 0.25) : line(r.x0, r.y, r.x1, r.y, c.diagramMuted, u * 0.25)));
    st?.landings.forEach((l) => landingBoards(l, !!plan.composite));
  } else if (layer === "footing") {
    // Beam lines faint for reference; numbered footings on top.
    for (const f of plan.frames) {
      f.beamYs.forEach((y) => beamSegs(f, y, tris).forEach(([a, b]) => line(a.x, a.y, b.x, b.y, c.diagramMuted, u * 0.5, dash)));
      f.angled.forEach(([a, b]) => line(a.x, a.y, b.x, b.y, c.diagramMuted, u * 0.5, dash));
    }
  } else if (layer === "drainage") {
    // Trex RainEscape: a trough in every joist bay sloping away from the support, draining to a downspout + gutter at the low edge.
    for (const f of plan.frames) {
      // Drawn in framing space (troughs along the joists) and mapped to the plan; M maps (across, along).
      const M = (a: number, b: number) => frameToReal(f, a, b);
      const seg = (a0: number, b0: number, a1: number, b1: number) => {
        const p = M(a0, b0);
        const q = M(a1, b1);
        return { x0: p.x, y0: p.y, x1: q.x, y1: q.y };
      };
      const y0 = f.ts.y;
      const y1 = f.ts.y + f.ts.d;
      for (let k = 0; k + 1 < f.joistXs.length; k++) {
        const xa = f.joistXs[k];
        const xb = f.joistXs[k + 1];
        const cx = (xa + xb) / 2;
        const bay = Math.max(0, xb - xa - 1.5);
        clipSegs([seg(cx, y0, cx, y1)], tris).forEach((g) => {
          line(g.x0, g.y0, g.x1, g.y1, WATER, bay);
          // Flow arrow down the bay, head at the low end (framing-space b runs from the support outward).
          const bOf = (p: { x: number; y: number }) => (!f.cross ? p.y : f.s.flip ? 2 * f.s.x + f.s.w - p.x : p.x);
          const [g0, g1] = [bOf({ x: g.x0, y: g.y0 }), bOf({ x: g.x1, y: g.y1 })].sort((m, n) => m - n);
          const len = g1 - g0;
          const ah = Math.min(bay * 0.45, len * 0.12, u * 3);
          const s0 = seg(cx, g0 + len * 0.18, cx, g1 - len * 0.18);
          line(s0.x0, s0.y0, s0.x1, s0.y1, WATER_LINE, u * 0.7);
          poly([M(cx - ah, g1 - len * 0.18 - ah * 1.4), M(cx + ah, g1 - len * 0.18 - ah * 1.4), M(cx, g1 - len * 0.18)], WATER_LINE);
          // Downspout where the trough drains.
          poly([M(cx - bay * 0.3, g1 - u * 2.6), M(cx + bay * 0.3, g1 - u * 2.6), M(cx + bay * 0.3, g1 - u * 0.4), M(cx - bay * 0.3, g1 - u * 0.4)], WATER_LINE);
        });
      }
      f.joistXs.forEach((x) => clipSegs([seg(x, y0, x, y1)], tris).forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.onDiagram, u * 0.4)));
      // Gutter (by others) along the low edge.
      beamSegs(f, y1 - 0.5, tris).forEach(([a, b]) => {
        const p = M(f.cross ? a.y : a.x, y1 + u * 1.6);
        const q = M(f.cross ? b.y : b.x, y1 + u * 1.6);
        line(p.x, p.y, q.x, q.y, WATER_LINE, u * 1.6);
      });
      if (f.ts.d > u * 20) text(f.s.x + f.s.w / 2, f.s.y + f.s.d * 0.5, `SLOPE 1/4" PER FT`, u * 3.4, f.cross ? -90 : undefined);
    }
  } else {
    st?.landings.forEach(landingJoists);
    // Doubled joists under seams / breakers first so beams and posts stay visible on top.
    plan.seamJoists.forEach((j) => rect(j.x - 1.5, j.y0, 3, j.y1 - j.y0, c.brandSecondary, c.onDiagram, u * 0.2));
    plan.composite?.breakerJoists.forEach((j) => rect(j.x - 1.5, j.y0, 3, j.y1 - j.y0, c.brandSecondary, c.onDiagram, u * 0.2));
    for (const f of plan.frames) {
      // Joists and beams stop at angled corners.
      f.joistXs.forEach((x) => {
        const p = frameToReal(f, x, f.ts.y);
        const q = frameToReal(f, x, f.ts.y + f.ts.d);
        clipSegs([{ x0: p.x, y0: p.y, x1: q.x, y1: q.y }], tris).forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.onDiagram, u * 0.5));
      });
      if (f.s.support !== "free") {
        // Ledger / header on the supported side (a wraparound side ledger covers only the house wall).
        const len = f.s.ledgerIn ?? f.ts.w;
        if (!f.cross) {
          if (!f.s.flipY) rect(f.s.x, f.s.y - u * 0.8, len, u * 1.6, c.onDiagram);
          if (f.s.flipY || f.s.frontLedger) rect(f.s.x, f.s.y + f.s.d - u * 0.8, len, u * 1.6, c.onDiagram);
        }
        else rect((f.s.flip ? f.s.x + f.s.w : f.s.x) - u * 0.8, f.s.y, u * 1.6, len, c.onDiagram);
      }
      // Angled ledgers on 45° house walls (custom outlines)
      plan.shape.cuts.filter((t) => t.house).forEach((t) => {
        const L = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1;
        const [nx, ny] = [(-(t.b.y - t.a.y) / L) * u * 0.8, ((t.b.x - t.a.x) / L) * u * 0.8];
        poly([{ x: t.a.x + nx, y: t.a.y + ny }, { x: t.b.x + nx, y: t.b.y + ny }, { x: t.b.x - nx, y: t.b.y - ny }, { x: t.a.x - nx, y: t.a.y - ny }], c.onDiagram);
      });
      // Angled beams under long 45° sides (custom outlines)
      f.angled.forEach(([a, b]) => {
        const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const [nx, ny] = [(-(b.y - a.y) / L) * u * 1.2, ((b.x - a.x) / L) * u * 1.2];
        poly([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }], c.brand, c.onDiagram);
      });
      f.beamYs.forEach((y) =>
        beamSegs(f, y, tris).forEach(([a, b]) =>
          f.cross ? rect(a.x - u * 1.2, a.y - u, u * 2.4, b.y - a.y + u * 2, c.brand, c.onDiagram, u * 0.3) : rect(a.x - u, a.y - u * 1.2, b.x - a.x + u * 2, u * 2.4, c.brand, c.onDiagram, u * 0.3),
        ),
      );
      f.posts.forEach((p) => rect(p.x - drawPost / 2, p.y - drawPost / 2, drawPost, drawPost, c.info));
    }
  }

  poly(outline, "none", c.onDiagram, u * 0.8);

  if (layer === "footing") {
    const m = Math.max(drawPost, u * 3);
    footingPoints(plan).forEach((f) => {
      rect(f.x - m / 2, f.y - m / 2, m, m, c.info, c.onDiagram, u * 0.2);
      text(f.x + m * 0.9, f.y - m * 0.7, String(f.n), u * 3.6);
    });
  }

  // Landing labels on top of boards / joists
  if (layer !== "footing") st?.landings.forEach((l) => {
    poly(l.corners, "none", c.onDiagram, u * 0.6);
    const cx = (l.corners[0].x + l.corners[2].x) / 2;
    const cy = (l.corners[0].y + l.corners[2].y) / 2;
    const side = Math.min(l.lenIn, l.depthIn);
    const sizeText = `${ftIn(l.lenIn)} x ${ftIn(l.depthIn)}`;
    const fs = Math.max(u * 3, Math.min(u * 4.5, side / (Math.max(LANDING_LABEL[l.kind].length, sizeText.length) * 0.62))); // fit inside the box, never tiny
    const bw = Math.max(LANDING_LABEL[l.kind].length, sizeText.length) * fs * 0.62 + fs * 0.6;
    rect(cx - bw / 2, cy - fs * 1.05, bw, fs * 2.5, c.diagram); // backing so labels stay readable over boards
    // Herringbone seams stay visible over the label backing.
    if (layer === "decking" && plan.input.pattern === "herringbone") landingPattern(l, !!plan.composite, "herringbone").seams.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.brandPrimary, u * 0.8));
    if (layer === "framing" && plan.input.pattern === "herringbone") landingPattern(l, !!plan.composite, "herringbone").seams.forEach((g) => line(g.x0, g.y0, g.x1, g.y1, c.brandSecondary, u * 2));
    text(cx, cy - fs * 0.15, LANDING_LABEL[l.kind], fs);
    text(cx, cy + fs * 1.05, sizeText, fs);
  });

  // Railing on framing / decking layers
  if (layer !== "footing") {
    plan.rail?.runs.forEach((r) => line(r.a.x, r.a.y, r.b.x, r.b.y, c.success, u * 0.9, dash));
    plan.rail?.posts.forEach(railPost);
  } else {
    // Origin marker at the back-left corner that every measurement is taken from.
    line(-u * 6, 0, 0, 0, c.error, u * 0.8);
    line(0, -u * 6, 0, 0, c.error, u * 0.8);
    text(-u * 4, -u * 2.5, "0,0", u * 3.6);
  }

  // Overall dimensions
  line(0, by + pad * 0.45, W, by + pad * 0.45, c.brand, u * 0.5);
  line(0, by + pad * 0.3, 0, by + pad * 0.6, c.brand, u * 0.5);
  line(W, by + pad * 0.3, W, by + pad * 0.6, c.brand, u * 0.5);
  text(W / 2, by + pad * 0.85, ftIn(W), u * 4.5);
  line(rx + pad * 0.3, 0, rx + pad * 0.3, D, c.brand, u * 0.5);
  line(rx + pad * 0.15, 0, rx + pad * 0.45, 0, c.brand, u * 0.5);
  line(rx + pad * 0.15, D, rx + pad * 0.45, D, c.brand, u * 0.5);
  text(rx + pad * 0.62, D / 2, ftIn(D), u * 4.5, 90);

  return { vbW, vbH, prims: P };
}

export function legendEntries(plan: DeckPlan, layer: Layer, theme: ThemeColors): LegendEntry[] {
  const c = finishColors(plan, layer, theme);
  const out: LegendEntry[] = [];
  const f = plan.finish;
  if (f && layer === "decking") {
    out.push({ swatch: f.field.hex, label: `Boards: ${f.lineLabel ? `${f.lineLabel} ` : ""}${f.field.name}` });
    if (f.line) out.push({ swatch: f.frame.hex, label: `Picture-frame border, breakers & stairs: ${f.frame.name}` });
  }
  if (layer === "drainage") {
    const bays = plan.frames.reduce((n, fr) => n + Math.max(0, fr.joistXs.length - 1), 0);
    out.push(
      { swatch: WATER, label: `Trex RainEscape trough in each joist bay (${bays})` },
      { swatch: WATER_LINE, thin: true, label: "Water flow: slope 1/4\" per foot away from the house" },
      { swatch: WATER_LINE, label: `Downspout at the low end of each trough (${bays})` },
      { swatch: WATER_LINE, label: "Gutter along the low edge (by others)" },
      { swatch: c.onDiagram, thin: true, label: `Joist @ ${plan.input.joistSpacing}" OC` },
    );
    return out;
  }
  const breakers = plan.composite?.breakers.length ?? 0;
  if (layer === "footing") {
    const fs = footingPoints(plan);
    const landing = fs.filter((f) => f.kind === "landing").length;
    out.push({ swatch: c.info, label: `Footing / post center (${fs.length - landing} deck${landing ? `, ${landing} landing` : ""})` });
    out.push({ swatch: c.diagramMuted, thin: true, label: "Beam line" });
    out.push({ swatch: c.error, thin: true, label: plan.input.shape === "corner" ? plan.input.wingPos === "side-left" ? "0,0 = back-left corner of the side section" : "0,0 = back-left corner of the overall outline (line of the side section's back edge × main deck's left edge)" : "0,0 = back-left corner of deck" });
    return out;
  }
  if (layer === "framing") {
    out.push(
      { swatch: c.onDiagram, thin: true, label: `Joist ${plan.joistSize} @ ${plan.input.joistSpacing}" OC` },
      { swatch: c.brand, label: `Beam ${plan.beamSize}` },
      { swatch: c.info, label: `Post ${plan.postSize} (${plan.postCount})` },
    );
    if (breakers) out.push({ swatch: c.brandSecondary, label: "Doubled joist at breaker" });
    if (plan.seamJoists.length) out.push({ swatch: c.brandSecondary, label: "Doubled joist at herringbone seam" });
  } else {
    const pat = plan.input.pattern ?? "straight";
    if (plan.composite) {
      if (!f?.line) out.push({ swatch: c.diagramFrame, label: "Square-edge picture frame" }); // Trex finishes name the border above
      if (breakers) out.push({ swatch: c.brandPrimary, label: `Square-edge breaker (${breakers})` });
    }
    const landingSeams = pat === "herringbone" ? (plan.stairs?.landings ?? []).reduce((n, l) => n + landingPattern(l, !!plan.composite, pat).seams.length, 0) : 0;
    if (plan.seams.length + landingSeams) out.push({ swatch: c.brandPrimary, label: `Herringbone seam (${plan.seams.length + landingSeams})` });
    const kind = plan.composite ? "grooved composite" : "5/4x6 wood decking";
    out.push({ swatch: c.diagramMuted, thin: true, label: pat === "straight" ? `${plan.boardRows} rows ${plan.composite ? "grooved composite" : "of 5/4x6 wood decking"}` : `${pat === "diagonal" ? "Diagonal" : "Herringbone"} ${kind} at 45°` });
  }
  if (plan.rail) out.push({ swatch: c.success, label: `${plan.input.railing === "wood" ? "Wood" : "Aluminum"} railing · ${plan.rail.posts.length} posts` });
  const st = plan.stairs;
  if (st) out.push({ swatch: c.diagramStairs, label: `Stairs ${st.label.toLowerCase()} · ${ftIn(st.widthIn)} wide · ${st.risers} risers` });
  if (st?.landings.length) out.push({ swatch: c.diagramFill, label: `${st.landings.length} framed landing${st.landings.length > 1 ? "s" : ""}` });
  if (st?.rail) out.push({ swatch: c.success, label: `Stair & landing rail · ${st.rail.posts.length} posts` });
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function drawingToSvg({ vbW, vbH, prims }: { vbW: number; vbH: number; prims: Prim[] }) {
  const body = prims
    .map((p) => {
      switch (p.t) {
        case "line":
          return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${p.stroke}" stroke-width="${p.w}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ""}/>`;
        case "rect":
          return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${p.fill}"${p.stroke ? ` stroke="${p.stroke}" stroke-width="${p.sw}"` : ""}/>`;
        case "poly":
          return `<polygon points="${p.pts.map((q) => `${q.x},${q.y}`).join(" ")}" fill="${p.fill}"${p.stroke ? ` stroke="${p.stroke}" stroke-width="${p.sw}"` : ""}/>`;
        case "text":
          return `<text x="${p.x}" y="${p.y}" font-size="${p.size}" font-weight="bold" font-family="Helvetica, Arial, sans-serif" fill="${p.fill}" text-anchor="middle"${p.rotate ? ` transform="rotate(${p.rotate} ${p.x} ${p.y})"` : ""}>${esc(p.text)}</text>`;
      }
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="100%" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}

export { esc };
