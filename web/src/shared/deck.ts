// AUTO-COPIED from frontend/src/deck.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
import { customGeometry, type CustomSide } from "@/src/custom-shape";
import type { Finish } from "@/src/trex";
// Deck framing + material calculator (imperial, rectangular & L-shaped decks).
// Simplified prescriptive rules; always verify with local building codes.

export type Shape = "rect" | "l" | "u" | "wrap" | "corner" | "custom"; // u = two front wings, wrap = two side wings, corner = wraps around a house corner
export const SHAPE_LABEL: Record<Shape, string> = { rect: "Rectangle", l: "L-shape", u: "U-shape", wrap: "Double Wing", corner: "Wraparound", custom: "Custom" };
export type WingPos = "front-left" | "front-right" | "side-left" | "side-right";
export type JoistSize = "2x8" | "2x10" | "2x12";
export type Railing = "none" | "wood" | "aluminum";
export type StairSide = string; // "none" or an outline edge key (front, left, wing-front, ...)
export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; d: number };

export type ShapeInput = {
  shape: Shape;
  wingPos: WingPos;
  widthIn: number; // main section, along the house (inches)
  depthIn: number; // main section, projection away from house (inches)
  wingWidthIn: number; // wing, left-right extent
  wingDepthIn: number; // wing, front-back extent (U / wrap: left wing)
  wing2WidthIn?: number; // U / wrap: right wing
  wing2DepthIn?: number;
  attached: boolean; // ledger-attached to house vs freestanding
  corners?: Record<number, number>; // outer corner index (see cornerOptions) -> 45° cut length along each side (in)
  custom?: CustomSide[]; // custom shape: every side with its following turn and house flag
};

// ---------- angled corners ----------
export type Cut = { idx: number; v: Pt; a: Pt; b: Pt; c: number; label: string ; house?: boolean }; // house: this 45° side is a house wall (custom outlines) carrying an angled ledger
// Corner triangle cut off the rectangle; grow > 0 pushes the hypotenuse inward (field boards stop at the angled frame).
export const cutTri = (t: Cut, grow = 0): Pt[] => {
  const k = (t.c + grow) / t.c;
  return [t.v, { x: t.v.x + (t.a.x - t.v.x) * k, y: t.v.y + (t.a.y - t.v.y) * k }, { x: t.v.x + (t.b.x - t.v.x) * k, y: t.v.y + (t.b.y - t.v.y) * k }];
};
// Interval a triangle covers on the line y=at (horizontal) or x=at.
function spanOnLine(tri: Pt[], horizontal: boolean, at: number): [number, number] | null {
  const vals: number[] = [];
  for (let k = 0; k < 3; k++) {
    const p = tri[k];
    const q = tri[(k + 1) % 3];
    const [pa, qa, pb, qb] = horizontal ? [p.y, q.y, p.x, q.x] : [p.x, q.x, p.y, q.y];
    if (pa !== qa && (pa - at) * (qa - at) <= 0) vals.push(pb + ((qb - pb) * (at - pa)) / (qa - pa));
  }
  return vals.length >= 2 ? [Math.min(...vals), Math.max(...vals)] : null;
}
export const cutsAt = (tris: Pt[][], horizontal: boolean, at: number): [number, number][] =>
  tris.map((t) => spanOnLine(t, horizontal, at)).filter((x): x is [number, number] => !!x && x[1] - x[0] > 0.01);
