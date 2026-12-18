// AUTO-COPIED from frontend/src/custom-shape.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
// Custom deck outlines: the user enters every side (length + the turn that follows it) and taps which sides are house walls.
// Turns are 90° or 45°, left or right. The outline is turned so the first house wall sits at the top (joists run off it),
// split into rectangles for framing, and each 45° side becomes a corner cut like the angled-corner option.
import type { Cut, Edge, Pt, Section } from "@/src/deck";
import { ftIn } from "@/src/deck";

export type Turn = "R90" | "L90" | "R45" | "L45";
export type CustomSide = { len: number; turn: Turn; house: boolean };
export const TURNS: { value: Turn; label: string }[] = [
  { value: "R90", label: "Right 90°" },
  { value: "L90", label: "Left 90°" },
  { value: "R45", label: "Right 45°" },
  { value: "L45", label: "Left 45°" },
];
const STEP: Record<Turn, number> = { R90: 2, L90: -2, R45: 1, L45: -1 };
const R2 = Math.SQRT1_2;
// Heading 0 = right, then clockwise on screen (y grows downward) in 45° steps.
const HEAD: Pt[] = [{ x: 1, y: 0 }, { x: R2, y: R2 }, { x: 0, y: 1 }, { x: -R2, y: R2 }, { x: -1, y: 0 }, { x: -R2, y: -R2 }, { x: 0, y: -1 }, { x: R2, y: -R2 }];

export const DEFAULT_CUSTOM: CustomSide[] = [
  { len: 192, turn: "R90", house: true },
  { len: 144, turn: "R90", house: false },
  { len: 192, turn: "R90", house: false },
  { len: 144, turn: "R90", house: false },
];

export const encodeCustom = (sides: CustomSide[]) => sides.map((s) => `${Math.round(s.len * 100) / 100}:${s.turn}:${s.house ? 1 : 0}`).join("|");
export function parseCustom(v?: string): CustomSide[] {
  if (!v) return [];
  return v.split("|").flatMap((part) => {
    const [len, turn, house] = part.split(":");
    const n = Number(len);
    return n > 0 && turn in STEP ? [{ len: n, turn: turn as Turn, house: house === "1" }] : [];
  });
}

// Heading of each side: odd headings are 45° sides (they can't be house walls).
export const sideHeadings = (sides: CustomSide[]) => {
  let h = 0;
  return sides.map((s) => {
    const cur = h;
    h = (((h + STEP[s.turn]) % 8) + 8) % 8;
    return cur;
  });
};

// Points as entered (start at 0,0 heading right); the last point should land back on the start.
export function tracePoints(sides: CustomSide[]): Pt[] {
  const hs = sideHeadings(sides);
  const pts: Pt[] = [{ x: 0, y: 0 }];
  sides.forEach((s, k) => {
    const p = pts[pts.length - 1];
    pts.push({ x: p.x + HEAD[hs[k]].x * s.len, y: p.y + HEAD[hs[k]].y * s.len });
  });
  return pts;
}

// Traced points with the small (≤ 1") closing gap absorbed: x by a 45° side (else the last left-right side), y by a 45° side
// (else the last front-back side). Only that side's length changes, so square sides stay square.
function closedPoints(sides: CustomSide[]): Pt[] {
  const pts = tracePoints(sides);
  const hs = sideHeadings(sides);
  const g = pts[pts.length - 1];
  const diag = hs.findIndex((h) => h % 2 === 1);
  const lastOf = (want: number[]) => hs.reduce((m, h, k) => (want.includes(h) ? k : m), -1);
  const kx = diag >= 0 ? diag : lastOf([0, 4]);
  const ky = diag >= 0 ? diag : lastOf([2, 6]);
  return pts.slice(0, sides.length).map((p, j) => ({ x: kx >= 0 && j > kx ? p.x - g.x : p.x, y: ky >= 0 && j > ky ? p.y - g.y : p.y }));
}

const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const segsCross = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0.01 && d2 < -0.01) || (d1 < -0.01 && d2 > 0.01)) && ((d3 > 0.01 && d4 < -0.01) || (d3 < -0.01 && d4 > 0.01));
};

