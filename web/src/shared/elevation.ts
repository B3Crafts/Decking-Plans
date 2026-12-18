// AUTO-COPIED from frontend/src/elevation.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
// Front and side elevations of the framing (posts, beams, joists, decking, railing, stairs), shared by screen and PDF.
import { DeckPlan, frameToReal, ftIn, Pt } from "@/src/deck";
import { footingPoints, type LegendEntry, type Prim } from "@/src/diagram";
import type { ThemeColors } from "@/src/theme";

export type View = "front" | "side";
// The side view draws the house wall only for a ledger-attached deck (a wraparound's side section hides it).
const showsHouse = (plan: DeckPlan) => plan.input.attached && plan.input.shape !== "corner" && plan.input.shape !== "custom";
export const viewTitle = (plan: DeckPlan, v: View) => (v === "front" ? "FRONT ELEVATION" : showsHouse(plan) ? "SIDE ELEVATION (HOUSE AT LEFT)" : "SIDE ELEVATION");

const EARTH = "rgba(120,100,80,0.18)"; // soil band, reads on light and dark backgrounds
const DECK_T = 1; // decking thickness (in)
const RAIL_H = 36;
const FOOT_D = 36; // 12" dia x 36" footing, matches the material list
const ACTUAL: Record<string, number> = { "6": 5.5, "8": 7.25, "10": 9.25, "12": 11.25 };
const depthOf = (size: string) => ACTUAL[size.match(/2x(\d+)/)?.[1] ?? "8"] ?? 7.25;

// Colour key for the front and side views (same swatches the drawing uses).
export function elevationLegend(plan: DeckPlan, c: ThemeColors): LegendEntry[] {
  const i = plan.input;
  const out: LegendEntry[] = [
    { swatch: plan.finish?.frame.hex ?? c.diagramFrame, label: plan.finish ? `Decking · ${plan.finish.frame.name}` : "Decking" },
    { swatch: c.diagramFill, label: `Joists / rim · ${plan.joistSize}` },
    { swatch: c.diagramMuted, label: `Beam · ${plan.beamSize}` },
  ];
  if (i.attached && plan.frames.some((f) => f.s.support === "ledger")) out.push({ swatch: c.brand, label: "Ledger (bolted to house)" });
  out.push({ swatch: c.info, label: `Posts · ${plan.postSize}` });
  out.push({ swatch: c.diagramStairs, label: `${i.footing === "diamond" ? "Diamond Pier footings" : '12" x 36" concrete footings'}${plan.stairs ? " · stair treads & landing pads" : ""}` });
  if (plan.rail || plan.stairs?.rail) out.push({ swatch: c.success, label: "Railing, stair rail & landing guards" });
  out.push({ swatch: EARTH, label: "Soil below grade" });
  if (plan.stairs?.landings.some((l) => l.heightIn > 1)) out.push({ swatch: c.info, thin: true, label: "#n under a landing post = footing number in the footing table" });
  return out;
}