// Remove the parts of segments that fall inside any triangle.
export function clipSegs(segs: Seg[], tris: Pt[][]): Seg[] {
  let out = segs;
  for (const tri of tris) {
    const next: Seg[] = [];
    for (const g of out) {
      const d = { x: g.x1 - g.x0, y: g.y1 - g.y0 };
      let t0 = 0;
      let t1 = 1;
      let ok = true;
      for (let k = 0; k < 3; k++) {
        const p = tri[k];
        const q = tri[(k + 1) % 3];
        const r = tri[(k + 2) % 3];
        const nx = -(q.y - p.y);
        const ny = q.x - p.x;
        const side = Math.sign(nx * (r.x - p.x) + ny * (r.y - p.y)) || 1;
        const f0 = side * (nx * (g.x0 - p.x) + ny * (g.y0 - p.y));
        const fd = side * (nx * d.x + ny * d.y);
        if (Math.abs(fd) < 1e-9) {
          if (f0 < 0) ok = false;
          continue;
        }
        const t = -f0 / fd;
        if (fd > 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
      }
      if (!ok || t1 - t0 <= 1e-6) {
        next.push(g);
        continue;
      }
      if (t0 > 1e-6) next.push({ x0: g.x0, y0: g.y0, x1: g.x0 + d.x * t0, y1: g.y0 + d.y * t0 });
      if (t1 < 1 - 1e-6) next.push({ x0: g.x0 + d.x * t1, y0: g.y0 + d.y * t1, x1: g.x1, y1: g.y1 });
    }
    out = next.filter((g) => Math.hypot(g.x1 - g.x0, g.y1 - g.y0) > 0.5);
  }
  return out;
}
export function encodeCorners(c: Record<number, number>) {
  return Object.entries(c).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${Math.round(v)}`).join(",");
}
export function parseCorners(s?: string): Record<number, number> {
  const out: Record<number, number> = {};
  (s ?? "").split(",").forEach((p) => {
    const [k, v] = p.split(":").map(Number);
    if (Number.isFinite(k) && v > 0) out[k] = v;
  });
  return out;
}

export type DeckInput = ShapeInput & {
  heightIn: number; // deck surface height above grade (inches)
  joistSpacing: 12 | 16 | 24; // inches on-center
  joistSize: JoistSize;
  boardType: "composite" | "wood";
  railing: Railing;
  footing: "concrete" | "diamond";
  stairSide: StairSide;
  stairPos: "start" | "center" | "end"; // horizontal edges: left→right; vertical edges: back(house)→front
  stairWidth: 36 | 48 | 60;
  stairFrame?: boolean; // picture-frame each tread on 3 sides (nosing + both ends)
  rainEscape?: boolean; // Trex RainEscape under-deck drainage
  landings: StairLandings;
  pattern?: Pattern; // decking layout; default straight
};

export type Pattern = "straight" | "diagonal" | "herringbone";
export const PATTERN_LABEL: Record<Pattern, string> = { straight: "Straight", diagonal: "Diagonal 45°", herringbone: "Herringbone" };
const PATTERN_WASTE: Record<Pattern, number> = { straight: 0.1, diagonal: 0.15, herringbone: 0.2 };
const HERRINGBONE_BAND_IN = 48; // target width of each zig-zag band; seams sit on doubled joists

export type Turn = "straight" | "left" | "right";
export type LandingIn = { lenIn: number; depthIn: number }; // len = across the stairs, depth = walking direction
// turn: which way the stairs leave the landing, seen walking down (top: straight = out the far side).
export type StairLandings = { top: (LandingIn & { turn: Turn }) | null; mid: (LandingIn & { turn: Turn }) | null; bottom: LandingIn | null };
export const NO_LANDINGS: StairLandings = { top: null, mid: null, bottom: null };

// URL/saved-build encoding: "len,depth" (inches); middle adds ",turn". Empty = no landing.
const parseLanding = (v?: string): LandingIn | null => {
  const [l, d] = (v ?? "").split(",").map(Number);
  return l > 0 && d > 0 ? { lenIn: l, depthIn: d } : null;
};
const parseTurn = (v?: string): Turn => {
  const t = (v ?? "").split(",")[2];
  return t === "left" || t === "right" ? t : "straight";
};
export function parseLandings(lt?: string, lm?: string, lb?: string): StairLandings {
  const top = parseLanding(lt);
  const mid = parseLanding(lm);
  return { top: top ? { ...top, turn: parseTurn(lt) } : null, mid: mid ? { ...mid, turn: parseTurn(lm) } : null, bottom: parseLanding(lb) };
}
export function encodeLandings(l: StairLandings) {
  return {
    lt: l.top ? `${l.top.lenIn},${l.top.depthIn},${l.top.turn}` : "",
    lm: l.mid ? `${l.mid.lenIn},${l.mid.depthIn},${l.mid.turn}` : "",
    lb: l.bottom ? `${l.bottom.lenIn},${l.bottom.depthIn}` : "",
  };
}

// cross: joists run left-right (off a side house wall) instead of front-back; flip: the house wall is on the section's right side.
// ledgerIn: ledger length when only part of the supported side is on the house.
export type Section = Rect & { name: "main" | "wing" | "wing2" | "part"; support: "ledger" | "hung" | "free"; cross?: boolean; flip?: boolean; ledgerIn?: number; frontLedger?: boolean; flipY?: boolean };
// frontLedger: the front edge is a house wall too (joists end on a second ledger); flipY: the only house wall is the front edge.
export type Edge = { key: string; label: string; a: Pt; b: Pt; out: Pt; house: boolean; len: number; vertical: boolean };

const DIRS = { front: { x: 0, y: 1 }, back: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const inside = (r: Rect, p: Pt) => p.x >= r.x - 0.01 && p.x <= r.x + r.w + 0.01 && p.y >= r.y - 0.01 && p.y <= r.y + r.d + 0.01;

// Main section touches the house along y=0; an optional wing makes the L.
export function deckShape(i: ShapeInput) {
  if (i.shape === "custom") return customGeometry(i.custom ?? [], i.attached);
  const { widthIn: W, depthIn: D, attached } = i;
  const ww = i.wingWidthIn;
  const wd = i.wingDepthIn;
  const isL = i.shape === "l";
  const w2 = i.wing2WidthIn ?? 0;
  const d2 = i.wing2DepthIn ?? 0;
  const main: Section = { name: "main", x: (isL && i.wingPos === "side-left") || i.shape === "wrap" ? ww : 0, y: 0, w: W, d: D, support: attached ? "ledger" : "free" };
  let wing: Section | null = null;
  let wing2: Section | null = null;
  let poly: Pt[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D }, { x: 0, y: D }];
  if (i.shape === "u") {
    // Front wings at both ends of the main front edge, hung off the main front beam.
    wing = { name: "wing", x: 0, y: D, w: ww, d: wd, support: "hung" };
    wing2 = { name: "wing2", x: W - w2, y: D, w: w2, d: d2, support: "hung" };
    poly = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D + d2 }, { x: W - w2, y: D + d2 }, { x: W - w2, y: D }, { x: ww, y: D }, { x: ww, y: D + wd }, { x: 0, y: D + wd }];
  } else if (i.shape === "wrap") {
    // Side wings off both ends of the main deck, along the house.
    wing = { name: "wing", x: 0, y: 0, w: ww, d: wd, support: main.support };
    wing2 = { name: "wing2", x: ww + W, y: 0, w: w2, d: d2, support: main.support };
    const R = ww + W + w2;
    poly = [{ x: 0, y: 0 }, { x: R, y: 0 }, { x: R, y: d2 }, { x: ww + W, y: d2 }, { x: ww + W, y: D }, { x: ww, y: D }, { x: ww, y: wd }, { x: 0, y: wd }];
  } else if (i.shape === "corner") {
    // Wraps around an outside corner of the house: main deck on the back wall (ledger at y = wd),
    // side section runs along the house side wall and past the corner, its joists perpendicular to that wall
    // (ledger on the side wall; past the corner they hang from the main deck's doubled end joist).
    main.y = wd;
    if (i.wingPos === "side-left") {
      main.x = ww;
      wing = { name: "wing", x: 0, y: 0, w: ww, d: wd + D, support: attached ? "ledger" : "free", cross: true, flip: true, ledgerIn: wd };
      poly = [{ x: 0, y: 0 }, { x: ww, y: 0 }, { x: ww, y: wd }, { x: ww + W, y: wd }, { x: ww + W, y: wd + D }, { x: 0, y: wd + D }];
    } else {
      wing = { name: "wing", x: W, y: 0, w: ww, d: wd + D, support: attached ? "ledger" : "free", cross: true, ledgerIn: wd };
      poly = [{ x: 0, y: wd }, { x: W, y: wd }, { x: W, y: 0 }, { x: W + ww, y: 0 }, { x: W + ww, y: wd + D }, { x: 0, y: wd + D }];
    }
  } else if (isL) {
    if (i.wingPos === "front-left") {
      wing = { name: "wing", x: 0, y: D, w: ww, d: wd, support: "hung" };
      poly = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D }, { x: ww, y: D }, { x: ww, y: D + wd }, { x: 0, y: D + wd }];
    } else if (i.wingPos === "front-right") {
      wing = { name: "wing", x: W - ww, y: D, w: ww, d: wd, support: "hung" };
      poly = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D + wd }, { x: W - ww, y: D + wd }, { x: W - ww, y: D }, { x: 0, y: D }];
    } else if (i.wingPos === "side-left") {
      wing = { name: "wing", x: 0, y: 0, w: ww, d: wd, support: main.support };
      poly = [{ x: 0, y: 0 }, { x: ww + W, y: 0 }, { x: ww + W, y: D }, { x: ww, y: D }, { x: ww, y: wd }, { x: 0, y: wd }];
    } else {
      wing = { name: "wing", x: W, y: 0, w: ww, d: wd, support: main.support };
      poly = [{ x: 0, y: 0 }, { x: W + ww, y: 0 }, { x: W + ww, y: wd }, { x: W, y: wd }, { x: W, y: D }, { x: 0, y: D }];
    }
  }
  const sections = [main, ...(wing ? [wing] : []), ...(wing2 ? [wing2] : [])];
  const two = !!wing2;
  // Which wing (if any) a point belongs to, outside the main section.
  const wingOf = (p: Pt) => (inside(main, p) ? null : wing && inside(wing, p) ? wing : wing2 && inside(wing2, p) ? wing2 : null);
  const wingWord = (sec: Section | null) => (!sec ? "" : i.shape === "corner" ? "Side" : !two ? "Wing" : sec.name === "wing" ? "Left wing" : "Right wing");
  poly = poly.filter((p, k) => {
    const n = poly[(k + 1) % poly.length];
    return Math.abs(p.x - n.x) > 0.01 || Math.abs(p.y - n.y) > 0.01;
  });
  const totalW = Math.max(...sections.map((s) => s.x + s.w));
  const totalD = Math.max(...sections.map((s) => s.y + s.d));
  const edgeDir = (a: Pt, b: Pt) => {
    const out = { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) };
    return (Object.keys(DIRS) as (keyof typeof DIRS)[]).find((n) => DIRS[n].x === out.x && DIRS[n].y === out.y)!;
  };
  // House walls: the back wall (y = 0, or y = wd on a wraparound) plus, on a wraparound, the side wall up to the corner.
  const houseY = i.shape === "corner" ? wd : 0;
  const houseX = i.shape === "corner" ? (i.wingPos === "side-left" ? ww : W) : NaN;
  const isHouse = (a: Pt, b: Pt) =>
    (attached || i.shape === "corner") && ((a.y === houseY && b.y === houseY && a.x !== b.x && edgeDir(a, b) === "back") || (a.x === houseX && b.x === houseX && a.y !== b.y && Math.max(a.y, b.y) <= houseY + 0.01));
  // Outer (convex) corners that can be angled; corners on the house ledger stay square.
  const n = poly.length;
  const cornerOptions = poly.flatMap((v, k) => {
    const p = poly[(k + n - 1) % n];
    const q = poly[(k + 1) % n];
    const convex = (v.x - p.x) * (q.y - v.y) - (v.y - p.y) * (q.x - v.x) > 0;
    const onHouse = isHouse(p, v) || isHouse(v, q);
    if (!convex || onHouse) return [];
    const names = [edgeDir(p, v), edgeDir(v, q)].sort((m, o) => (m === "front" || m === "back" ? -1 : 0) - (o === "front" || o === "back" ? -1 : 0));
    const ws = wingOf(v);
    const label = `${ws ? `${wingWord(ws)} ` : ""}${names[0]}-${names[1]}`;
    return [{ idx: k, label: label.charAt(0).toUpperCase() + label.slice(1), maxIn: Math.max(0, Math.floor(Math.min(Math.hypot(v.x - p.x, v.y - p.y), Math.hypot(q.x - v.x, q.y - v.y)) / 2 - 6)) }]; // two cuts on one side always leave 12" of straight edge
  });
  const cuts: Cut[] = [];
  if (i.corners && Object.keys(i.corners).length) {
    const cut: Pt[] = [];
    poly.forEach((v, k) => {
      const opt = cornerOptions.find((o) => o.idx === k);
      const c = opt ? Math.min(i.corners?.[k] ?? 0, opt.maxIn) : 0;
      if (c < 1) return cut.push(v);
      const toward = (t: Pt): Pt => {
        const l = Math.hypot(t.x - v.x, t.y - v.y);
        return { x: v.x + ((t.x - v.x) / l) * c, y: v.y + ((t.y - v.y) / l) * c };
      };
      const a = toward(poly[(k + n - 1) % n]);
      const b = toward(poly[(k + 1) % n]);
      cut.push(a, b);
      cuts.push({ idx: k, v, a, b, c, label: opt!.label });
    });
    poly = cut.filter((p, k) => Math.hypot(p.x - cut[(k + 1) % cut.length].x, p.y - cut[(k + 1) % cut.length].y) > 0.5);
  }
  const raw = poly.map((a, k) => {
    const b = poly[(k + 1) % poly.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const diag = a.x !== b.x && a.y !== b.y;
    const out = diag ? { x: (b.y - a.y) / len, y: -(b.x - a.x) / len } : { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) };
    const dir = diag ? "angle" : edgeDir(a, b);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ws = wingOf(mid);
    return { k, a, b, out, dir, ws, len, vertical: a.x === b.x, house: !diag && isHouse(a, b) };
  });
  const edges: Edge[] = raw.map((e) => {
    const dup = e.dir !== "angle" && raw.filter((o) => o.dir === e.dir).length > 1;
    return {
      key: e.dir === "angle" ? `angle-${e.k}` : dup && e.ws ? `${e.ws.name}-${e.dir}` : e.dir,
      label: e.dir === "angle" ? "ANGLED CORNER" : dup ? `${e.ws ? wingWord(e.ws).toUpperCase() : "MAIN"} ${e.dir.toUpperCase()}` : e.dir.toUpperCase(),
      a: e.a,
      b: e.b,
      out: e.out,
      house: e.house,
      len: e.len,
      vertical: e.vertical,
    };
  });
  return { sections, outline: poly, edges, totalW, totalD, cornerOptions, cuts };
}

export type DeckShape = ReturnType<typeof deckShape>;

// ---------- interval helpers ----------
type Iv = [number, number];
function merge(iv: Iv[]): Iv[] {
  const s = [...iv].sort((m, n) => m[0] - n[0]);
  const out: Iv[] = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 0.01) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}
export function subtract(iv: Iv[], cuts: Iv[]): Iv[] {
  let cur = iv;
  for (const [c0, c1] of cuts) {
    cur = cur.flatMap(([a, b]): Iv[] => (c1 <= a || c0 >= b ? [[a, b]] : ([[a, Math.min(b, c0)], [Math.max(a, c1), b]] as Iv[]).filter(([p, q]) => q - p > 0.01)));
  }
  return cur;
}
const coverX = (secs: Section[], y: number) => merge(secs.filter((s) => y > s.y && y < s.y + s.d).map((s): Iv => [s.x, s.x + s.w]));
const coverY = (secs: Section[], x: number) => merge(secs.filter((s) => x > s.x && x < s.x + s.w).map((s): Iv => [s.y, s.y + s.d]));

// ---------- constants ----------
const RAIL_POST_MAX_IN = 72;
const ALU_SECTIONS_IN = [54, 66, 78, 90]; // 4'6", 5'6", 6'6", 7'6"
const MAX_RISER_IN = 7.5;
export const TREAD_RUN_IN = 10.5;
export const BOARD_FACE_IN = 5.5; // 5/4x6 wood and standard composite boards
const BOARD_LENGTH_FT = 16;
const GAP = 0.125;
const LUMBER = [8, 10, 12, 14, 16, 20];
export const MAX_POST_SPACING_IN = 96;
const STOCK_RIM_FT = 16;
const COMPOSITE_LENGTHS = [12, 16, 20];
const SQUARE_EDGE_LENGTHS = [16, 20];
const COMPOSITE_MAX_IN = 240;

// Max joist spans in feet by spacing (approx. southern pine #2, 40psf live load).
const JOIST_SPANS: Record<number, [string, number][]> = {
  12: [["2x6", 10], ["2x8", 13], ["2x10", 16], ["2x12", 18]],
  16: [["2x6", 9], ["2x8", 12], ["2x10", 14], ["2x12", 16]],
  24: [["2x6", 7], ["2x8", 10], ["2x10", 12], ["2x12", 14]],
};

const lumberLen = (ft: number) => LUMBER.find((l) => l >= ft) ?? Math.ceil(ft / 2) * 2;
const compositeLen = (ft: number) => COMPOSITE_LENGTHS.find((l) => l >= ft) ?? 20;
const squareEdgeLen = (ft: number) => SQUARE_EDGE_LENGTHS.find((l) => l >= ft) ?? 20;
const pieces16 = (lenIn: number) => Math.ceil(lenIn / (STOCK_RIM_FT * 12));
const sum = (a: number[]) => a.reduce((m, n) => m + n, 0);

// Square-edge runs (16' or 20' stock only) split into pieces, aggregated by stock length (+10% waste).
function squareEdgePieces(runs: number[]) {
  const byLen: Record<number, number> = {};
  for (const len of runs) {
    const pieces = Math.ceil(len / COMPOSITE_MAX_IN);
    const stock = squareEdgeLen(len / pieces / 12);
    byLen[stock] = (byLen[stock] ?? 0) + pieces;
  }
  return Object.entries(byLen).map(([ft, n]) => ({ ft: Number(ft), qty: Math.ceil(n * 1.1) }));
}

export function ftIn(inches: number) {
  const total = Math.round(inches);
  const f = Math.floor(total / 12);
  const i = total % 12;
  return i === 0 ? `${f}'` : `${f}' ${i}"`;
}

// ---------- types ----------
export type MaterialItem = { key: string; name: string; spec: string; qty: number; unit: string };
export type MaterialGroup = { title: string; items: MaterialItem[] };
export type RowLine = { y: number; x0: number; x1: number; vertical?: boolean }; // vertical: line at x = y running x0..x1 in y
export type Seg = { x0: number; y0: number; x1: number; y1: number };

// Board edges at 45° (slope s = ±1: y - s*x = c) clipped to a rect, spaced one board apart on a global grid.
function diagonalLines(r: Rect, s: 1 | -1, step: number, out: Seg[]) {
  const cs = [r.y - s * r.x, r.y - s * (r.x + r.w), r.y + r.d - s * r.x, r.y + r.d - s * (r.x + r.w)];
  for (let k = Math.ceil(Math.min(...cs) / step); k * step <= Math.max(...cs); k++) {
    const c = k * step;
    const [ya, yb] = [r.y, r.y + r.d];
    const xa = Math.max(r.x, s === 1 ? ya - c : c - yb);
    const xb = Math.min(r.x + r.w, s === 1 ? yb - c : c - ya);
    if (xb - xa > 0.5) out.push({ x0: xa, y0: c + s * xa, x1: xb, y1: c + s * xb });
  }
}

export type Flight = { a: Pt; b: Pt; out: Pt; risers: number; treads: number; runIn: number; riseIn: number };
export type Landing = { kind: "top" | "mid" | "bottom"; corners: Pt[]; lenIn: number; depthIn: number; heightIn: number; turn?: Turn };

export type StairPlan = {
  side: string; // edge key
  label: string;
  a: Pt; // railing gap start on deck edge (stair or top landing)
  b: Pt; // railing gap end on deck edge
  out: Pt; // outward unit vector from the deck
  vertical: boolean;
  widthIn: number;
  risers: number; // total
  riserIn: number;
  treads: number; // total
  stringers: number; // per flight
  flights: Flight[];
  landings: Landing[];
  midSkipped: boolean;
  rail: { lines: [Pt, Pt][]; posts: Pt[] } | null; // stair handrails + landing guards (plan view)
};

// Framing is laid out in "framing space": joistXs are positions across the joists, beamYs positions along them, over ts.
// For normal sections ts = s (joists run front-back); for cross sections the axes are swapped (see frameToReal).
export type FramePlan = { s: Section; ts: Rect; cross: boolean; angled: [Pt, Pt][]; spanCount: number; span: number; joistXs: number[]; beamYs: number[]; posts: Pt[]; postBayIn: number; inset: number };
export const frameToReal = (f: FramePlan, a: number, b: number): Pt =>
  !f.cross ? { x: a, y: f.s.flipY ? 2 * f.s.y + f.s.d - b : b } : { x: f.s.flip ? 2 * f.s.x + f.s.w - b : b, y: a };

export type DeckPlan = {
  input: DeckInput;
  shape: DeckShape;
  frames: FramePlan[];
  joistSize: string;
  beamSize: string;
  postSize: string;
  postCount: number;
  joistSpanIn: number;
  boardRows: number;
  rowLines: RowLine[];
  patternLines: Seg[]; // diagonal / herringbone board edges
  seams: Seg[]; // herringbone seams (over doubled joists)
  seamJoists: { x: number; y0: number; y1: number }[];
  composite: { frameW: number; strips: Rect[]; angleStrips: Pt[][]; breakers: Rect[]; breakerJoists: { x: number; y0: number; y1: number }[] } | null;
  rail: { runs: { a: Pt; b: Pt }[]; posts: Pt[] } | null;
  stairs: StairPlan | null;
  areaSqFt: number;
  groups: MaterialGroup[];
  warnings: string[];
  finish?: Finish; // decking line/colours picked on the colour page (drawing + material list)
};

// ---------- layout pieces ----------
// Front beam (and its posts) sits 1' back from the outer edge; joists overhang it.
const BEAM_INSET_IN = 12;

function frameSection(real: Section, spacing: number, maxSpanIn: number, insetIn: number): FramePlan {
  const cross = !!real.cross;
  const s = cross ? { ...real, x: real.y, y: real.x, w: real.d, d: real.w } : real;
  const inset = !real.frontLedger && s.d - insetIn >= 24 ? insetIn : 0;
  const reach = s.d - inset;
  const spanCount = Math.max(1, Math.ceil(reach / maxSpanIn));
  const span = reach / spanCount;
  const beamYs: number[] = [];
  for (let k = s.support === "free" ? 0 : 1; k <= (real.frontLedger ? spanCount - 1 : spanCount); k++) beamYs.push(s.y + k * span);
  const joistXs: number[] = [];
  for (let x = s.x; x < s.x + s.w - 0.5; x += spacing) joistXs.push(x);
  joistXs.push(s.x + s.w);
  const bays = Math.max(1, Math.ceil(s.w / MAX_POST_SPACING_IN));
  const postXs = Array.from({ length: bays + 1 }, (_, k) => s.x + (k * s.w) / bays);
  const f: FramePlan = { s: real, ts: { x: s.x, y: s.y, w: s.w, d: s.d }, cross, angled: [], spanCount, span, joistXs, beamYs, posts: [], postBayIn: s.w / bays, inset };
  f.posts = beamYs.flatMap((y) => postXs.map((x) => frameToReal(f, x, y)));
  return f;
}

const add = (p: Pt, v: Pt, k = 1): Pt => ({ x: p.x + v.x * k, y: p.y + v.y * k });
const rightOf = (d: Pt): Pt => ({ x: -d.y, y: d.x }); // walker's right when facing d (screen y points down)
// Rectangle whose near side is centred on c (across vector e), extending `depth` along d.
const rectAt = (c: Pt, e: Pt, d: Pt, len: number, depth: number): Pt[] => {
  const p0 = add(c, e, -len / 2);
  const p1 = add(c, e, len / 2);
  return [p0, p1, add(p1, d, depth), add(p0, d, depth)];
};

// Stairs as flights joined by optional top (deck height), middle (split rise, may turn) and bottom (grade) landings.
function stairLayout(input: DeckInput, edges: Edge[]): StairPlan | null {
  const edge = edges.find((e) => e.key === input.stairSide && !e.house);
  const H = input.heightIn;
  const R = Math.ceil(H / MAX_RISER_IN);
  if (!edge || R < 2) return null;
  const L = input.landings;
  const sw = Math.min(input.stairWidth, edge.len);
  const off = input.stairPos === "start" ? 0 : input.stairPos === "center" ? (edge.len - sw) / 2 : edge.len - sw;
  const lo = edge.vertical ? Math.min(edge.a.y, edge.b.y) : Math.min(edge.a.x, edge.b.x);
  const at = (t: number): Pt => (edge.vertical ? { x: edge.a.x, y: t } : { x: t, y: edge.a.y });
  const along: Pt = edge.vertical ? { x: 0, y: 1 } : { x: 1, y: 0 };
  const d = edge.out;
  const cAlong = lo + off + sw / 2;
  const landings: Landing[] = [];
  const flights: Flight[] = [];
  let gap: [number, number] = [cAlong - sw / 2, cAlong + sw / 2];
  let cursor = at(cAlong);
  let dir = d;
  let across = along;

  if (L.top) {
    const tl = Math.min(Math.max(L.top.lenIn, sw), edge.len);
    const lc = Math.min(Math.max(cAlong, lo + tl / 2), lo + edge.len - tl / 2);
    gap = [lc - tl / 2, lc + tl / 2];
    const turn = L.top.turn;
    const td = turn === "straight" ? L.top.depthIn : Math.max(L.top.depthIn, sw);
    landings.push({ kind: "top", corners: rectAt(at(lc), along, d, tl, td), lenIn: tl, depthIn: td, heightIn: H, turn });
    if (turn === "straight") {
      cursor = add(cursor, d, td);
    } else {
      // Stairs leave from the landing's left/right side, flush with its outer edge.
      const r = rightOf(d);
      const t = turn === "right" ? r : { x: -r.x, y: -r.y };
      const sgn = Math.sign(t.x * along.x + t.y * along.y);
      cursor = add(at(lc + (sgn * tl) / 2), d, td - sw / 2);
      across = d;
      dir = t;
    }
  }

  const riserIn = H / R;
  const useMid = !!L.mid && R >= 3;
  const counts = useMid ? [Math.ceil(R / 2), R - Math.ceil(R / 2)] : [R];
  let level = H;
  counts.forEach((n, i) => {
    const treads = n - 1;
    const run = treads * TREAD_RUN_IN;
    flights.push({ a: add(cursor, across, -sw / 2), b: add(cursor, across, sw / 2), out: dir, risers: n, treads, runIn: run, riseIn: n * riserIn });
    level -= n * riserIn;
    const end = add(cursor, dir, run);
    cursor = end;
    if (i > 0 || !useMid) return;
    const m = L.mid!;
    const ml = Math.max(m.lenIn, sw);
    if (m.turn === "straight") {
      landings.push({ kind: "mid", corners: rectAt(end, across, dir, ml, m.depthIn), lenIn: ml, depthIn: m.depthIn, heightIn: level, turn: m.turn });
      cursor = add(end, dir, m.depthIn);
      return;
    }
    const md = Math.max(m.depthIn, sw);
    const r = rightOf(dir);
    const t = m.turn === "right" ? r : { x: -r.x, y: -r.y };
    const p0 = add(end, t, -sw / 2); // flush with the flight on the side away from the turn
    const p1 = add(p0, t, ml);
    landings.push({ kind: "mid", corners: [p0, p1, add(p1, dir, md), add(p0, dir, md)], lenIn: ml, depthIn: md, heightIn: level, turn: m.turn });
    cursor = add(p1, dir, md - sw / 2);
    across = dir;
    dir = t;
  });

  if (L.bottom) {
    const bl = Math.max(L.bottom.lenIn, sw);
    landings.push({ kind: "bottom", corners: rectAt(cursor, across, dir, bl, L.bottom.depthIn), lenIn: bl, depthIn: L.bottom.depthIn, heightIn: 0 });
  }

  const stringers = Math.floor(sw / (input.boardType === "composite" ? 12 : 16)) + 1;
  return {
    side: edge.key,
    label: edge.label,
    a: at(gap[0]),
    b: at(gap[1]),
    out: d,
    vertical: edge.vertical,
    widthIn: sw,
    risers: R,
    riserIn,
    treads: sum(flights.map((f) => f.treads)),
    stringers,
    flights,
    landings,
    midSkipped: !!L.mid && !useMid,
    rail: null,
  };
}

// Sides of a landing rectangle minus the openings (deck contact, flight connections).
function landingGuardRuns(corners: Pt[], openings: [Pt, Pt][]): [Pt, Pt][] {
  const runs: [Pt, Pt][] = [];
  for (let i = 0; i < 4; i++) {
    const A = corners[i];
    const B = corners[(i + 1) % 4];
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    const u = { x: (B.x - A.x) / len, y: (B.y - A.y) / len };
    const n = rightOf(u);
    const offAxis = (p: Pt) => Math.abs((p.x - A.x) * n.x + (p.y - A.y) * n.y);
    const tOf = (p: Pt) => (p.x - A.x) * u.x + (p.y - A.y) * u.y;
    let ranges: Iv[] = [[0, len]];
    for (const [p, q] of openings) {
      if (offAxis(p) > 0.5 || offAxis(q) > 0.5) continue;
      const s0 = Math.min(tOf(p), tOf(q));
      const s1 = Math.max(tOf(p), tOf(q));
      ranges = ranges.flatMap(([r0, r1]) => ([[r0, Math.min(r1, s0)], [Math.max(r0, s1), r1]] as Iv[]).filter(([x, y]) => y - x > 1));
    }
    ranges.forEach(([r0, r1]) => runs.push([add(A, u, r0), add(A, u, r1)]));
  }
  return runs;
}

// Landing deck boards run across the stairs (parallel to the landing's width). Composite gets a square-edge picture frame.
export const LANDING_FRAME_IN = 5.5;
export function landingDeckRows(l: Landing, composite: boolean) {
  const inner = composite ? l.depthIn - 2 * LANDING_FRAME_IN : l.depthIn;
  return Math.max(1, Math.ceil(inner / (BOARD_FACE_IN + GAP)));
}

// Landing field boards in the deck's diagonal / herringbone pattern, in world coords on the deck's own 45° grid
// so they line up with the deck boards. Landings are axis-aligned; herringbone bands split the landing length,
// so seams run parallel to the landing joists (doubled joists below).
export function landingPattern(l: Landing, composite: boolean, pattern: Pattern) {
  const f = composite ? LANDING_FRAME_IN : 0;
  const xs = l.corners.map((p) => p.x);
  const ys = l.corners.map((p) => p.y);
  const r: Rect = { x: Math.min(...xs) + f, y: Math.min(...ys) + f, w: Math.max(...xs) - Math.min(...xs) - 2 * f, d: Math.max(...ys) - Math.min(...ys) - 2 * f };
  const [p0, p1] = l.corners;
  const lenAlongX = Math.abs(p1.x - p0.x) > Math.abs(p1.y - p0.y);
  const len = lenAlongX ? r.w : r.d;
  const bands = pattern === "herringbone" ? Math.max(2, Math.round(len / HERRINGBONE_BAND_IN)) : 1;
  const bw = len / bands;
  const step = (BOARD_FACE_IN + GAP) * Math.SQRT2;
  const lines: Seg[] = [];
  const seams: Seg[] = [];
  for (let k = 0; k < bands; k++) {
    const band: Rect = lenAlongX ? { x: r.x + k * bw, y: r.y, w: bw, d: r.d } : { x: r.x, y: r.y + k * bw, w: r.w, d: bw };
    diagonalLines(band, k % 2 ? -1 : 1, step, lines);
    if (k > 0) seams.push(lenAlongX ? { x0: band.x, y0: r.y, x1: band.x, y1: r.y + r.d } : { x0: r.x, y0: band.y, x1: r.x + r.w, y1: band.y });
  }
  return { lines, seams, fieldArea: r.w * r.d };
}

function landingDeckingItems(l: Landing, input: DeckInput): MaterialItem[] {
  const k = `landing-${l.kind}`;
  const nm = LANDING_NAMES[l.kind];
  const comp = input.boardType === "composite";
  const pattern = input.pattern ?? "straight";
  if (pattern !== "straight") {
    // Same angled layout as the deck: boards by area with angled-cut waste, 12" joists, doubled joists at seams.
    const lp = landingPattern(l, comp, pattern);
    const lf = lp.fieldArea / (BOARD_FACE_IN + GAP) / 12;
    const waste = PATTERN_WASTE[pattern];
    const crossings = Math.ceil(((lf * 12) / (input.joistSpacing * Math.SQRT2)) * 1.05);
    const perim = 2 * (l.lenIn + l.depthIn);
    const items: MaterialItem[] = [
      { key: `${k}-decking`, name: `${nm} decking`, spec: `${comp ? "Grooved-edge composite" : "5/4x6 wood"} x 16' · ${PATTERN_LABEL[pattern].toLowerCase()} (+${Math.round(waste * 100)}% angled-cut waste)`, qty: Math.max(1, Math.ceil((lf * (1 + waste)) / 16)), unit: "pcs" },
    ];
    if (comp) {
      const frameScrews = Math.ceil(perim / input.joistSpacing) * 2;
      const frameFt = Math.max(l.lenIn, l.depthIn) > 192 ? 20 : 16;
      items.push(
        { key: `${k}-fasteners`, name: `${nm} fasteners`, spec: `Hidden clips (${crossings} ct) + frame screws (${frameScrews} ct)`, qty: Math.ceil(crossings / 90) + Math.ceil(frameScrews / 350), unit: "box" },
        { key: `${k}-frame`, name: `${nm} picture frame`, spec: `Square-edge composite x ${frameFt}' (${ftIn(perim)} perimeter)`, qty: Math.ceil((perim / (frameFt * 12)) * 1.1), unit: "pcs" },
      );
    } else {
      items.push({ key: `${k}-fasteners`, name: `${nm} deck screws`, spec: `2-1/2" exterior screws (${crossings * 2} ct)`, qty: Math.ceil((crossings * 2) / 350), unit: "box" });
    }
    return items;
  }
  const rows = landingDeckRows(l, comp);
  const rowLen = comp ? l.lenIn - 2 * LANDING_FRAME_IN : l.lenIn;
  const boardFt = comp ? compositeLen(rowLen / 12) : BOARD_LENGTH_FT;
  // Short rows are cut from one stock board; long rows need several boards each.
  const perBoard = Math.floor((boardFt * 12) / rowLen);
  const boards = perBoard >= 1 ? Math.ceil(rows / perBoard) : rows * Math.ceil(rowLen / (boardFt * 12));
  const items: MaterialItem[] = [
    { key: `${k}-decking`, name: `${nm} decking`, spec: `${comp ? "Grooved-edge composite" : "5/4x6 wood"} x ${boardFt}' · ${rows} rows across ${ftIn(rowLen)} (+10%)`, qty: Math.ceil(boards * 1.1), unit: "pcs" },
  ];
  const joists = Math.floor(l.lenIn / input.joistSpacing) + 1;
  const perim = 2 * (l.lenIn + l.depthIn);
  if (comp) {
    const clips = Math.ceil(rows * joists * 1.05);
    const frameScrews = Math.ceil(perim / input.joistSpacing) * 2;
    items.push({ key: `${k}-fasteners`, name: `${nm} fasteners`, spec: `Hidden clips (${clips} ct) + frame screws (${frameScrews} ct)`, qty: Math.ceil(clips / 90) + Math.ceil(frameScrews / 350), unit: "box" });
  } else {
    const screws = Math.ceil(rows * joists * 2 * 1.05);
    items.push({ key: `${k}-fasteners`, name: `${nm} deck screws`, spec: `2-1/2" exterior screws (${screws} ct)`, qty: Math.ceil(screws / 350), unit: "box" });
  }
  if (comp) {
    const frameFt = Math.max(l.lenIn, l.depthIn) > 192 ? 20 : 16;
    items.push({ key: `${k}-frame`, name: `${nm} picture frame`, spec: `Square-edge composite x ${frameFt}' (${ftIn(perim)} perimeter)`, qty: Math.ceil((perim / (frameFt * 12)) * 1.1), unit: "pcs" });
  }
  return items;
}

const LANDING_NAMES = { top: "Top landing", mid: "Middle landing", bottom: "Bottom landing" };

// The top landing sits flush with the deck, so its back edge (corners[0]->[1]) hangs off the deck rim: no posts there.
export const landingHung = (l: Landing) => l.kind === "top";

// Each landing is a small framed platform: joists, rim, posts, footings, hangers (decking is listed under DECKING).
function landingItems(l: Landing, input: DeckInput): MaterialItem[] {
  const k = `landing-${l.kind}`;
  const nm = LANDING_NAMES[l.kind];
  const joists = Math.floor(l.lenIn / input.joistSpacing) + 1;
  const perSide = l.lenIn > MAX_POST_SPACING_IN ? 3 : 2;
  const hung = landingHung(l);
  const posts = hung ? perSide : perSide * 2;
  const seamCount = input.pattern === "herringbone" ? landingPattern(l, input.boardType === "composite", "herringbone").seams.length : 0;
  const postSize = l.heightIn > 96 ? "6x6" : "4x4";
  const postFt = lumberLen(Math.max(l.heightIn, 12) / 12 + 2);
  const footing: MaterialItem =
    input.footing === "diamond"
      ? { key: `${k}-piers`, name: `${nm} Diamond Piers`, spec: "DP-50 precast pier + 4 pins", qty: posts, unit: "pcs" }
      : { key: `${k}-concrete`, name: `${nm} footing concrete`, spec: `${posts} x 12" dia x 36" footings, 80 lb bag`, qty: Math.ceil((Math.PI * 0.25 * 3 * posts) / 0.6), unit: "bag" };
  return [
    { key: `${k}-joists`, name: `${nm} joists`, spec: `${input.joistSize} x ${lumberLen(l.depthIn / 12)}' @ ${input.joistSpacing}" OC · ${ftIn(l.lenIn)} x ${ftIn(l.depthIn)}`, qty: joists, unit: "pcs" },
    { key: `${k}-rim`, name: `${nm} rim joists`, spec: `${input.joistSize} x ${STOCK_RIM_FT}'`, qty: Math.ceil((2 * (l.lenIn + l.depthIn)) / (STOCK_RIM_FT * 12)), unit: "pcs" },
    { key: `${k}-posts`, name: `${nm} posts (PT)`, spec: `${postSize} x ${postFt}'`, qty: posts, unit: "pcs" },
    footing,
    { key: `${k}-hangers`, name: `${nm} joist hangers`, spec: `${input.joistSize} face-mount`, qty: joists * 2, unit: "pcs" },
    ...(hung ? [{ key: `${k}-bolts`, name: `${nm} to deck rim`, spec: '1/2" x 6" carriage bolts, 2 every 16" (nut + washers)', qty: 2 * (Math.ceil(l.lenIn / 16) + 1), unit: "pcs" }] : []),
    ...(seamCount ? [{ key: `${k}-seam-joists`, name: `${nm} seam joists`, spec: `${input.joistSize} x ${lumberLen(l.depthIn / 12)}' (doubled at ${seamCount} herringbone seam${seamCount > 1 ? "s" : ""})`, qty: seamCount * 2, unit: "pcs" }] : []),
  ];
}

// Railing on every exposed (non-house) edge, with a gap at the stair opening.
function railLayout(edges: Edge[], maxBayIn: number, stairs: StairPlan | null) {
  const runs: { a: Pt; b: Pt; len: number; bays: number }[] = [];
  const posts = new Map<string, Pt>();
  for (const e of edges.filter((x) => !x.house)) {
    const dir = { x: (e.b.x - e.a.x) / e.len, y: (e.b.y - e.a.y) / e.len };
    let ranges: Iv[] = [[0, e.len]];
    if (stairs?.side === e.key) {
      const ts = [stairs.a, stairs.b].map((p) => Math.hypot(p.x - e.a.x, p.y - e.a.y)).sort((m, n) => m - n);
      ranges = ([[0, ts[0]], [ts[1], e.len]] as Iv[]).filter(([s, t]) => t - s > 1);
    }
    for (const [s, t] of ranges) {
      const a = { x: e.a.x + dir.x * s, y: e.a.y + dir.y * s };
      const b = { x: e.a.x + dir.x * t, y: e.a.y + dir.y * t };
      const len = t - s;
      const bays = Math.max(1, Math.ceil(len / maxBayIn));
      runs.push({ a, b, len, bays });
      for (let k = 0; k <= bays; k++) {
        const pt = { x: a.x + ((b.x - a.x) * k) / bays, y: a.y + ((b.y - a.y) * k) / bays };
        posts.set(`${Math.round(pt.x)},${Math.round(pt.y)}`, pt);
      }
    }
  }
  return { runs, posts: [...posts.values()] };
}

// ---------- main calculation ----------
export function calculateDeck(raw: DeckInput): DeckPlan {
  const pattern: Pattern = raw.pattern ?? "straight";
  const patterned = pattern !== "straight";
  // Angled boards need joists 12" on center.
  const input: DeckInput = patterned ? { ...raw, pattern, joistSpacing: 12 } : { ...raw, pattern };
  const { heightIn, joistSpacing, joistSize, boardType, attached } = input;
  const shape = deckShape(input);
  const { sections, edges, totalW, totalD, cuts } = shape;
  const cutTris = cuts.map((t) => cutTri(t));
  const warnings: string[] = [];
  const maxSpanIn = JOIST_SPANS[joistSpacing].find(([size]) => size === joistSize)![1] * 12;

  // Framing per section
  // A front wing hangs off the main section's front beam, so that beam stays at the edge.
  const frontWing = sections.some((s) => s.support === "hung");
  const frames = sections.map((s) => frameSection(s, joistSpacing, maxSpanIn, s.name === "main" && frontWing ? 0 : BEAM_INSET_IN));
  const beamSize = Math.max(...frames.map((f) => f.postBayIn)) / 12 > 6 ? "(2) 2x10" : "(2) 2x8";
  const postSize = heightIn > 72 ? "6x6" : "4x4";
  // Low decks: a beam dropped under the joists may not clear grade (decking 1" + joist + beam, 6" min clearance).
  const actual = (sz: string) => ({ "6": 5.5, "8": 7.25, "10": 9.25, "12": 11.25 })[sz.match(/2x(\d+)/)?.[1] ?? "8"] ?? 7.25;
  const beamBottom = heightIn - 1 - actual(joistSize) - actual(beamSize);
  if (beamBottom < 6)
    warnings.push(
      `Low deck: a ${beamSize} beam dropped under ${joistSize} joists ends ${beamBottom < 0 ? `${ftIn(-beamBottom)} below grade` : `only ${ftIn(Math.max(beamBottom, 0))} above grade`}. Use a flush beam (joists hung in hangers off the beam face) or dig the beam/footings in with 6" ground clearance.`,
    );
  // Beam ends / posts that fall in an angled corner move in to where the beam meets the angled rim.
  for (const f of frames) {
    for (const p of f.posts) {
      // Beams run along x (normal) or y (cross sections).
      const [along, at0] = f.cross ? (["y", p.x] as const) : (["x", p.y] as const);
      const at = cutsAt(cutTris, !f.cross, at0);
      const v = p[along];
      if (!at.some(([a, b]) => v >= a - 0.01 && v <= b + 0.01)) continue;
      const beam = subtract([[f.ts.x, f.ts.x + f.ts.w]], at);
      if (!beam.length) continue;
      const ends = beam.flatMap(([a, b]) => [a, b]);
      p[along] = ends.reduce((m, e) => (Math.abs(e - v) < Math.abs(m - v) ? e : m), ends[0]);
    }
  }
  // Custom outlines: beam lines lost in a 45° side are dropped, long 45° sides get an angled beam 12" in from the edge,
  // posts that land on a house wall become beam hangers on the wall, and near-duplicate posts merge.
  let wallHangers = 0;
  if (input.shape === "custom") {
    const onHouse = (p: Pt) =>
      edges.some((e) => {
        if (!e.house) return false;
        const L = e.len || 1;
        const t = ((p.x - e.a.x) * (e.b.x - e.a.x) + (p.y - e.a.y) * (e.b.y - e.a.y)) / (L * L);
        if (t < -0.01 || t > 1.01) return false;
        return Math.hypot(e.a.x + (e.b.x - e.a.x) * t - p.x, e.a.y + (e.b.y - e.a.y) * t - p.y) < 2;
      });
    for (const f of frames) {
      if (f.cross) continue;
      const live = (y: number) => {
        const ry = frameToReal(f, 0, y).y;
        const yy = ry <= f.s.y + 0.5 ? ry + 0.5 : ry >= f.s.y + f.s.d - 0.5 ? ry - 0.5 : ry;
        return subtract([[f.ts.x, f.ts.x + f.ts.w]], cutsAt(cutTris, true, yy)).some(([a, b]) => b - a > 1);
      };
      const bands: [number, number][] = []; // y-ranges already carried by an angled beam
      for (const t of cuts) {
        if (t.house) {
          // Angled ledger on a 45° house wall: joists here hang from it in skewed hangers, no beam or posts needed.
          bands.push([Math.min(t.v.y, t.a.y, t.b.y), Math.max(t.v.y, t.a.y, t.b.y)]);
          continue;
        }
        if (t.c <= 24) continue;
        const mid = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 };
        const m = Math.hypot(mid.x - t.v.x, mid.y - t.v.y) || 1;
        const n = { x: (mid.x - t.v.x) / m, y: (mid.y - t.v.y) / m }; // into the deck
        const p0 = { x: t.a.x + n.x * 12, y: t.a.y + n.y * 12 };
        const p1 = { x: t.b.x + n.x * 12, y: t.b.y + n.y * 12 };
        // Clip the shifted line to this section (parametric clip on both axes).
        let [t0, t1] = [0, 1];
        for (const [d0, lo, hi] of [[p1.x - p0.x, f.s.x - p0.x, f.s.x + f.s.w - p0.x], [p1.y - p0.y, f.s.y - p0.y, f.s.y + f.s.d - p0.y]] as const) {
          if (Math.abs(d0) < 1e-9) continue;
          const [ta, tb] = [lo / d0, hi / d0].sort((q, r) => q - r);
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
        }
        if (t1 <= t0) continue;
        const a = { x: p0.x + (p1.x - p0.x) * t0, y: p0.y + (p1.y - p0.y) * t0 };
        const b = { x: p0.x + (p1.x - p0.x) * t1, y: p0.y + (p1.y - p0.y) * t1 };
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 24) continue;
        f.angled.push([a, b]);
        bands.push([Math.min(t.v.y, t.a.y, t.b.y), Math.max(t.v.y, t.a.y, t.b.y)]);
        const k = Math.max(1, Math.ceil(len / MAX_POST_SPACING_IN));
        for (let i = 0; i <= k; i++) f.posts.push({ x: a.x + ((b.x - a.x) * i) / k, y: a.y + ((b.y - a.y) * i) / k });
      }
      // Straight beams lost in a 45° side, or inside a stretch an angled beam already carries, go (with their posts).
      const keep = (y: number) => {
        const ry = frameToReal(f, 0, y).y;
        return live(y) && !bands.some(([lo, hi]) => ry > lo + 0.5 && ry < hi - 0.5);
      };
      const dead = f.beamYs.filter((y) => !keep(y)).map((y) => frameToReal(f, 0, y).y);
      f.beamYs = f.beamYs.filter(keep);
      f.posts = f.posts.filter((p) => !dead.some((y) => Math.abs(y - p.y) < 0.5));
      const kept: Pt[] = [];
      for (const p of f.posts) {
        if (onHouse(p)) {
          wallHangers++;
          continue;
        }
        if (!kept.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 8)) kept.push(p);
      }
      f.posts = kept;
    }
    // Posts a few inches apart in neighbouring sections share one footing.
    const placed: Pt[] = [];
    for (const f of frames) {
      f.posts = f.posts.filter((p) => !placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 8));
      placed.push(...f.posts);
    }
    if (wallHangers) warnings.push(`${wallHangers} beam end(s) land on the house wall: fasten them to the wall with beam hangers or ledger brackets instead of posts and footings.`);
  }
  const postCount = new Set(frames.flatMap((f) => f.posts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`))).size; // shared corner posts count once
  const postStockFt = lumberLen(Math.max(heightIn / 12 + 1, 8));
  const maxSpanCount = Math.max(...frames.map((f) => f.spanCount));
  const joistSpanIn = Math.max(...frames.map((f) => f.span));

  const joistByFt: Record<number, number> = {};
  let rimPieces = 0;
  let ledgerPieces = 0;
  let headerPieces = 0;
  let beamPieces = 0;
  let hangers = 0;
  let ledgerLags = 0;
  let ties = 0;
  let blocking = 0;
  for (const f of frames) {
    const ft = lumberLen(f.span / 12);
    // Outer joist run continues past the inset beam to the front edge.
    const lastFt = lumberLen((f.span + f.inset) / 12);
    if (f.spanCount > 1) joistByFt[ft] = (joistByFt[ft] ?? 0) + f.joistXs.length * (f.spanCount - 1);
    joistByFt[lastFt] = (joistByFt[lastFt] ?? 0) + f.joistXs.length;
    rimPieces += pieces16(f.ts.w) * (f.s.support === "free" ? 2 : 1);
    if (f.s.support === "ledger") {
      const len = f.s.ledgerIn ?? f.ts.w;
      const n = f.s.frontLedger ? 2 : 1; // a second house wall on the front edge gets its own ledger
      ledgerPieces += pieces16(len) * n;
      ledgerLags += Math.ceil(len / 16) * 2 * n;
      if (f.s.frontLedger) hangers += Math.max(0, f.joistXs.length - 2);
    }
    if (f.s.support === "hung") headerPieces += pieces16(f.ts.w);
    if (f.s.support !== "free") hangers += Math.max(0, f.joistXs.length - 2);
    beamPieces += f.beamYs.length * 2 * pieces16(f.ts.w) + sum(f.angled.map(([a, b]) => 2 * pieces16(Math.hypot(b.x - a.x, b.y - a.y))));
    ties += f.joistXs.length * f.beamYs.length;
    if (f.span > 96) blocking += (f.joistXs.length - 1) * f.spanCount;
  }
  // Side-wall (cross) sections: joists run off a ledger on the house side wall. Where the ledger stops short of the
  // section's length (past a house corner) those joists hang from the neighbouring deck's end joist: double it.
  for (const crossFrame of frames.filter((f) => f.cross && f.s.support === "ledger")) {
    const len = crossFrame.s.ledgerIn ?? crossFrame.s.d;
    const short = len < crossFrame.s.d - 0.5;
    const mainF = frames.find((f) => f.s.name === "main" && !f.cross);
    if (short && mainF) {
      const ft = lumberLen((mainF.span * mainF.spanCount + mainF.inset) / 12);
      joistByFt[ft] = (joistByFt[ft] ?? 0) + 1;
    }
    warnings.push(
      `Side-wall ledger: ${ftIn(crossFrame.s.w)}-deep section's joists run perpendicular to the house side wall on a ${ftIn(len)} ledger${short ? "; past the house corner they hang from the main deck's doubled end joist" : ", so no beam or footings are needed along that wall"}.`,
    );
  }
  // Joists crossed by a board row (rows run along x; cross sections take column boards instead).
  const joistsAt = (y: number) => sum(frames.filter((f) => !f.cross && y > f.s.y && y < f.s.y + f.s.d).map((f) => f.joistXs.length));
  const rowSecs = sections.filter((s) => !s.cross);
  const colSecs = sections.filter((s) => s.cross);

  // Trex RainEscape under-deck drainage: one HDPE trough per joist bay (12' or 16', never spliced longer),
  // a downspout where each trough drains, 4" butyl tape over every joist + the perimeter, caulk along the house.
  const rainItems: MaterialItem[] = [];
  if (input.rainEscape) {
    let troughs12 = 0;
    let troughs16 = 0;
    let tapeIn = 0;
    for (const f of frames) {
      const run = f.span * f.spanCount + f.inset;
      const bays = Math.max(0, f.joistXs.length - 1);
      const pieces = Math.ceil(run / 192);
      if (pieces === 1 && run <= 144) troughs12 += bays;
      else troughs16 += bays * pieces;
      tapeIn += f.joistXs.length * run + 2 * (f.s.w + f.s.d);
    }
    const downspouts = troughs12 + troughs16;
    const houseFt = sum(edges.filter((e) => e.house).map((e) => e.len)) / 12;
    rainItems.push(
      ...(troughs12 ? [{ key: "rain-trough-12", name: "RainEscape troughs", spec: `Trex RainEscape trough 19-5/8" x 12' (1 per joist bay)`, qty: troughs12, unit: "pcs" }] : []),
      ...(troughs16 ? [{ key: "rain-trough-16", name: "RainEscape troughs", spec: `Trex RainEscape trough 19-5/8" x 16' (1 per joist bay)`, qty: troughs16, unit: "pcs" }] : []),
      { key: "rain-downspouts", name: "RainEscape downspouts", spec: `Trex RainEscape downspout (cut for ${joistSpacing}" OC)`, qty: downspouts, unit: "pcs" },
      { key: "rain-tape", name: "RainEscape butyl tape", spec: `Trex RainEscape 4" x 50' butyl tape (${Math.ceil(tapeIn / 12)} lin. ft)`, qty: Math.ceil(tapeIn / 12 / 50), unit: "roll" },
      { key: "rain-caulk", name: "RainEscape butyl caulk", spec: `Trex RainEscape butyl caulk 10.5 oz (house wall + edges)`, qty: Math.max(1, Math.ceil((houseFt + 4) / 25)), unit: "tube" },
      { key: "rain-staples", name: "RainEscape staples", spec: `18 ga 3/8" chisel-point staples`, qty: 1, unit: "box" },
    );
    if (joistSpacing === 24) warnings.push('Trex RainEscape fits 12" or 16" joist spacing: switch spacing to 16" OC or smaller.');
    if (frames.some((f) => f.span * f.spanCount + f.inset > 192))
      warnings.push("RainEscape troughs can't be spliced longer than 16': joist runs over 16' need a downspout and gutter at the beam.");
    warnings.push("RainEscape: slope the joists 1/4\" per foot away from the house and add a gutter (by others) at the low edge.");
  }

  // Decking
  const pitch = BOARD_FACE_IN + GAP;
  const exposed = edges.filter((e) => !e.house);
  const exposedRuns = exposed.map((e) => e.len);
  // Every lumber line names a stock length: support joists run the longest joist length,
  // blocking is cut from 16' boards (one block per joist bay, joist spacing minus 1-1/2").
  const longestJoistFt = Math.max(8, ...Object.keys(joistByFt).map(Number));
  const blockItem = (key: string, name: string, blocks: number): MaterialItem => ({
    key,
    name,
    spec: `${joistSize} x ${STOCK_RIM_FT}' (cut into ${blocks} blocks)`,
    qty: Math.ceil(blocks / Math.floor((STOCK_RIM_FT * 12) / (joistSpacing - 1.5))),
    unit: "pcs",
  });

  const rowLines: RowLine[] = [];
  let boardRows: number;
  let deckingItems: MaterialItem[];
  let fastenerItems: MaterialItem[];
  let breakerJoistCount = 0;
  let composite: DeckPlan["composite"] = null;

  if (boardType === "composite") {
    const f = BOARD_FACE_IN;
    // Square-edge frame on the angled edges: a strip one board wide just inside the cut.
    const angleStrips: Pt[][] = exposed.filter((e) => e.key.startsWith("angle-")).map((e) => [e.a, e.b, { x: e.b.x - e.out.x * f, y: e.b.y - e.out.y * f }, { x: e.a.x - e.out.x * f, y: e.a.y - e.out.y * f }]);
    const fieldTris = cuts.map((t) => cutTri(t, (f + GAP) * Math.SQRT2));
    const strips: Rect[] = exposed.filter((e) => !e.key.startsWith("angle-")).map((e) =>
      e.vertical
        ? { x: e.out.x === 1 ? e.a.x - f : e.a.x, y: Math.min(e.a.y, e.b.y), w: f, d: e.len }
        : { x: Math.min(e.a.x, e.b.x), y: e.out.y === 1 ? e.a.y - f : e.a.y, w: e.len, d: f },
    );
    // Breakers split any field run longer than 20'
    // Measured over the row sections only (a wraparound side section has its own column boards).
    const rx0 = Math.min(...rowSecs.map((r) => r.x));
    const fieldLen = Math.max(...rowSecs.map((r) => r.x + r.w)) - rx0 - 2 * (f + GAP);
    const segCount = patterned ? 1 : Math.max(1, Math.ceil(fieldLen / COMPOSITE_MAX_IN)); // angled boards: no breakers
    const segLen = (fieldLen - (segCount - 1) * (f + 2 * GAP)) / segCount;
    const breakers: Rect[] = [];
    const breakerJoists: { x: number; y0: number; y1: number }[] = [];
    for (let k = 0; k < segCount - 1; k++) {
      const bx = rx0 + f + GAP + (k + 1) * segLen + k * (f + 2 * GAP) + GAP;
      const cx = bx + f / 2;
      const cuts = strips.filter((st) => cx > st.x && cx < st.x + st.w).map((st): Iv => [st.y - GAP, st.y + st.d + GAP]);
      subtract(coverY(rowSecs, cx), [...cuts, ...cutsAt(fieldTris, false, cx)]).forEach(([y0, y1]) => breakers.push({ x: bx, y: y0, w: f, d: y1 - y0 }));
      for (const fr of frames) {
        if (!fr.cross && cx > fr.s.x && cx < fr.s.x + fr.s.w) {
          breakerJoistCount += 2 * fr.spanCount;
          breakerJoists.push({ x: bx - 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d }, { x: bx + f + 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d });
        }
      }
    }
    // Divider board where the main rows butt into a cross section's column boards.
    for (const cs of colSecs) {
      const seamX = cs.flip ? cs.x + cs.w - f : cs.x;
      const ys = merge(rowSecs.filter((r) => (cs.flip ? r.x === cs.x + cs.w : r.x + r.w === cs.x)).map((r): Iv => [r.y, r.y + r.d]));
      subtract(ys, strips.filter((st) => seamX + f / 2 > st.x && seamX + f / 2 < st.x + st.w).map((st): Iv => [st.y - GAP, st.y + st.d + GAP])).forEach(([y0, y1]) =>
        breakers.push({ x: seamX, y: y0, w: f, d: y1 - y0 }),
      );
    }
    // Side-section columns longer than 20' get cross breakers (with a doubled joist each side, parallel to the joists).
    let colBreakLines = 0;
    for (const cs of colSecs) {
      const runLen = cs.d - 2 * (f + GAP);
      const n = patterned ? 1 : Math.max(1, Math.ceil(runLen / COMPOSITE_MAX_IN));
      const seg = (runLen - (n - 1) * (f + 2 * GAP)) / n;
      for (let k = 0; k < n - 1; k++) {
        const by = cs.y + f + GAP + (k + 1) * seg + k * (f + 2 * GAP) + GAP;
        const yc = by + f / 2;
        const cuts = [...strips, ...breakers].filter((st) => yc > st.y && yc < st.y + st.d).map((st): Iv => [st.x - GAP, st.x + st.w + GAP]);
        subtract([[cs.x, cs.x + cs.w]], [...cuts, ...cutsAt(fieldTris, true, yc)]).forEach(([x0, x1]) => breakers.push({ x: x0, y: by, w: x1 - x0, d: f }));
        breakerJoistCount += 2;
        colBreakLines++;
      }
    }
    // Grooved field rows between frame strips and breakers
    const yStart = attached ? 0 : f + GAP;
    const rows = Math.max(1, Math.ceil((totalD - f - GAP - yStart) / pitch));
    const groovedByFt: Record<number, number> = {};
    let crossings = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = yStart + r * pitch;
      const yc = y0 + pitch / 2;
      const cuts = [...strips, ...breakers].filter((st) => yc > st.y && yc < st.y + st.d).map((st): Iv => [st.x - GAP, st.x + st.w + GAP]);
      const iv = subtract(coverX(rowSecs, yc), [...cuts, ...cutsAt(fieldTris, true, yc)]).filter(([a, b]) => b - a > 1);
      for (const [a, b] of iv) {
        const ft = compositeLen((b - a) / 12);
        groovedByFt[ft] = (groovedByFt[ft] ?? 0) + 1;
        if (r > 0) rowLines.push({ y: y0, x0: a, x1: b });
      }
      crossings += joistsAt(yc);
    }
    boardRows = rows;
    // Column boards on cross sections (run front-back, across their left-right joists).
    for (const cs of colSecs) {
      const fr = frames.find((q) => q.s === cs)!;
      for (let x0 = cs.x; x0 < cs.x + cs.w - 1; x0 += pitch) {
        const xc = x0 + pitch / 2;
        const cuts = [...strips, ...breakers].filter((st) => xc > st.x && xc < st.x + st.w).map((st): Iv => [st.y - GAP, st.y + st.d + GAP]);
        const iv = subtract(coverY([cs], xc), [...cuts, ...cutsAt(fieldTris, false, xc)]).filter(([a, b]) => b - a > 1);
        for (const [a, b] of iv) {
          const ft = compositeLen((b - a) / 12);
          groovedByFt[ft] = (groovedByFt[ft] ?? 0) + 1;
          if (x0 > cs.x) rowLines.push({ y: x0, x0: a, x1: b, vertical: true });
        }
        if (iv.length) crossings += fr.joistXs.length;
        boardRows++;
      }
    }
    const breakerRuns = breakers.map((b) => b.d);
    const clips = Math.ceil(crossings * 1.05);
    const squareScrews = Math.ceil(((sum(exposedRuns) + sum(breakerRuns)) / 16) * 2 * 1.05);
    deckingItems = [
      ...Object.entries(groovedByFt).map(([ft, n]) => ({ key: `grooved-${ft}`, name: "Grooved-edge boards", spec: `Composite field x ${ft}' (+10%)`, qty: Math.ceil(n * 1.1), unit: "pcs" })),
      ...squareEdgePieces(exposedRuns).map((p) => ({ key: `frame-${p.ft}`, name: "Square-edge frame", spec: `Picture frame x ${p.ft}' (+10%)`, qty: p.qty, unit: "pcs" })),
      ...squareEdgePieces(breakerRuns).map((p) => ({ key: `breaker-${p.ft}`, name: "Square-edge breaker", spec: `Breaker board x ${p.ft}' (+10%)`, qty: p.qty, unit: "pcs" })),
      { key: "fascia", name: "Fascia boards", spec: "Composite fascia x 12'", qty: Math.ceil((sum(exposedRuns) / 144) * 1.1), unit: "pcs" },
    ];
    fastenerItems = [
      { key: "clips", name: "Hidden fasteners", spec: `Grooved-edge clips (${clips} ct)`, qty: Math.ceil(clips / 90), unit: "box" },
      { key: "screws", name: "Composite screws", spec: `Square-edge face screws (${squareScrews} ct)`, qty: Math.ceil(squareScrews / 350), unit: "box" },
    ];
    const breakLines = segCount - 1 + colBreakLines;
    if (breakLines > 0) warnings.push(`Field over 20': ${breakLines} breaker line(s) added with doubled joists below.`);
    composite = { frameW: f, strips, angleStrips, breakers, breakerJoists };
  } else {
    const rows = Math.ceil(totalD / pitch);
    let boards = 0;
    let crossings = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = r * pitch;
      const yc = Math.min(y0 + pitch / 2, totalD - 0.01);
      const iv = subtract(coverX(rowSecs, yc), cutsAt(cutTris, true, yc));
      boards += sum(iv.map(([a, b]) => Math.ceil((b - a) / 12 / BOARD_LENGTH_FT)));
      crossings += joistsAt(yc);
      if (r > 0) iv.forEach(([a, b]) => rowLines.push({ y: y0, x0: a, x1: b }));
    }
    boardRows = rows;
    for (const cs of colSecs) {
      const fr = frames.find((q) => q.s === cs)!;
      for (let x0 = cs.x; x0 < cs.x + cs.w - 1; x0 += pitch) {
        const iv = subtract(coverY([cs], x0 + pitch / 2), cutsAt(cutTris, false, x0 + pitch / 2));
        boards += sum(iv.map(([a, b]) => Math.ceil((b - a) / 12 / BOARD_LENGTH_FT)));
        if (iv.length) crossings += fr.joistXs.length;
        if (x0 > cs.x) iv.forEach(([a, b]) => rowLines.push({ y: x0, x0: a, x1: b, vertical: true }));
        boardRows++;
      }
    }
    const screws = Math.ceil(crossings * 2 * 1.05);
    deckingItems = [
      { key: "boards", name: "Deck boards", spec: `5/4x6 wood deck board x ${BOARD_LENGTH_FT}' (+10%)`, qty: Math.ceil(boards * 1.1), unit: "pcs" },
      { key: "fascia", name: "Fascia boards", spec: `1x8 x ${STOCK_RIM_FT}'`, qty: sum(exposedRuns.map(pieces16)), unit: "pcs" },
    ];
    fastenerItems = [{ key: "screws", name: "Deck screws", spec: `2-1/2" exterior screws (${screws} ct)`, qty: Math.ceil(screws / 350), unit: "box" }];
  }

  // Diagonal / herringbone field: boards at 45°, estimated by field area with extra waste for angled cuts.
  const patternLines: Seg[] = [];
  const seams: Seg[] = [];
  const seamJoists: { x: number; y0: number; y1: number }[] = [];
  if (patterned) {
    const step = pitch * Math.SQRT2;
    const bands = pattern === "herringbone" ? Math.max(2, Math.round(totalW / HERRINGBONE_BAND_IN)) : 1;
    const bandW = totalW / bands;
    for (const sec of sections) {
      for (let k = 0; k < bands; k++) {
        const x0 = Math.max(sec.x, k * bandW);
        const x1 = Math.min(sec.x + sec.w, (k + 1) * bandW);
        if (x1 - x0 > 0.5) diagonalLines({ x: x0, y: sec.y, w: x1 - x0, d: sec.d }, k % 2 ? -1 : 1, step, patternLines);
      }
    }
    for (let k = 1; k < bands; k++) {
      const x = k * bandW;
      for (const fr of frames) {
        if (fr.cross || x <= fr.s.x || x >= fr.s.x + fr.s.w) continue;
        seams.push({ x0: x, y0: fr.s.y, x1: x, y1: fr.s.y + fr.s.d });
        seamJoists.push({ x: x - 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d }, { x: x + 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d });
        breakerJoistCount += 2 * fr.spanCount;
      }
    }
    const fieldGrow = boardType === "composite" ? (BOARD_FACE_IN + GAP) * Math.SQRT2 : 0;
    const clipped = clipSegs([...patternLines], cuts.map((t) => cutTri(t, fieldGrow)));
    patternLines.length = 0;
    patternLines.push(...clipped);
    const fieldArea = sum(sections.map((sec) => sec.w * sec.d)) - sum((composite?.strips ?? []).map((r) => r.w * r.d)) - sum(cuts.map((t) => (t.c + fieldGrow) ** 2 / 2));
    const lf = fieldArea / pitch / 12; // linear feet of field board
    const waste = PATTERN_WASTE[pattern];
    const pct = `+${Math.round(waste * 100)}%`;
    const boardsN = Math.ceil((lf * (1 + waste)) / 16);
    const crossings = Math.ceil(((lf * 12) / (joistSpacing * Math.SQRT2)) * 1.05);
    const label = PATTERN_LABEL[pattern].toLowerCase();
    if (boardType === "composite") {
      deckingItems = [
        { key: "pattern-boards", name: "Grooved-edge boards", spec: `Composite field x 16' · ${label} (${pct} angled-cut waste)`, qty: boardsN, unit: "pcs" },
        ...deckingItems.filter((it) => !it.key.startsWith("grooved-")),
      ];
      fastenerItems = fastenerItems.map((it) => (it.key === "clips" ? { ...it, spec: `Grooved-edge clips (${crossings} ct)`, qty: Math.ceil(crossings / 90) } : it));
    } else {
      deckingItems = [
        { key: "boards", name: "Deck boards", spec: `5/4x6 wood deck board x 16' · ${label} (${pct} angled-cut waste)`, qty: boardsN, unit: "pcs" },
        ...deckingItems.filter((it) => it.key !== "boards"),
      ];
      fastenerItems = [{ key: "screws", name: "Deck screws", spec: `2-1/2" exterior screws (${crossings * 2} ct)`, qty: Math.ceil((crossings * 2) / 350), unit: "box" }];
    }
    rowLines.length = 0;
    boardRows = patternLines.length;
    warnings.push(`${PATTERN_LABEL[pattern]} decking: joists set to 12" on center${seams.length ? `, with doubled joists under ${bands - 1} herringbone seam line(s) on the deck${input.stairSide !== "none" && (input.landings.top || input.landings.mid || input.landings.bottom) ? " plus doubled joists under landing seams" : ""}` : ""}. Boards include ${pct} for angled cuts.`);
  }

  const footingCuFt = Math.PI * 0.5 * 0.5 * 3; // 12" dia x 36" deep
  const concreteBags = Math.ceil((footingCuFt * postCount) / 0.6);

  if (heightIn > 30 && input.railing === "none") warnings.push("Deck over 30\" high: guardrails required. Select a railing option.");

  // Stairs
  const stairs = stairLayout(input, edges);
  const stairEdge = edges.find((e) => e.key === input.stairSide && !e.house);
  if (stairs && stairEdge && stairEdge.len < input.stairWidth - 0.5)
    warnings.push(`Stairs narrowed to ${ftIn(stairEdge.len)} (you chose ${ftIn(input.stairWidth)}): angled corners leave only ${ftIn(stairEdge.len)} of straight ${stairEdge.label.toLowerCase()} edge. Make the cuts smaller or pick a narrower stair.`);
  if (input.stairSide !== "none" && Math.ceil(heightIn / MAX_RISER_IN) < 2) warnings.push("Deck is low enough for a single step: no stair stringers needed.");
  const stairItems: MaterialItem[] = [];
  const landingGroup: MaterialItem[] = [];
  if (stairs) {
    const { widthIn: sw, treads, risers, stringers, flights, landings } = stairs;
    const perStock = Math.max(1, Math.floor(192 / sw)); // 16' stock
    const treadScrews = treads * 2 * stringers * 2;
    const comp = boardType === "composite";
    const multi = flights.filter((f) => f.treads).length > 1;
    flights.forEach((f, i) => {
      if (!f.treads) return; // a single step off a landing needs no stringers
      const stringerFt = lumberLen(Math.hypot(f.riseIn, f.runIn + TREAD_RUN_IN) / 12 + 1);
      stairItems.push({ key: `stringers${multi ? `-${i + 1}` : ""}`, name: `Stair stringers${multi ? ` · flight ${i + 1}` : ""}`, spec: `2x12 x ${stringerFt}' (${f.risers} risers @ ${stairs.riserIn.toFixed(2)}")`, qty: stringers, unit: "pcs" });
    });
    const TREAD_FRAME_IN = 5.5; // one board: nosing across the front, one each side
    const framedTreads = input.stairFrame
      ? (() => {
          const fieldLen = sw - 2 * TREAD_FRAME_IN;
          const sideLen = TREAD_RUN_IN + 0.5; // full tread depth (two 5-1/2" boards)
          const frameQty = Math.ceil(treads / perStock) + Math.ceil((treads * 2) / Math.floor(192 / sideLen));
          const fieldQty = Math.ceil(treads / Math.max(1, Math.floor(192 / fieldLen)));
          return [
            { key: "tread-frame", name: "Tread frame boards", spec: `${comp ? "Composite square-edge" : "5/4x6 wood"} x 16' (nosing + 2 sides per tread, ${treads} treads)`, qty: frameQty, unit: "pcs" },
            { key: "tread-field", name: "Tread field boards", spec: `${comp ? "Composite field" : "5/4x6 wood deck board"} x 16' (1 per tread, cut to ${ftIn(fieldLen)})`, qty: fieldQty, unit: "pcs" },
          ];
        })()
      : [{ key: "treads", name: "Tread boards", spec: `${comp ? "Composite square-edge" : "5/4x6 wood"} x 16' (2 per tread, ${treads} treads)`, qty: Math.ceil((treads * 2) / perStock), unit: "pcs" }];
    stairItems.push(
      ...framedTreads,
      { key: "risers", name: "Riser boards", spec: comp ? "Composite fascia x 16'" : "1x8 x 16'", qty: Math.ceil(risers / perStock), unit: "pcs" },
      { key: "stringer-hangers", name: "Stringer connectors", spec: "Galv. stair stringer hanger", qty: stringers * flights.filter((f) => f.treads).length, unit: "pcs" },
      { key: "tread-screws", name: "Tread screws", spec: `${comp ? "Composite" : "Exterior"} 2-1/2" (${treadScrews} ct)`, qty: Math.ceil(treadScrews / 350), unit: "box" },
    );
    if (!landings.some((l) => l.kind === "bottom")) {
      stairItems.push({ key: "landing-pad", name: "Landing pad concrete", spec: `${ftIn(sw + 12)} x 3' x 4" pad, 80 lb bag`, qty: Math.ceil(((sw + 12) * 36 * 4) / 1728 / 0.6), unit: "bag" });
    }
    landings.forEach((l) => {
      landingGroup.push(...landingItems(l, input));
      deckingItems.push(...landingDeckingItems(l, input));
    });
    const pieces = [...flights.filter((f) => f.treads).map((f) => [f.a, f.b, add(f.a, f.out, f.runIn), add(f.b, f.out, f.runIn)]), ...landings.map((l) => l.corners)];
    const box = (pts: Pt[]) => ({ x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) });
    const turned = landings.some((l) => l.turn && l.turn !== "straight");
    const fix = turned ? "turn the landing the other way or move the stairs" : "move the stairs";
    const inHouse = (pt: Pt) =>
      input.shape === "corner" ? pt.y < input.wingDepthIn - 0.5 && (input.wingPos === "side-left" ? pt.x > input.wingWidthIn + 0.5 : pt.x < input.widthIn - 0.5) : pt.y < -0.5;
    if ((attached || input.shape === "corner") && pieces.flat().some(inHouse)) {
      warnings.push(`Stairs run into the house wall: ${fix}.`);
    }
    const hitsDeck = pieces.some((pts) => {
      const b = box(pts);
      return sections.some((sec) => Math.min(b.x1, sec.x + sec.w) - Math.max(b.x0, sec.x) > 1 && Math.min(b.y1, sec.y + sec.d) - Math.max(b.y0, sec.y) > 1);
    });
    if (hitsDeck) warnings.push(`Stairs or a landing run into the deck: ${fix}.`);
    if (stairs.midSkipped) warnings.push("Middle landing needs at least 3 risers of stairs: it was left out.");
    if (heightIn > 147 && !landings.some((l) => l.kind === "mid")) warnings.push("Total rise over 12' 3\": an intermediate stair landing is required.");
    if (risers >= 4 && input.railing === "none") warnings.push("Stairs with 4+ risers require a handrail. Select a railing option.");
    if (landings.some((l) => l.kind !== "bottom" && l.heightIn > 30) && input.railing === "none") warnings.push("Landings over 30\" high need guardrails. Select a railing option.");
    if (input.railing !== "none") {
      const alu = input.railing === "aluminum";
      const maxBay = alu ? 90 : RAIL_POST_MAX_IN;
      const lines: [Pt, Pt][] = [];
      const posts = new Map<string, Pt>();
      const addPost = (p: Pt) => posts.set(`${Math.round(p.x)},${Math.round(p.y)}`, p);
      let stairPieces = 0;
      let balusters = 0;
      const secs: Record<number, number> = {};
      const houseTop = attached && stairs.vertical && !landings.some((l) => l.kind === "top") && Math.min(stairs.a.y, stairs.b.y) < 1;
      // Handrails along each flight (4+ risers in total)
      if (risers >= 4) {
        flights.forEach((f, fi) => {
          if (!f.treads) return;
          const slopeIn = Math.hypot(f.riseIn, f.runIn);
          const sideBays = Math.max(1, Math.ceil(slopeIn / maxBay));
          for (const e of [f.a, f.b]) {
            const end = add(e, f.out, f.runIn);
            lines.push([e, end]);
            const first = fi === 0 && houseTop && e.y < 1 ? 0 : 1;
            for (let k = first; k <= sideBays; k++) addPost({ x: e.x + (end.x - e.x) * (k / sideBays), y: e.y + (end.y - e.y) * (k / sideBays) });
          }
          stairPieces += 2 * Math.ceil(slopeIn / 192);
          balusters += 2 * Math.ceil(f.runIn / 5);
          const sec = ALU_SECTIONS_IN.find((s2) => s2 >= slopeIn / sideBays) ?? 90;
          secs[sec] = (secs[sec] ?? 0) + sideBays * 2;
        });
      }
      // Guards around raised landings (top / middle over 30")
      let guardLen = 0;
      let guardPieces = 0;
      let guardBays = 0;
      const guardSecs: Record<number, number> = {};
      const fi = (k: number) => flights[Math.min(k, flights.length - 1)];
      for (const l of landings.filter((x) => x.kind !== "bottom" && x.heightIn > 30)) {
        const openings: [Pt, Pt][] =
          l.kind === "top"
            ? [[l.corners[0], l.corners[1]], [fi(0).a, fi(0).b]]
            : [[add(fi(0).a, fi(0).out, fi(0).runIn), add(fi(0).b, fi(0).out, fi(0).runIn)], [fi(1).a, fi(1).b]];
        for (const [p, q] of landingGuardRuns(l.corners, openings)) {
          const len = Math.hypot(q.x - p.x, q.y - p.y);
          const bays = Math.max(1, Math.ceil(len / maxBay));
          lines.push([p, q]);
          for (let k = 0; k <= bays; k++) addPost({ x: p.x + ((q.x - p.x) * k) / bays, y: p.y + ((q.y - p.y) * k) / bays });
          guardLen += len;
          guardPieces += pieces16(len);
          guardBays += bays;
          const sec = ALU_SECTIONS_IN.find((s2) => s2 >= len / bays) ?? 90;
          guardSecs[sec] = (guardSecs[sec] ?? 0) + bays;
        }
      }
      if (lines.length) {
        stairs.rail = { lines, posts: [...posts.values()] };
        const postCt = posts.size;
        if (!alu) {
          stairItems.push({ key: "stair-rail-posts", name: "Stair rail posts", spec: "4x4 x 8' (PT)", qty: postCt, unit: "pcs" });
          if (stairPieces) {
            stairItems.push(
              { key: "stair-rail-cap", name: "Stair cap rail", spec: "2x6 x 16'", qty: stairPieces, unit: "pcs" },
              { key: "stair-rail-rails", name: "Stair top & bottom rails", spec: "2x4 x 16'", qty: stairPieces * 2, unit: "pcs" },
              { key: "stair-balusters", name: "Stair balusters", spec: '2x2 x 42"', qty: balusters, unit: "pcs" },
            );
          }
          if (guardPieces) {
            stairItems.push(
              { key: "landing-rail-cap", name: "Landing guard cap rail", spec: `2x6 x 16' (${ftIn(guardLen)} run)`, qty: guardPieces, unit: "pcs" },
              { key: "landing-rail-rails", name: "Landing guard top & bottom rails", spec: "2x4 x 16'", qty: guardPieces * 2, unit: "pcs" },
              { key: "landing-balusters", name: "Landing guard balusters", spec: '2x2 x 36" (4" max gap)', qty: Math.ceil(guardLen / 5), unit: "pcs" },
            );
          }
        } else {
          Object.entries(secs).forEach(([sec, n]) => stairItems.push({ key: `stair-rail-sections-${sec}`, name: "Aluminum stair sections", spec: `36" x ${ftIn(Number(sec))} stair rail`, qty: n, unit: "pcs" }));
          Object.entries(guardSecs).forEach(([sec, n]) => stairItems.push({ key: `landing-rail-sections-${sec}`, name: "Aluminum landing guard sections", spec: `36" x ${ftIn(Number(sec))} pre-assembled`, qty: n, unit: "pcs" }));
          stairItems.push({ key: "stair-rail-posts", name: "Aluminum stair posts", spec: '2-1/2" x 42" w/ base plate', qty: postCt, unit: "pcs" });
          if (guardBays) stairItems.push({ key: "landing-rail-lags", name: "Landing post lag screws", spec: '3/8" x 5" SS', qty: postCt * 4, unit: "pcs" });
        }
      }
    }
  }

  // Railing (36" residential guard, gap at stair opening)
  const rail = input.railing === "none" ? null : railLayout(edges, input.railing === "aluminum" ? ALU_SECTIONS_IN[ALU_SECTIONS_IN.length - 1] : RAIL_POST_MAX_IN, stairs);
  let railItems: MaterialItem[] = [];
  if (rail) {
    const railPosts = rail.posts.length;
    const railLenIn = sum(rail.runs.map((r) => r.len));
    const blocks = railPosts * 2;
    if (input.railing === "wood") {
      const runPieces = sum(rail.runs.map((r) => pieces16(r.len)));
      const balusters = sum(rail.runs.map((r) => Math.ceil(r.len / 5))); // 1.5" + 3.5" gap
      const balScrews = balusters * 4;
      railItems = [
        { key: "rail-posts", name: "Rail posts (PT)", spec: "4x4 x 8' (cut to 4')", qty: Math.ceil(railPosts / 2), unit: "pcs" },
        { key: "rail-cap", name: "Top cap rail", spec: "2x6 x 16'", qty: runPieces, unit: "pcs" },
        { key: "rail-rails", name: "Top & bottom rails", spec: "2x4 x 16'", qty: runPieces * 2, unit: "pcs" },
        { key: "balusters", name: "Balusters", spec: '2x2 x 36" (4" max gap)', qty: balusters, unit: "pcs" },
        { key: "rail-bolts", name: "Post bolts", spec: '1/2" x 8" hex w/ washers', qty: railPosts * 2, unit: "pcs" },
        blockItem("rail-blocking", "Post blocking", blocks),
        { key: "rail-screws", name: "Baluster screws", spec: `2-1/2" exterior (${balScrews} ct)`, qty: Math.ceil(balScrews / 350), unit: "box" },
      ];
    } else {
      // Per run: equal bays, each using the shortest stock section that covers it.
      const secs: Record<number, number> = {};
      for (const r of rail.runs) {
        const sec = ALU_SECTIONS_IN.find((s) => s >= r.len / r.bays) ?? 90;
        secs[sec] = (secs[sec] ?? 0) + r.bays;
      }
      railItems = [
        ...Object.entries(secs).map(([sec, n]) => ({ key: `rail-sections-${sec}`, name: "Aluminum rail sections", spec: `36" x ${ftIn(Number(sec))} pre-assembled`, qty: n, unit: "pcs" })),
        { key: "rail-posts", name: "Aluminum posts", spec: `2-1/2" x 36" w/ base plate (${ftIn(railLenIn)} run)`, qty: railPosts, unit: "pcs" },
        { key: "rail-lags", name: "Base lag screws", spec: '3/8" x 5" SS', qty: railPosts * 4, unit: "pcs" },
        blockItem("rail-blocking", "Post blocking", blocks),
      ];
    }
  }
  if (heightIn > 144) warnings.push("Very tall deck: consult an engineer for post bracing.");
  if (maxSpanCount > 1) warnings.push(`${joistSize} joists span max ${ftIn(maxSpanIn)} at ${joistSpacing}" OC: intermediate beam(s) added.`);
  if (boardType === "composite" && joistSpacing > 16) warnings.push("Composite decking typically requires joists at 16\" OC or less.");

  for (const t of cuts.filter((q) => q.house)) {
    const len = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
    ledgerPieces += pieces16(len);
    ledgerLags += Math.ceil(len / 16) * 2;
  }
  const hasLedger = ledgerPieces > 0;
  // Angled corners: a rim joist along each 45° cut, with skewed hangers where joists land on it.
  const angleRimByFt: Record<number, number> = {};
  cuts.filter((t) => !t.house).forEach((t) => {
    const ft = lumberLen((t.c * Math.SQRT2) / 12);
    angleRimByFt[ft] = (angleRimByFt[ft] ?? 0) + 1;
  });
  const angleRimItems = Object.entries(angleRimByFt).map(([ft, n]) => ({ key: `angle-rim-${ft}`, name: "Angled rim joists", spec: `${joistSize} x ${ft}' (45° corner)`, qty: n, unit: "pcs" }));
  const skewHangers = sum(cuts.map((t) => sum(frames.filter((f) => !f.cross).map((f) => f.joistXs.filter((x) => x > Math.min(t.a.x, t.b.x) + 0.5 && x < Math.max(t.a.x, t.b.x) - 0.5 && x > f.s.x && x < f.s.x + f.s.w && t.v.y >= f.s.y - 0.01 && t.v.y <= f.s.y + f.s.d + 0.01).length))));
  cuts.forEach((t) => {
    const want = input.corners?.[t.idx] ?? 0;
    if (want > t.c + 0.5) warnings.push(`${t.label} angled corner limited to ${ftIn(t.c)} (leaves at least 1' of straight edge on each side).`);
  });
  const groups: MaterialGroup[] = [
    {
      title: "FRAMING",
      items: [
        ...Object.entries(joistByFt).map(([ft, n]) => ({ key: `joists-${ft}`, name: "Joists", spec: `${joistSize} x ${ft}'`, qty: n, unit: "pcs" })),
        { key: "rim", name: "Rim joists", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: rimPieces, unit: "pcs" },
        ...(hasLedger ? [{ key: "ledger", name: "Ledger board", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: ledgerPieces, unit: "pcs" }] : []),
        ...(headerPieces ? [{ key: "wing-header", name: "Wing header (doubled rim)", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: headerPieces, unit: "pcs" }] : []),
        { key: "beams", name: "Beam plies", spec: `${beamSize.replace("(2) ", "")} x ${STOCK_RIM_FT}'`, qty: beamPieces, unit: "pcs" },
        { key: "posts", name: "Posts (PT)", spec: `${postSize} x ${postStockFt}'`, qty: postCount, unit: "pcs" },
        ...(breakerJoistCount ? [{ key: "breaker-joists", name: seamJoists.length ? "Seam support joists" : "Breaker support joists", spec: `${joistSize} x ${longestJoistFt}' (doubled at ${seamJoists.length ? "herringbone seams" : "breakers"})`, qty: breakerJoistCount, unit: "pcs" }] : []),
        ...angleRimItems,
        ...(blocking ? [blockItem("blocking", "Mid-span blocking", blocking)] : []),
      ],
    },
    { title: "DECKING", items: deckingItems },
    ...(railItems.length ? [{ title: "RAILING", items: railItems }] : []),
    ...(stairItems.length ? [{ title: "STAIRS", items: stairItems }] : []),
    ...(landingGroup.length ? [{ title: "LANDINGS", items: landingGroup }] : []),
    ...(rainItems.length ? [{ title: "UNDER-DECK DRAINAGE", items: rainItems }] : []),
    {
      title: "HARDWARE",
      items: [
        ...fastenerItems,
        ...(hangers
          ? [
              { key: "hangers", name: "Joist hangers", spec: `${joistSize} face-mount`, qty: hangers, unit: "pcs" },
              { key: "hanger-nails", name: "Hanger nails", spec: '1-1/2" 10d galv.', qty: hangers * 10, unit: "pcs" },
            ]
          : []),
        ...(skewHangers ? [{ key: "skew-hangers", name: "45° skewed joist hangers", spec: `${joistSize} for joists meeting the angled rim`, qty: skewHangers, unit: "pcs" }] : []),
        ...(hasLedger ? [{ key: "ledger-lags", name: "Ledger lags", spec: '1/2" x 4" w/ washers', qty: ledgerLags, unit: "pcs" }] : []),
        { key: "ties", name: "Hurricane ties", spec: "Joist-to-beam", qty: ties, unit: "pcs" },
        { key: "post-caps", name: "Post caps", spec: `${postSize} to ${beamSize}`, qty: postCount, unit: "pcs" },
        { key: "post-bases", name: "Post bases", spec: input.footing === "diamond" ? `${postSize} Diamond Pier bracket` : `${postSize} adjustable`, qty: postCount, unit: "pcs" },
        { key: "bolts", name: "Carriage bolts", spec: '1/2" x 8" w/ nut', qty: postCount * 2, unit: "pcs" },
      ],
    },
    {
      title: "FOOTINGS",
      items:
        input.footing === "diamond"
          ? [
              { key: "piers", name: "Diamond Pier heads", spec: "DP-50 precast pier", qty: postCount, unit: "pcs" },
              { key: "pier-pins", name: "Pier pins", spec: '50" galv. (4 per pier)', qty: postCount * 4, unit: "pcs" },
            ]
          : [
              { key: "footings", name: "Footings", spec: '12" dia x 36" deep', qty: postCount, unit: "pcs" },
              { key: "tubes", name: "Form tubes", spec: '12" x 4\'', qty: postCount, unit: "pcs" },
              { key: "concrete", name: "Concrete mix", spec: "80 lb bag", qty: concreteBags, unit: "bag" },
            ],
    },
  ];

  return {
    input,
    shape,
    frames,
    joistSize,
    beamSize,
    postSize,
    postCount,
    joistSpanIn,
    boardRows,
    rowLines,
    patternLines,
    seams,
    seamJoists,
    composite,
    rail: rail ? { runs: rail.runs.map(({ a, b }) => ({ a, b })), posts: rail.posts } : null,
    stairs,
    // Shoelace area of the outline, so angled corners are taken off.
    areaSqFt: Math.abs(sum(shape.outline.map((p, k) => { const q = shape.outline[(k + 1) % shape.outline.length]; return p.x * q.y - q.x * p.y; }))) / 2 / 144,
    groups,
    warnings,
  };
}