export function customError(sides: CustomSide[], attached: boolean): string | null {
  if (sides.length < 3) return "Add at least 3 sides.";
  if (sides.some((s) => s.len < 12)) return "Each side must be at least 1 ft long.";
  if (sides.some((s) => s.len > 1200)) return "Max length is 100 ft per side.";
  const pts = tracePoints(sides);
  const end = pts[pts.length - 1];
  const gap = Math.hypot(end.x, end.y);
  if (gap > 1) {
    const dx = Math.abs(end.x) > 0.5 ? `${ftIn(Math.abs(end.x))} to the ${end.x > 0 ? "right" : "left"}` : "";
    const dy = Math.abs(end.y) > 0.5 ? `${ftIn(Math.abs(end.y))} ${end.y > 0 ? "down" : "up"}` : "";
    return `The outline doesn't close: the last side ends ${[dx, dy].filter(Boolean).join(" and ")} from where side 1 starts.`;
  }
  const n = sides.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 2; b < n; b++) {
      if (a === 0 && b === n - 1) continue;
      if (segsCross(pts[a], pts[a + 1], pts[b], pts[b + 1])) return `Sides ${a + 1} and ${b + 1} cross each other.`;
    }
  if (attached && !sides.some((s) => s.house)) return "Tap at least one side as the house wall, or choose Freestanding.";
  return null;
}