export function buildElevation(plan: DeckPlan, view: View, c: ThemeColors) {
  const i = plan.input;
  const H = i.heightIn;
  const h = (p: Pt) => (view === "front" ? p.x : p.y);
  const jd = depthOf(plan.joistSize);
  const bd = depthOf(plan.beamSize);
  const pw = plan.postSize === "6x6" ? 5.5 : 3.5;
  const jTop = H - DECK_T;
  const jBot = jTop - jd;
  const bBot = jBot - bd;
  const deckColor = plan.finish?.frame.hex ?? c.diagramFrame;
  const houseWall = view === "side" && showsHouse(plan);

  // Horizontal extents: deck, stairs, landings, plus room for the house wall.
  const st = plan.stairs;
  const extra = st ? [...st.flights.flatMap((f) => [f.a, f.b, { x: f.b.x + f.out.x * f.runIn, y: f.b.y + f.out.y * f.runIn }]), ...st.landings.flatMap((l) => l.corners)] : [];
  const span = view === "front" ? plan.shape.totalW : plan.shape.totalD;
  const hMin = Math.min(0, ...extra.map(h)) - (houseWall ? 18 : 0);
  const hMax = Math.max(span, ...extra.map(h));
  const zTop = H + RAIL_H + 6;
  const zBot = -FOOT_D - 6;
  const R = Math.max(hMax - hMin, zTop - zBot);
  const u = R / 100;
  const pad = R * 0.1;
  const vbW = hMax - hMin + pad * 2;
  const vbH = zTop - zBot + pad * 2.2;
  const X = (v: number) => v - hMin + pad;
  const Y = (z: number) => zTop - z + pad;
  const P: Prim[] = [];
  const line = (h1: number, z1: number, h2: number, z2: number, stroke: string, w: number, dash?: string) => P.push({ t: "line", x1: X(h1), y1: Y(z1), x2: X(h2), y2: Y(z2), stroke, w, dash });
  const box = (h0: number, h1: number, z0: number, z1: number, fill: string, sw = u * 0.3) =>
    P.push({ t: "rect", x: X(Math.min(h0, h1)), y: Y(Math.max(z0, z1)), w: Math.abs(h1 - h0), h: Math.abs(z1 - z0), fill, stroke: c.onDiagram, sw });
  const text = (hh: number, z: number, s: string, size = u * 3.2, rotate?: number) => P.push({ t: "text", x: X(hh), y: Y(z), text: s, size, fill: c.onDiagram, rotate });

  // Grade and soil
  P.push({ t: "rect", x: X(hMin) - pad, y: Y(0), w: vbW + pad, h: FOOT_D + 6, fill: EARTH });
  line(hMin - pad, 0, hMax + pad, 0, c.onDiagram, u * 0.5);

  // Posts on footings; one per distinct position in this view.
  const diamond = i.footing === "diamond";
  const footingAt = (hh: number) => (diamond ? box(hh - 7, hh + 7, -2, 6, c.diagramStairs) : box(hh - 6, hh + 6, -FOOT_D, 0, c.diagramStairs));
  const postAt = (hh: number, z: number, w = pw) => {
    footingAt(hh);
    box(hh - w / 2, hh + w / 2, 0, z, c.info);
  };
  const seen = new Set<number>();
  plan.frames.forEach((f) =>
    f.posts.forEach((p) => {
      const k = Math.round(h(p));
      if (seen.has(k)) return;
      seen.add(k);
      postAt(h(p), bBot);
    }),
  );

  plan.frames.forEach((f) => {
    // A cross section (joists running left-right) shows its joist profile in the front view and its rim in the side view.
    const profile = (view === "side") !== f.cross;
    const real = (b: number) => (f.cross ? frameToReal(f, 0, b).x : frameToReal(f, 0, b).y); // framing "along" coordinate → this view's h
    const [r0, r1] = [real(f.ts.y), real(f.ts.y + f.ts.d)].sort((m, n) => m - n);
    const [a0, a1] = [f.ts.x, f.ts.x + f.ts.w];
    if (!profile) {
      if (f.beamYs.length) box(a0, a1, bBot, jBot, c.diagramMuted); // beam face
      box(a0, a1, jBot, jTop, c.diagramFill); // rim joist
    } else {
      box(r0, r1, jBot, jTop, c.diagramFill); // joist side
      f.beamYs.forEach((y) => box(real(y) - 1.5, real(y) + 1.5, bBot, jBot, c.diagramMuted)); // beam ends (2-ply)
      if (f.s.support === "ledger") {
        const at = real(f.ts.y);
        const out = (f.cross && f.s.flip) || f.s.flipY ? 1.5 : -1.5;
        box(at, at + out, jBot, jTop, c.brand); // ledger
        if (f.s.frontLedger) box(real(f.ts.y + f.ts.d), real(f.ts.y + f.ts.d) + 1.5, jBot, jTop, c.brand);
      }
    }
    // Angled beams show as a beam face over the stretch they cover in this view.
    if (f === plan.frames[0])
      plan.shape.cuts.filter((t) => t.house).forEach((t) => {
        const [lo, hi] = [h(t.a), h(t.b)].sort((m, n) => m - n);
        if (hi - lo > 1) box(lo, hi, jBot, jTop, c.brand); // angled ledger on a 45° house wall
      });
    f.angled.forEach(([a, b]) => {
      const [lo, hi] = [h(a), h(b)].sort((m, n) => m - n);
      if (hi - lo > 1) box(lo, hi, bBot, jBot, c.diagramMuted);
    });
  });
  // Decking surface across the full outline in this view
  plan.frames.forEach((f) => {
    const [a, b] = view === "front" ? [f.s.x, f.s.x + f.s.w] : [f.s.y, f.s.y + f.s.d];
    box(a, b, jTop, H, deckColor);
  });

  if (houseWall) {
    box(-14, -1.5, 0, zTop, c.diagramFill);
    for (let z = 6; z < zTop; z += u * 3) line(-14, z, -1.5, z + u * 2.5, c.diagramMuted, u * 0.3);
    text(-8, zTop / 2, "HOUSE", u * 3, -90);
  }

  // Railing: runs that lie along this view get rails + balusters, runs pointing at the viewer show as a post.
  const railColor = c.success;
  plan.rail?.runs.forEach((r) => {
    const a = h(r.a);
    const b = h(r.b);
    if (Math.abs(b - a) < 1) return;
    const [lo, hi] = a < b ? [a, b] : [b, a];
    line(lo, H + RAIL_H, hi, H + RAIL_H, railColor, u * 0.9);
    line(lo, H + 3.5, hi, H + 3.5, railColor, u * 0.5);
    for (let x = lo + 5; x < hi - 2; x += 5) line(x, H + 3.5, x, H + RAIL_H, railColor, u * 0.25);
  });
  const railPosts = new Set<number>();
  plan.rail?.posts.forEach((p) => {
    const k = Math.round(h(p));
    if (railPosts.has(k)) return;
    railPosts.add(k);
    box(h(p) - 1.75, h(p) + 1.75, jBot, H + RAIL_H + 2, railColor, u * 0.2);
  });

  // Stairs: a flight running across the view shows its stepped profile; one coming toward the viewer shows tread faces.
  if (st) {
    let top = H;
    st.flights.forEach((f) => {
      const across = view === "front" ? Math.abs(f.out.x) > 0.5 : Math.abs(f.out.y) > 0.5;
      const r = f.riseIn / f.risers; // riseIn is the flight's total rise
      const bottom = top - f.riseIn;
      if (across) {
        const dir = (view === "front" ? f.out.x : f.out.y) > 0 ? 1 : -1;
        const h0 = h(f.a);
        const tr = f.treads ? f.runIn / f.treads : 0;
        const pts: Pt[] = [{ x: X(h0), y: Y(top) }];
        for (let k = 1; k <= f.risers; k++) {
          const hh = h0 + dir * (k - 1) * tr;
          pts.push({ x: X(hh), y: Y(top - k * r) });
          if (k < f.risers) pts.push({ x: X(hh + dir * tr), y: Y(top - k * r) });
        }
        pts.push({ x: X(h0 + dir * (f.risers - 1) * tr), y: Y(bottom) });
        P.push({ t: "poly", pts, fill: c.diagramStairs, stroke: c.onDiagram, sw: u * 0.3 });
        if (st.rail) {
          // Handrail 36" above the tread nosings, with a post at each end of the flight.
          const hEnd = h0 + dir * (f.risers - 1) * tr;
          line(h0, top + RAIL_H, hEnd, bottom + r + RAIL_H, railColor, u * 0.9);
          box(h0 - 1.75, h0 + 1.75, top - r, top + RAIL_H + 2, railColor, u * 0.2);
          box(hEnd - 1.75, hEnd + 1.75, bottom, bottom + r + RAIL_H + 2, railColor, u * 0.2);
        }
      } else {
        const [lo, hi] = [Math.min(h(f.a), h(f.b)), Math.max(h(f.a), h(f.b))];
        for (let k = 1; k < f.risers; k++) box(lo, hi, top - k * r - DECK_T, top - k * r, c.diagramStairs);
        line(lo, top, lo, bottom, c.onDiagram, u * 0.6);
        line(hi, top, hi, bottom, c.onDiagram, u * 0.6);
        if (st.rail) [lo, hi].forEach((x) => box(x - 1.75, x + 1.75, bottom, top + RAIL_H + 2, railColor, u * 0.2)); // stair rail posts face-on
      }
      top = bottom;
    });
    st.landings.forEach((l) => {
      const xs = l.corners.map(h);
      const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
      if (l.heightIn <= 1) return box(lo, hi, 0, 4, c.diagramStairs); // pad at grade
      const lBot = l.heightIn - DECK_T - 7.25;
      box(lo, hi, lBot, l.heightIn, c.diagramFill);
      box(lo, hi, l.heightIn - DECK_T, l.heightIn, deckColor);
      if (st.rail) {
        // Landing guard: top + bottom rail and balusters across the landing, posts at both ends.
        line(lo, l.heightIn + RAIL_H, hi, l.heightIn + RAIL_H, railColor, u * 0.9);
        line(lo, l.heightIn + 3.5, hi, l.heightIn + 3.5, railColor, u * 0.5);
        for (let x = lo + 5; x < hi - 2; x += 5) line(x, l.heightIn + 3.5, x, l.heightIn + RAIL_H, railColor, u * 0.25);
        [lo + 1.75, hi - 1.75].forEach((x) => box(x - 1.75, x + 1.75, lBot, l.heightIn + RAIL_H + 2, railColor, u * 0.2));
      }
    });
  }

  // Landing posts on their own footings, numbered to match the footing table (footings that line up share a label).
  if (st?.landings.length) {
    const groups = new Map<number, { hh: number; top: number; nums: number[] }>();
    footingPoints(plan)
      .filter((f) => f.kind === "landing")
      .forEach((f) => {
        const l = st.landings.find((q) => {
          const xs = q.corners.map((p) => p.x);
          const ys = q.corners.map((p) => p.y);
          return f.x >= Math.min(...xs) - 1 && f.x <= Math.max(...xs) + 1 && f.y >= Math.min(...ys) - 1 && f.y <= Math.max(...ys) + 1;
        });
        if (!l || l.heightIn <= 1) return;
        const hh = h(f);
        const k = Math.round(hh);
        const g = groups.get(k) ?? { hh, top: l.heightIn - DECK_T - 7.25, nums: [] };
        g.top = Math.max(g.top, l.heightIn - DECK_T - 7.25);
        g.nums.push(f.n);
        groups.set(k, g);
      });
    groups.forEach((g) => {
      postAt(g.hh, g.top, 3.5);
      P.push({ t: "text", x: X(g.hh), y: Y(diamond ? -2 : -FOOT_D) + u * 3.6, text: g.nums.map((n) => `#${n}`).join(" "), size: u * 2.8, fill: c.info });
    });
  }

  // Dimensions: deck height on the right, overall length below grade.
  const dx = hMax + pad * 0.5;
  line(dx, 0, dx, H, c.brand, u * 0.5);
  line(dx - u * 2, 0, dx + u * 2, 0, c.brand, u * 0.5);
  line(dx - u * 2, H, dx + u * 2, H, c.brand, u * 0.5);
  text(dx + u * 3, H / 2, ftIn(H), u * 3.4, -90);
  const dz = zBot - pad * 0.4;
  line(0, dz, span, dz, c.brand, u * 0.5);
  line(0, dz - u * 2, 0, dz + u * 2, c.brand, u * 0.5);
  line(span, dz - u * 2, span, dz + u * 2, c.brand, u * 0.5);
  text(span / 2, dz - u * 4, ftIn(span), u * 3.4);

  // Callouts
  text((hMin + hMax) / 2, zTop + u * 1, `${plan.joistSize} joists @ ${i.joistSpacing}" OC · ${plan.beamSize} beam · ${plan.postSize} posts · ${diamond ? "Diamond Pier footings" : '12" x 36" footings'}`, u * 2.6);
  if (bBot < 6) {
    P.push({ t: "text", x: X((hMin + hMax) / 2), y: Y(zBot) + pad * 0.2, text: "LOW DECK: BEAM WON'T CLEAR GRADE · USE A FLUSH BEAM", size: u * 2.6, fill: c.error });
  }
  text(hMin - pad * 0.5, u * 1.5, "GRADE", u * 2.4);
  return { vbW, vbH, prims: P };
}
