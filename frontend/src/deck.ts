// Deck framing + material calculator (imperial, rectangular & L-shaped decks).
// Simplified prescriptive rules; always verify with local building codes.

export type Shape = "rect" | "l";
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
  wingDepthIn: number; // wing, front-back extent
  attached: boolean; // ledger-attached to house vs freestanding
};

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
};

export type Section = Rect & { name: "main" | "wing"; support: "ledger" | "hung" | "free" };
export type Edge = { key: string; label: string; a: Pt; b: Pt; out: Pt; house: boolean; len: number; vertical: boolean };

const DIRS = { front: { x: 0, y: 1 }, back: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const inside = (r: Rect, p: Pt) => p.x >= r.x - 0.01 && p.x <= r.x + r.w + 0.01 && p.y >= r.y - 0.01 && p.y <= r.y + r.d + 0.01;

// Main section touches the house along y=0; an optional wing makes the L.
export function deckShape(i: ShapeInput) {
  const { widthIn: W, depthIn: D, attached } = i;
  const ww = i.wingWidthIn;
  const wd = i.wingDepthIn;
  const isL = i.shape === "l";
  const main: Section = { name: "main", x: isL && i.wingPos === "side-left" ? ww : 0, y: 0, w: W, d: D, support: attached ? "ledger" : "free" };
  let wing: Section | null = null;
  let poly: Pt[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D }, { x: 0, y: D }];
  if (isL) {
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
  const sections = wing ? [main, wing] : [main];
  poly = poly.filter((p, k) => {
    const n = poly[(k + 1) % poly.length];
    return Math.abs(p.x - n.x) > 0.01 || Math.abs(p.y - n.y) > 0.01;
  });
  const totalW = Math.max(...sections.map((s) => s.x + s.w));
  const totalD = Math.max(...sections.map((s) => s.y + s.d));
  const raw = poly.map((a, k) => {
    const b = poly[(k + 1) % poly.length];
    const out = { x: Math.sign(b.y - a.y), y: -Math.sign(b.x - a.x) };
    const dir = (Object.keys(DIRS) as (keyof typeof DIRS)[]).find((n) => DIRS[n].x === out.x && DIRS[n].y === out.y)!;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const onWing = !!wing && inside(wing, mid) && !inside(main, mid);
    return { a, b, out, dir, onWing, len: Math.hypot(b.x - a.x, b.y - a.y), vertical: a.x === b.x, house: attached && dir === "back" && a.y === 0 };
  });
  const edges: Edge[] = raw.map((e) => {
    const dup = raw.filter((o) => o.dir === e.dir).length > 1;
    return {
      key: dup && e.onWing ? `wing-${e.dir}` : e.dir,
      label: dup ? `${e.onWing ? "WING" : "MAIN"} ${e.dir.toUpperCase()}` : e.dir.toUpperCase(),
      a: e.a,
      b: e.b,
      out: e.out,
      house: e.house,
      len: e.len,
      vertical: e.vertical,
    };
  });
  return { sections, outline: poly, edges, totalW, totalD };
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
function subtract(iv: Iv[], cuts: Iv[]): Iv[] {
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
const MAX_POST_SPACING_IN = 96;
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
export type RowLine = { y: number; x0: number; x1: number };

export type StairPlan = {
  side: string; // edge key
  label: string;
  a: Pt; // opening start on deck edge
  b: Pt; // opening end on deck edge
  out: Pt; // outward unit vector
  vertical: boolean;
  widthIn: number;
  risers: number;
  riserIn: number;
  treads: number;
  runIn: number;
  stringers: number;
  rail: { lines: [Pt, Pt][]; posts: Pt[] } | null; // stair handrails (plan view)
};

export type FramePlan = { s: Section; spanCount: number; span: number; joistXs: number[]; beamYs: number[]; posts: Pt[]; postBayIn: number };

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
  composite: { frameW: number; strips: Rect[]; breakers: Rect[]; breakerJoists: { x: number; y0: number; y1: number }[] } | null;
  rail: { runs: { a: Pt; b: Pt }[]; posts: Pt[] } | null;
  stairs: StairPlan | null;
  areaSqFt: number;
  groups: MaterialGroup[];
  warnings: string[];
};

// ---------- layout pieces ----------
function frameSection(s: Section, spacing: number, maxSpanIn: number): FramePlan {
  const spanCount = Math.max(1, Math.ceil(s.d / maxSpanIn));
  const span = s.d / spanCount;
  const beamYs: number[] = [];
  for (let k = s.support === "free" ? 0 : 1; k <= spanCount; k++) beamYs.push(s.y + k * span);
  const joistXs: number[] = [];
  for (let x = s.x; x < s.x + s.w - 0.5; x += spacing) joistXs.push(x);
  joistXs.push(s.x + s.w);
  const bays = Math.max(1, Math.ceil(s.w / MAX_POST_SPACING_IN));
  const postXs = Array.from({ length: bays + 1 }, (_, k) => s.x + (k * s.w) / bays);
  const posts = beamYs.flatMap((y) => postXs.map((x) => ({ x, y })));
  return { s, spanCount, span, joistXs, beamYs, posts, postBayIn: s.w / bays };
}

function stairLayout(input: DeckInput, edges: Edge[]): StairPlan | null {
  const edge = edges.find((e) => e.key === input.stairSide && !e.house);
  const risers = Math.ceil(input.heightIn / MAX_RISER_IN);
  if (!edge || risers < 2) return null;
  const sw = Math.min(input.stairWidth, edge.len);
  const off = input.stairPos === "start" ? 0 : input.stairPos === "center" ? (edge.len - sw) / 2 : edge.len - sw;
  const start = edge.vertical ? Math.min(edge.a.y, edge.b.y) : Math.min(edge.a.x, edge.b.x);
  const a = edge.vertical ? { x: edge.a.x, y: start + off } : { x: start + off, y: edge.a.y };
  const b = edge.vertical ? { x: edge.a.x, y: start + off + sw } : { x: start + off + sw, y: edge.a.y };
  const treads = risers - 1;
  const stringers = Math.floor(sw / (input.boardType === "composite" ? 12 : 16)) + 1;
  return { side: edge.key, label: edge.label, a, b, out: edge.out, vertical: edge.vertical, widthIn: sw, risers, riserIn: input.heightIn / risers, treads, runIn: treads * TREAD_RUN_IN, stringers, rail: null };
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
export function calculateDeck(input: DeckInput): DeckPlan {
  const { heightIn, joistSpacing, joistSize, boardType, attached } = input;
  const shape = deckShape(input);
  const { sections, edges, totalW, totalD } = shape;
  const warnings: string[] = [];
  const maxSpanIn = JOIST_SPANS[joistSpacing].find(([size]) => size === joistSize)![1] * 12;

  // Framing per section
  const frames = sections.map((s) => frameSection(s, joistSpacing, maxSpanIn));
  const beamSize = Math.max(...frames.map((f) => f.postBayIn)) / 12 > 6 ? "(2) 2x10" : "(2) 2x8";
  const postSize = heightIn > 72 ? "6x6" : "4x4";
  const postCount = sum(frames.map((f) => f.posts.length));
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
    joistByFt[ft] = (joistByFt[ft] ?? 0) + f.joistXs.length * f.spanCount;
    rimPieces += pieces16(f.s.w) * (f.s.support === "free" ? 2 : 1);
    if (f.s.support === "ledger") {
      ledgerPieces += pieces16(f.s.w);
      ledgerLags += Math.ceil(f.s.w / 16) * 2;
    }
    if (f.s.support === "hung") headerPieces += pieces16(f.s.w);
    if (f.s.support !== "free") hangers += Math.max(0, f.joistXs.length - 2);
    beamPieces += f.beamYs.length * 2 * pieces16(f.s.w);
    ties += f.joistXs.length * f.beamYs.length;
    if (f.span > 96) blocking += (f.joistXs.length - 1) * f.spanCount;
  }
  const joistsAt = (y: number) => sum(frames.filter((f) => y > f.s.y && y < f.s.y + f.s.d).map((f) => f.joistXs.length));

  // Decking
  const pitch = BOARD_FACE_IN + GAP;
  const exposed = edges.filter((e) => !e.house);
  const exposedRuns = exposed.map((e) => e.len);
  const rowLines: RowLine[] = [];
  let boardRows: number;
  let deckingItems: MaterialItem[];
  let fastenerItems: MaterialItem[];
  let breakerJoistCount = 0;
  let composite: DeckPlan["composite"] = null;

  if (boardType === "composite") {
    const f = BOARD_FACE_IN;
    const strips: Rect[] = exposed.map((e) =>
      e.vertical
        ? { x: e.out.x === 1 ? e.a.x - f : e.a.x, y: Math.min(e.a.y, e.b.y), w: f, d: e.len }
        : { x: Math.min(e.a.x, e.b.x), y: e.out.y === 1 ? e.a.y - f : e.a.y, w: e.len, d: f },
    );
    // Breakers split any field run longer than 20'
    const fieldLen = totalW - 2 * (f + GAP);
    const segCount = Math.max(1, Math.ceil(fieldLen / COMPOSITE_MAX_IN));
    const segLen = (fieldLen - (segCount - 1) * (f + 2 * GAP)) / segCount;
    const breakers: Rect[] = [];
    const breakerJoists: { x: number; y0: number; y1: number }[] = [];
    for (let k = 0; k < segCount - 1; k++) {
      const bx = f + GAP + (k + 1) * segLen + k * (f + 2 * GAP) + GAP;
      const cx = bx + f / 2;
      const cuts = strips.filter((st) => cx > st.x && cx < st.x + st.w).map((st): Iv => [st.y - GAP, st.y + st.d + GAP]);
      subtract(coverY(sections, cx), cuts).forEach(([y0, y1]) => breakers.push({ x: bx, y: y0, w: f, d: y1 - y0 }));
      for (const fr of frames) {
        if (cx > fr.s.x && cx < fr.s.x + fr.s.w) {
          breakerJoistCount += 2 * fr.spanCount;
          breakerJoists.push({ x: bx - 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d }, { x: bx + f + 1.5, y0: fr.s.y, y1: fr.s.y + fr.s.d });
        }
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
      const iv = subtract(coverX(sections, yc), cuts).filter(([a, b]) => b - a > 1);
      for (const [a, b] of iv) {
        const ft = compositeLen((b - a) / 12);
        groovedByFt[ft] = (groovedByFt[ft] ?? 0) + 1;
        if (r > 0) rowLines.push({ y: y0, x0: a, x1: b });
      }
      crossings += joistsAt(yc);
    }
    boardRows = rows;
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
    if (breakers.length) warnings.push(`Field over 20': ${segCount - 1} breaker line(s) added with doubled joists below.`);
    composite = { frameW: f, strips, breakers, breakerJoists };
  } else {
    const rows = Math.ceil(totalD / pitch);
    let boards = 0;
    let crossings = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = r * pitch;
      const yc = Math.min(y0 + pitch / 2, totalD - 0.01);
      const iv = coverX(sections, yc);
      boards += sum(iv.map(([a, b]) => Math.ceil((b - a) / 12 / BOARD_LENGTH_FT)));
      crossings += joistsAt(yc);
      if (r > 0) iv.forEach(([a, b]) => rowLines.push({ y: y0, x0: a, x1: b }));
    }
    boardRows = rows;
    const screws = Math.ceil(crossings * 2 * 1.05);
    deckingItems = [
      { key: "boards", name: "Deck boards", spec: `5/4x6 wood deck board x ${BOARD_LENGTH_FT}' (+10%)`, qty: Math.ceil(boards * 1.1), unit: "pcs" },
      { key: "fascia", name: "Fascia boards", spec: `1x8 x ${STOCK_RIM_FT}'`, qty: sum(exposedRuns.map(pieces16)), unit: "pcs" },
    ];
    fastenerItems = [{ key: "screws", name: "Deck screws", spec: `2-1/2" exterior screws (${screws} ct)`, qty: Math.ceil(screws / 350), unit: "box" }];
  }

  const footingCuFt = Math.PI * 0.5 * 0.5 * 3; // 12" dia x 36" deep
  const concreteBags = Math.ceil((footingCuFt * postCount) / 0.6);

  if (heightIn > 30 && input.railing === "none") warnings.push("Deck over 30\" high: guardrails required. Select a railing option.");

  // Stairs
  const stairs = stairLayout(input, edges);
  if (input.stairSide !== "none" && Math.ceil(heightIn / MAX_RISER_IN) < 2) warnings.push("Deck is low enough for a single step: no stair stringers needed.");
  const stairItems: MaterialItem[] = [];
  if (stairs) {
    const { widthIn: sw, treads, risers, runIn, stringers } = stairs;
    const stringerFt = lumberLen(Math.hypot(heightIn, runIn + TREAD_RUN_IN) / 12 + 1);
    const perStock = Math.max(1, Math.floor(192 / sw)); // 16' stock
    const treadScrews = treads * 2 * stringers * 2;
    const padBags = Math.ceil(((sw + 12) * 36 * 4) / 1728 / 0.6);
    const comp = boardType === "composite";
    stairItems.push(
      { key: "stringers", name: "Stair stringers", spec: `2x12 x ${stringerFt}' (${risers} risers @ ${stairs.riserIn.toFixed(2)}")`, qty: stringers, unit: "pcs" },
      { key: "treads", name: "Tread boards", spec: `${comp ? "Composite square-edge" : "5/4x6 wood"} x 16' (2 per tread, ${treads} treads)`, qty: Math.ceil((treads * 2) / perStock), unit: "pcs" },
      { key: "risers", name: "Riser boards", spec: comp ? "Composite fascia x 16'" : "1x8 x 16'", qty: Math.ceil(risers / perStock), unit: "pcs" },
      { key: "stringer-hangers", name: "Stringer connectors", spec: "Galv. stair stringer hanger", qty: stringers, unit: "pcs" },
      { key: "tread-screws", name: "Tread screws", spec: `${comp ? "Composite" : "Exterior"} 2-1/2" (${treadScrews} ct)`, qty: Math.ceil(treadScrews / 350), unit: "box" },
      { key: "landing-pad", name: "Landing pad concrete", spec: `${ftIn(sw + 12)} x 3' x 4" pad, 80 lb bag`, qty: padBags, unit: "bag" },
    );
    if (heightIn > 147) warnings.push("Total rise over 12' 3\": an intermediate stair landing is required.");
    if (risers >= 4 && input.railing === "none") warnings.push("Stairs with 4+ risers require a handrail. Select a railing option.");
    if (risers >= 4 && input.railing !== "none") {
      const slopeIn = Math.hypot(heightIn, runIn);
      const maxBay = input.railing === "aluminum" ? 90 : RAIL_POST_MAX_IN;
      const sideBays = Math.max(1, Math.ceil(slopeIn / maxBay));
      const houseTopPost = attached && stairs.vertical && Math.min(stairs.a.y, stairs.b.y) < 1 ? 1 : 0;
      const extraPosts = sideBays * 2 + houseTopPost; // bottom + intermediate posts per side (+ top post at house wall)
      const lines: [Pt, Pt][] = [];
      const railPts: Pt[] = [];
      for (const e of [stairs.a, stairs.b]) {
        const end = { x: e.x + stairs.out.x * runIn, y: e.y + stairs.out.y * runIn };
        lines.push([e, end]);
        const atHouse = houseTopPost && e.y < 1;
        for (let k = atHouse ? 0 : 1; k <= sideBays; k++) railPts.push({ x: e.x + (end.x - e.x) * (k / sideBays), y: e.y + (end.y - e.y) * (k / sideBays) });
      }
      stairs.rail = { lines, posts: railPts };
      if (input.railing === "wood") {
        const pieces = 2 * Math.ceil(slopeIn / 192);
        stairItems.push(
          { key: "stair-rail-posts", name: "Stair rail posts", spec: "4x4 x 8' (PT)", qty: extraPosts, unit: "pcs" },
          { key: "stair-rail-cap", name: "Stair cap rail", spec: "2x6 x 16'", qty: pieces, unit: "pcs" },
          { key: "stair-rail-rails", name: "Stair top & bottom rails", spec: "2x4 x 16'", qty: pieces * 2, unit: "pcs" },
          { key: "stair-balusters", name: "Stair balusters", spec: '2x2 x 42"', qty: 2 * Math.ceil(runIn / 5), unit: "pcs" },
        );
      } else {
        const sec = ALU_SECTIONS_IN.find((s2) => s2 >= slopeIn / sideBays) ?? 90;
        stairItems.push(
          { key: "stair-rail-sections", name: "Aluminum stair sections", spec: `36" x ${ftIn(sec)} stair rail`, qty: sideBays * 2, unit: "pcs" },
          { key: "stair-rail-posts", name: "Aluminum stair posts", spec: '2-1/2" x 42" w/ base plate', qty: extraPosts, unit: "pcs" },
        );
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
        { key: "rail-blocking", name: "Post blocking", spec: `${joistSize} cut-offs`, qty: blocks, unit: "pcs" },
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
        { key: "rail-blocking", name: "Post blocking", spec: `${joistSize} cut-offs`, qty: blocks, unit: "pcs" },
      ];
    }
  }
  if (heightIn > 144) warnings.push("Very tall deck: consult an engineer for post bracing.");
  if (maxSpanCount > 1) warnings.push(`${joistSize} joists span max ${ftIn(maxSpanIn)} at ${joistSpacing}" OC: intermediate beam(s) added.`);
  if (boardType === "composite" && joistSpacing > 16) warnings.push("Composite decking typically requires joists at 16\" OC or less.");

  const hasLedger = ledgerPieces > 0;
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
        ...(breakerJoistCount ? [{ key: "breaker-joists", name: "Breaker support joists", spec: `${joistSize} (doubled at breakers)`, qty: breakerJoistCount, unit: "pcs" }] : []),
        ...(blocking ? [{ key: "blocking", name: "Mid-span blocking", spec: `${joistSize} cut-offs`, qty: blocking, unit: "pcs" }] : []),
      ],
    },
    { title: "DECKING", items: deckingItems },
    ...(railItems.length ? [{ title: "RAILING", items: railItems }] : []),
    ...(stairItems.length ? [{ title: "STAIRS", items: stairItems }] : []),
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
    composite,
    rail: rail ? { runs: rail.runs.map(({ a, b }) => ({ a, b })), posts: rail.posts } : null,
    stairs,
    areaSqFt: sum(sections.map((s) => s.w * s.d)) / 144,
    groups,
    warnings,
  };
}