// Full geometry for a valid outline: final polygon, its edges, framing rectangles and 45° corner cuts.
export function customGeometry(sides: CustomSide[], attached: boolean) {
  const n = sides.length;
  let pts = closedPoints(sides);
  const heads = sideHeadings(sides);
  let sideOf = sides.map((_, k) => k); // polygon edge -> user's side index
  const area = pts.reduce((a, p, k) => a + p.x * pts[(k + 1) % n].y - pts[(k + 1) % n].x * p.y, 0);
  if (area < 0) {
    // Entered counter-clockwise: walk it the other way so every edge's outside normal is (dy, -dx).
    pts = [...pts].reverse();
    sideOf = pts.map((_, j) => (2 * n - 2 - j) % n);
  }
  const house = (j: number) => sides[sideOf[j]].house;
  // Turn the outline so the first house wall faces back (top of the drawing).
  // A square house wall decides; with only 45° house walls, turn so one faces back-left or back-right.
  const square = (j: number) => Math.abs(pts[j].x - pts[(j + 1) % n].x) < 0.01 || Math.abs(pts[j].y - pts[(j + 1) % n].y) < 0.01;
  const hj = [pts.findIndex((_, j) => house(j) && square(j)), pts.findIndex((_, j) => house(j))].find((j) => j >= 0) ?? -1;
  if (hj >= 0) {
    const a = pts[hj];
    const b = pts[(hj + 1) % n];
    const out = { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) };
    const rot = (p: Pt): Pt => (out.y === 1 ? { x: -p.x, y: -p.y } : out.y === 0 && out.x === -1 ? { x: -p.y, y: p.x } : out.y === 0 && out.x === 1 ? { x: p.y, y: -p.x } : p);
    pts = pts.map(rot);
  }
  const minX = Math.min(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const snap = (v: number) => Math.round(v * 16) / 16;
  pts = pts.map((p) => ({ x: snap(p.x - minX), y: snap(p.y - minY) }));

  const edges: Edge[] = [];
  const cuts: Cut[] = [];
  const rect: Pt[] = []; // outline with 45° sides squared off
  pts.forEach((a, j) => {
    const b = pts[(j + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const diag = heads[sideOf[j]] % 2 === 1; // from the entered turns, not the (gap-adjusted) coordinates
    const out = diag ? { x: (b.y - a.y) / len, y: -(b.x - a.x) / len } : { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) };
    const no = sideOf[j] + 1;
    edges.push({ key: diag ? `angle-side-${no}` : `side-${no}`, label: diag ? `SIDE ${no} (45°)` : `SIDE ${no}`, a, b, out, house: attached && house(j), len, vertical: Math.abs(a.x - b.x) < 0.01 });
    rect.push(a);
    if (diag) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const v = [{ x: b.x, y: a.y }, { x: a.x, y: b.y }].find((c) => (c.x - mid.x) * out.x + (c.y - mid.y) * out.y > 0)!;
      rect.push(v);
      cuts.push({ idx: 100 + j, v, a, b, c: Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y)), label: `Side ${no}`, house: attached && house(j) });
    }
  });

  // Vertical slabs of the squared outline become framing rectangles (joists run front-back off the top edge).
  const hEdges = rect.flatMap((a, k) => {
    const b = rect[(k + 1) % rect.length];
    return Math.abs(a.y - b.y) < 0.01 && Math.abs(a.x - b.x) > 0.01 ? [{ y: a.y, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) }] : [];
  });
  const xs = [...new Set(rect.map((p) => p.x))].sort((p, q) => p - q);
  const houseAt = (y: number, x0: number, x1: number, outY: number) =>
    edges.some((e) => e.house && Math.abs(e.a.y - y) < 0.01 && Math.abs(e.b.y - y) < 0.01 && e.out.y === outY && Math.min(e.a.x, e.b.x) <= x0 + 0.01 && Math.max(e.a.x, e.b.x) >= x1 - 0.01);
  const houseTop = (y: number, x0: number, x1: number) => houseAt(y, x0, x1, -1);
  const sections: Section[] = [];
  for (let k = 0; k < xs.length - 1; k++) {
    const [x0, x1] = [xs[k], xs[k + 1]];
    if (x1 - x0 < 0.5) continue;
    const xm = (x0 + x1) / 2;
    const ys = hEdges.filter((e) => e.x0 < xm && e.x1 > xm).map((e) => e.y).sort((p, q) => p - q);
    for (let m = 0; m + 1 < ys.length; m += 2) {
      const [y0, y1] = [ys[m], ys[m + 1]];
      const top = attached && houseTop(y0, x0, x1);
      const bottom = attached && houseAt(y1, x0, x1, 1);
      const support: Section["support"] = top || bottom ? "ledger" : "free";
      // House on the front edge: a second ledger there (house at the back too), or the deck hangs off it alone (flipped).
      const extra = top && bottom ? { frontLedger: true } : !top && bottom ? { flipY: true } : {};
      const prev = sections.find(
        (s) => Math.abs(s.x + s.w - x0) < 0.01 && Math.abs(s.y - y0) < 0.01 && Math.abs(s.y + s.d - y1) < 0.01 && s.support === support && !!s.frontLedger === !!extra.frontLedger && !!s.flipY === !!extra.flipY,
      );
      if (prev) prev.w = x1 - prev.x;
      else sections.push({ name: "part", x: x0, y: y0, w: x1 - x0, d: y1 - y0, support, ...extra });
    }
  }
  // Sections not hung on a back wall but sitting beside a left/right house wall turn their joists to run off that wall
  // (ledger along the shared stretch, measured from the section's back edge), saving a beam line and its footings.
  if (attached)
    sections.forEach((s) => {
      if (s.support !== "free" || s.flipY) return;
      for (const side of [-1, 1] as const) {
        const x = side === -1 ? s.x : s.x + s.w;
        const e = edges.find((q) => q.house && q.vertical && Math.abs(q.a.x - x) < 0.01 && q.out.x === side && Math.min(q.a.y, q.b.y) <= s.y + 0.5 && Math.max(q.a.y, q.b.y) > s.y + 12);
        if (!e) continue;
        Object.assign(s, { support: "ledger", cross: true, flip: side === 1, ledgerIn: Math.min(Math.max(e.a.y, e.b.y), s.y + s.d) - s.y });
        return;
      }
    });
  const main = sections.find((s) => s.support === "ledger" && !s.cross) ?? sections.reduce((m, s) => (s.w * s.d > m.w * m.d ? s : m), sections[0]);
  main.name = "main";
  const totalW = Math.max(...pts.map((p) => p.x));
  const totalD = Math.max(...pts.map((p) => p.y));
  return { sections, outline: pts, edges, totalW, totalD, cornerOptions: [] as { idx: number; label: string; maxIn: number }[], cuts };
}
