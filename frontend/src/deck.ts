// Deck framing + material calculator (imperial, rectangular decks).
// Simplified prescriptive rules; always verify with local building codes.

export type DeckInput = {
  widthIn: number; // along the house / ledger (inches)
  depthIn: number; // projection away from house (inches)
  heightIn: number; // deck surface height above grade (inches)
  joistSpacing: 12 | 16 | 24; // inches on-center
  joistSize: JoistSize; // framing lumber chosen by user
  boardType: "composite" | "wood";
  railing: Railing;
  footing: "concrete" | "diamond";
  stairSide: StairSide;
  stairPos: "start" | "center" | "end"; // front/back: left→right; left/right: back(house)→front
  stairWidth: 36 | 48 | 60;
  attached: boolean; // ledger-attached to house vs freestanding
};

export type StairSide = "none" | "front" | "left" | "right" | "back";
export type Railing = "none" | "wood" | "aluminum";
export type Pt = { x: number; y: number };
const RAIL_POST_MAX_IN = 72;
const ALU_SECTIONS_IN = [54, 66, 78, 90]; // 4'6", 5'6", 6'6", 7'6"
const MAX_RISER_IN = 7.5;
export const TREAD_RUN_IN = 10.5;

export type StairPlan = {
  side: Exclude<StairSide, "none">;
  a: Pt; // opening start on deck edge
  b: Pt; // opening end on deck edge
  out: Pt; // outward unit vector
  widthIn: number;
  risers: number;
  riserIn: number;
  treads: number;
  runIn: number;
  stringers: number;
  rail: { lines: [Pt, Pt][]; posts: Pt[] } | null; // stair handrails (plan view)
};

function stairLayout(input: DeckInput): StairPlan | null {
  const { stairSide: side, widthIn: W, depthIn: D, heightIn, stairPos, boardType } = input;
  if (side === "none") return null;
  const risers = Math.ceil(heightIn / MAX_RISER_IN);
  if (risers < 2) return null;
  const alongX = side === "front" || side === "back";
  const L = alongX ? W : D;
  const sw = Math.min(input.stairWidth, L);
  const off = stairPos === "start" ? 0 : stairPos === "center" ? (L - sw) / 2 : L - sw;
  const edge = { front: D, back: 0, left: 0, right: W }[side];
  const a = alongX ? { x: off, y: edge } : { x: edge, y: off };
  const b = alongX ? { x: off + sw, y: edge } : { x: edge, y: off + sw };
  const out = { front: { x: 0, y: 1 }, back: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[side];
  const treads = risers - 1;
  const stringers = Math.floor(sw / (boardType === "composite" ? 12 : 16)) + 1;
  return { side, a, b, out, widthIn: sw, risers, riserIn: heightIn / risers, treads, runIn: treads * TREAD_RUN_IN, stringers, rail: null };
}

// Railing on exposed sides: left, front, right (+ back when freestanding), with a gap at the stair opening.
function railLayout(W: number, D: number, attached: boolean, maxBayIn: number, stairs: StairPlan | null) {
  const sides: [string, Pt, Pt][] = [
    ["left", { x: 0, y: 0 }, { x: 0, y: D }],
    ["front", { x: 0, y: D }, { x: W, y: D }],
    ["right", { x: W, y: D }, { x: W, y: 0 }],
    ...(attached ? [] : ([["back", { x: W, y: 0 }, { x: 0, y: 0 }]] as [string, Pt, Pt][])),
  ];
  const runs: { a: Pt; b: Pt; len: number; bays: number }[] = [];
  const posts = new Map<string, Pt>();
  for (const [name, p0, p1] of sides) {
    const L = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const dir = { x: (p1.x - p0.x) / L, y: (p1.y - p0.y) / L };
    let ranges: [number, number][] = [[0, L]];
    if (stairs?.side === name) {
      const ts = [stairs.a, stairs.b].map((p) => Math.hypot(p.x - p0.x, p.y - p0.y)).sort((m, n) => m - n);
      ranges = ([[0, ts[0]], [ts[1], L]] as [number, number][]).filter(([s, e]) => e - s > 1);
    }
    for (const [s, e] of ranges) {
      const a = { x: p0.x + dir.x * s, y: p0.y + dir.y * s };
      const b = { x: p0.x + dir.x * e, y: p0.y + dir.y * e };
      const len = e - s;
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

export type JoistSize = "2x8" | "2x10" | "2x12";
export const BOARD_FACE_IN = 5.5; // 5/4x6 wood and standard composite boards
const BOARD_LENGTH_FT = 16;

export type MaterialItem = { key: string; name: string; spec: string; qty: number; unit: string };
export type MaterialGroup = { title: string; items: MaterialItem[] };

export type DeckPlan = {
  input: DeckInput;
  joistSize: string;
  beamSize: string;
  postSize: string;
  jointLines: number; // joist positions across width (inches from left)
  joistXs: number[];
  beamYs: number[]; // beam centerlines from house side (inches)
  postXs: number[];
  joistSpanIn: number;
  boardRows: number;
  composite: CompositeLayout | null;
  rail: { runs: { a: Pt; b: Pt }[]; posts: Pt[] } | null;
  stairs: StairPlan | null;
  areaSqFt: number;
  groups: MaterialGroup[];
  warnings: string[];
};

export type CompositeLayout = {
  frameW: number; // picture-frame board face width
  backFrame: boolean; // frame along house side (freestanding only)
  fieldTop: number;
  fieldBottom: number;
  segments: { x0: number; x1: number }[]; // grooved field segments between frame/breakers
  breakerXs: number[]; // breaker board left edges
  rows: number;
};

const COMPOSITE_LENGTHS = [12, 16, 20];
const SQUARE_EDGE_LENGTHS = [16, 20];
const COMPOSITE_MAX_IN = 240;
const compositeLen = (ft: number) => COMPOSITE_LENGTHS.find((l) => l >= ft) ?? 20;
const squareEdgeLen = (ft: number) => SQUARE_EDGE_LENGTHS.find((l) => l >= ft) ?? 20;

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

function compositeLayout(W: number, D: number, attached: boolean): CompositeLayout {
  const frameW = BOARD_FACE_IN;
  const fieldTop = attached ? 0 : frameW + GAP;
  const fieldBottom = D - frameW - GAP;
  const fieldLen = W - 2 * (frameW + GAP);
  const segCount = Math.max(1, Math.ceil(fieldLen / COMPOSITE_MAX_IN));
  const breakerTotal = (segCount - 1) * (frameW + 2 * GAP);
  const segLen = (fieldLen - breakerTotal) / segCount;
  const segments: CompositeLayout["segments"] = [];
  const breakerXs: number[] = [];
  let x = frameW + GAP;
  for (let i = 0; i < segCount; i++) {
    segments.push({ x0: x, x1: x + segLen });
    x += segLen;
    if (i < segCount - 1) {
      breakerXs.push(x + GAP);
      x += frameW + 2 * GAP;
    }
  }
  const rows = Math.ceil((fieldBottom - fieldTop) / (frameW + GAP));
  return { frameW, backFrame: !attached, fieldTop, fieldBottom, segments, breakerXs, rows };
}

const GAP = 0.125;
const LUMBER = [8, 10, 12, 14, 16, 20];
const MAX_POST_SPACING_IN = 96;
const STOCK_RIM_FT = 16;

// Max joist spans in feet by spacing (approx. southern pine #2, 40psf live load).
const JOIST_SPANS: Record<number, [string, number][]> = {
  12: [["2x6", 10], ["2x8", 13], ["2x10", 16], ["2x12", 18]],
  16: [["2x6", 9], ["2x8", 12], ["2x10", 14], ["2x12", 16]],
  24: [["2x6", 7], ["2x8", 10], ["2x10", 12], ["2x12", 14]],
};

const lumberLen = (ft: number) => LUMBER.find((l) => l >= ft) ?? Math.ceil(ft / 2) * 2;

export function ftIn(inches: number) {
  const total = Math.round(inches);
  const f = Math.floor(total / 12);
  const i = total % 12;
  return i === 0 ? `${f}'` : `${f}' ${i}"`;
}

export function calculateDeck(input: DeckInput): DeckPlan {
  const { widthIn, depthIn, heightIn, joistSpacing, joistSize, boardType, attached } = input;
  const boardWidth = BOARD_FACE_IN;
  const boardLength = BOARD_LENGTH_FT;
  const warnings: string[] = [];
  const maxSpanIn = JOIST_SPANS[joistSpacing].find(([size]) => size === joistSize)![1] * 12;

  // Beam rows: attached decks bear on the ledger at y=0; freestanding need a beam there too.
  const spanCount = Math.max(1, Math.ceil(depthIn / maxSpanIn));
  const joistSpanIn = depthIn / spanCount;
  const beamYs: number[] = [];
  for (let s = attached ? 1 : 0; s <= spanCount; s++) beamYs.push(s * joistSpanIn);

  // Joist positions across the width.
  const joistXs: number[] = [];
  for (let x = 0; x < widthIn; x += joistSpacing) joistXs.push(x);
  if (widthIn - joistXs[joistXs.length - 1] > 0.5) joistXs.push(widthIn);
  const jointLines = joistXs.length;

  // Posts along each beam.
  const postBays = Math.max(1, Math.ceil(widthIn / MAX_POST_SPACING_IN));
  const postXs = Array.from({ length: postBays + 1 }, (_, i) => (i * widthIn) / postBays);
  const postBaySpanFt = widthIn / postBays / 12;
  const beamSize = postBaySpanFt > 6 ? "(2) 2x10" : "(2) 2x8";
  const postSize = heightIn > 72 ? "6x6" : "4x4";
  const postCount = postXs.length * beamYs.length;
  const postStockFt = lumberLen(Math.max(heightIn / 12 + 1, 8));

  // Framing quantities
  const joistPieceFt = lumberLen(joistSpanIn / 12);
  const joistPieces = jointLines * spanCount;
  const rimPiecesPerRun = Math.ceil(widthIn / 12 / STOCK_RIM_FT);
  const beamPiecesPerPly = rimPiecesPerRun;
  const beamPieces = beamPiecesPerPly * 2 * beamYs.length;
  const needsBlocking = joistSpanIn > 96;
  const blocking = needsBlocking ? (jointLines - 1) * spanCount : 0;

  // Decking
  const comp = boardType === "composite" ? compositeLayout(widthIn, depthIn, attached) : null;
  const boardRows = comp ? comp.rows : Math.ceil(depthIn / (boardWidth + GAP));
  const boardsPerRow = Math.ceil(widthIn / 12 / boardLength);
  const deckBoards = Math.ceil(boardRows * boardsPerRow * 1.1);
  const fasciaPieces = rimPiecesPerRun + 2 * Math.ceil(depthIn / 12 / STOCK_RIM_FT) + (attached ? 0 : rimPiecesPerRun);

  let deckingItems: MaterialItem[];
  let fastenerItems: MaterialItem[];
  let breakerJoists = 0;
  if (comp) {
    const segLenFt = (comp.segments[0].x1 - comp.segments[0].x0) / 12;
    const grooved = Math.ceil(comp.rows * comp.segments.length * 1.1);
    const groovedFt = compositeLen(segLenFt);
    const breakerLen = comp.fieldBottom - comp.fieldTop;
    const frameRuns = [widthIn, depthIn, depthIn, ...(comp.backFrame ? [widthIn] : [])];
    const breakerRuns = comp.breakerXs.map(() => breakerLen);
    breakerJoists = comp.breakerXs.length * 2 * spanCount;
    const clips = Math.ceil(comp.rows * jointLines * 1.05);
    const squareInches = frameRuns.reduce((a, b) => a + b, 0) + breakerRuns.reduce((a, b) => a + b, 0);
    const squareScrews = Math.ceil((squareInches / 16) * 2 * 1.05);
    deckingItems = [
      { key: "grooved", name: "Grooved-edge boards", spec: `Composite field x ${groovedFt}' (+10%)`, qty: grooved, unit: "pcs" },
      ...squareEdgePieces(frameRuns).map((p) => ({ key: `frame-${p.ft}`, name: "Square-edge frame", spec: `Picture frame x ${p.ft}' (+10%)`, qty: p.qty, unit: "pcs" })),
      ...squareEdgePieces(breakerRuns).map((p) => ({ key: `breaker-${p.ft}`, name: "Square-edge breaker", spec: `Breaker board x ${p.ft}' (+10%)`, qty: p.qty, unit: "pcs" })),
      { key: "fascia", name: "Fascia boards", spec: `Composite fascia x 12'`, qty: Math.ceil((frameRuns.reduce((a, b) => a + b, 0) / 144) * 1.1), unit: "pcs" },
    ];
    fastenerItems = [
      { key: "clips", name: "Hidden fasteners", spec: `Grooved-edge clips (${clips} ct)`, qty: Math.ceil(clips / 90), unit: "box" },
      { key: "screws", name: "Composite screws", spec: `Square-edge face screws (${squareScrews} ct)`, qty: Math.ceil(squareScrews / 350), unit: "box" },
    ];
    if (comp.breakerXs.length) warnings.push(`Field over 20': ${comp.breakerXs.length} breaker board(s) added with doubled joists below.`);
  } else {
    const screws = Math.ceil(boardRows * jointLines * 2 * 1.05);
    deckingItems = [
      { key: "boards", name: "Deck boards", spec: `5/4x6 wood deck board x ${boardLength}' (+10%)`, qty: deckBoards, unit: "pcs" },
      { key: "fascia", name: "Fascia boards", spec: `1x8 x ${STOCK_RIM_FT}'`, qty: fasciaPieces, unit: "pcs" },
    ];
    fastenerItems = [{ key: "screws", name: "Deck screws", spec: `2-1/2" exterior screws (${screws} ct)`, qty: Math.ceil(screws / 350), unit: "box" }];
  }

  // Hardware
  const hangers = attached ? jointLines - 2 : 0;
  const hangerNails = hangers * 10;
  const hurricaneTies = jointLines * beamYs.length;
  const ledgerLags = attached ? Math.ceil(widthIn / 16) * 2 : 0;
  const footingCuFt = Math.PI * 0.5 * 0.5 * 3; // 12" dia x 36" deep
  const concreteBags = Math.ceil((footingCuFt * postCount) / 0.6);
  const boltCount = postCount * 2;

  if (heightIn > 30 && input.railing === "none") warnings.push("Deck over 30\" high: guardrails required. Select a railing option.");

  // Stairs
  const stairs = stairLayout(input);
  if (input.stairSide !== "none" && !stairs) warnings.push("Deck is low enough for a single step: no stair stringers needed.");
  let stairItems: MaterialItem[] = [];
  if (stairs) {
    const { widthIn: sw, treads, risers, runIn, stringers } = stairs;
    const stringerFt = lumberLen(Math.hypot(heightIn, runIn + TREAD_RUN_IN) / 12 + 1);
    const perStock = Math.max(1, Math.floor(192 / sw)); // 16' stock
    const treadBoards = Math.ceil((treads * 2) / perStock);
    const riserBoards = Math.ceil(risers / perStock);
    const treadScrews = treads * 2 * stringers * 2;
    const padBags = Math.ceil((((sw + 12) * 36 * 4) / 1728) / 0.6);
    const composite = boardType === "composite";
    stairItems = [
      { key: "stringers", name: "Stair stringers", spec: `2x12 x ${stringerFt}' (${risers} risers @ ${stairs.riserIn.toFixed(2)}")`, qty: stringers, unit: "pcs" },
      { key: "treads", name: "Tread boards", spec: `${composite ? "Composite square-edge" : "5/4x6 wood"} x 16' (2 per tread, ${treads} treads)`, qty: treadBoards, unit: "pcs" },
      { key: "risers", name: "Riser boards", spec: composite ? "Composite fascia x 16'" : "1x8 x 16'", qty: riserBoards, unit: "pcs" },
      { key: "stringer-hangers", name: "Stringer connectors", spec: "Galv. stair stringer hanger", qty: stringers, unit: "pcs" },
      { key: "tread-screws", name: "Tread screws", spec: `${composite ? "Composite" : "Exterior"} 2-1/2" (${treadScrews} ct)`, qty: Math.ceil(treadScrews / 350), unit: "box" },
      { key: "landing-pad", name: "Landing pad concrete", spec: `${ftIn(sw + 12)} x 3' x 4" pad, 80 lb bag`, qty: padBags, unit: "bag" },
    ];
    if (heightIn > 147) warnings.push("Total rise over 12' 3\": an intermediate stair landing is required.");
    if (risers >= 4 && input.railing === "none") warnings.push("Stairs with 4+ risers require a handrail. Select a railing option.");
    if (risers >= 4 && input.railing !== "none") {
      const slopeIn = Math.hypot(heightIn, runIn);
      const maxBay = input.railing === "aluminum" ? 90 : RAIL_POST_MAX_IN;
      const sideBays = Math.max(1, Math.ceil(slopeIn / maxBay));
      const houseTopPost = attached && (stairs.side === "left" || stairs.side === "right") && Math.min(stairs.a.y, stairs.b.y) < 1 ? 1 : 0;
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
        const bal = 2 * Math.ceil(runIn / 5);
        stairItems.push(
          { key: "stair-rail-posts", name: "Stair rail posts", spec: "4x4 x 8' (PT)", qty: extraPosts, unit: "pcs" },
          { key: "stair-rail-cap", name: "Stair cap rail", spec: "2x6 x 16'", qty: pieces, unit: "pcs" },
          { key: "stair-rail-rails", name: "Stair top & bottom rails", spec: "2x4 x 16'", qty: pieces * 2, unit: "pcs" },
          { key: "stair-balusters", name: "Stair balusters", spec: '2x2 x 42"', qty: bal, unit: "pcs" },
        );
      } else {
        const sec = ALU_SECTIONS_IN.find((s2) => s2 >= slopeIn / sideBays)!;
        stairItems.push(
          { key: "stair-rail-sections", name: "Aluminum stair sections", spec: `36" x ${ftIn(sec)} stair rail`, qty: sideBays * 2, unit: "pcs" },
          { key: "stair-rail-posts", name: "Aluminum stair posts", spec: '2-1/2" x 42" w/ base plate', qty: extraPosts, unit: "pcs" },
        );
      }
    }
  }

  // Railing (36" residential guard, gap at stair opening)
  const rail = input.railing === "none" ? null : railLayout(widthIn, depthIn, attached, input.railing === "aluminum" ? ALU_SECTIONS_IN[ALU_SECTIONS_IN.length - 1] : RAIL_POST_MAX_IN, stairs);
  let railItems: MaterialItem[] = [];
  if (rail) {
    const railPosts = rail.posts.length;
    const railLenIn = rail.runs.reduce((a, r) => a + r.len, 0);
    const blocks = railPosts * 2;
    if (input.railing === "wood") {
      const runPieces = rail.runs.reduce((a, r) => a + Math.ceil(r.len / 192), 0); // 16' stock
      const balusters = rail.runs.reduce((a, r) => a + Math.ceil(r.len / 5), 0); // 1.5" + 3.5" gap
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
      const sections: Record<number, number> = {};
      for (const r of rail.runs) {
        const sec = ALU_SECTIONS_IN.find((s) => s >= r.len / r.bays)!;
        sections[sec] = (sections[sec] ?? 0) + r.bays;
      }
      railItems = [
        ...Object.entries(sections).map(([sec, n]) => ({ key: `rail-sections-${sec}`, name: "Aluminum rail sections", spec: `36" x ${ftIn(Number(sec))} pre-assembled`, qty: n, unit: "pcs" })),
        { key: "rail-posts", name: "Aluminum posts", spec: `2-1/2" x 36" w/ base plate (${ftIn(railLenIn)} run)`, qty: railPosts, unit: "pcs" },
        { key: "rail-lags", name: "Base lag screws", spec: '3/8" x 5" SS', qty: railPosts * 4, unit: "pcs" },
        { key: "rail-blocking", name: "Post blocking", spec: `${joistSize} cut-offs`, qty: blocks, unit: "pcs" },
      ];
    }
  }
  if (heightIn > 144) warnings.push("Very tall deck: consult an engineer for post bracing.");
  if (spanCount > 1) warnings.push(`${joistSize} joists span max ${ftIn(maxSpanIn)} at ${joistSpacing}" OC: ${spanCount - 1} intermediate beam(s) added.`);
  if (boardType === "composite" && joistSpacing > 16) warnings.push("Composite decking typically requires joists at 16\" OC or less.");

  const groups: MaterialGroup[] = [
    {
      title: "FRAMING",
      items: [
        { key: "joists", name: "Joists", spec: `${joistSize} x ${joistPieceFt}'`, qty: joistPieces, unit: "pcs" },
        { key: "rim", name: attached ? "Rim joist" : "Rim joists", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: rimPiecesPerRun * (attached ? 1 : 2), unit: "pcs" },
        ...(attached ? [{ key: "ledger", name: "Ledger board", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: rimPiecesPerRun, unit: "pcs" }] : []),
        { key: "beams", name: "Beam plies", spec: `${beamSize.replace("(2) ", "")} x ${STOCK_RIM_FT}'`, qty: beamPieces, unit: "pcs" },
        { key: "posts", name: "Posts (PT)", spec: `${postSize} x ${postStockFt}'`, qty: postCount, unit: "pcs" },
        ...(breakerJoists ? [{ key: "breaker-joists", name: "Breaker support joists", spec: `${joistSize} x ${joistPieceFt}' (doubled)`, qty: breakerJoists, unit: "pcs" }] : []),
        ...(blocking ? [{ key: "blocking", name: "Mid-span blocking", spec: `${joistSize} cut-offs`, qty: blocking, unit: "pcs" }] : []),
      ],
    },
    {
      title: "DECKING",
      items: deckingItems,
    },
    ...(railItems.length ? [{ title: "RAILING", items: railItems }] : []),
    ...(stairItems.length ? [{ title: "STAIRS", items: stairItems }] : []),
    {
      title: "HARDWARE",
      items: [
        ...fastenerItems,
        ...(attached
          ? [
              { key: "hangers", name: "Joist hangers", spec: `${joistSize} face-mount`, qty: hangers, unit: "pcs" },
              { key: "hanger-nails", name: "Hanger nails", spec: '1-1/2" 10d galv.', qty: hangerNails, unit: "pcs" },
              { key: "ledger-lags", name: "Ledger lags", spec: '1/2" x 4" w/ washers', qty: ledgerLags, unit: "pcs" },
            ]
          : []),
        { key: "ties", name: "Hurricane ties", spec: "Joist-to-beam", qty: hurricaneTies, unit: "pcs" },
        { key: "post-caps", name: "Post caps", spec: `${postSize} to ${beamSize}`, qty: postCount, unit: "pcs" },
        { key: "post-bases", name: "Post bases", spec: input.footing === "diamond" ? `${postSize} Diamond Pier bracket` : `${postSize} adjustable`, qty: postCount, unit: "pcs" },
        { key: "bolts", name: "Carriage bolts", spec: '1/2" x 8" w/ nut', qty: boltCount, unit: "pcs" },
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
    joistSize,
    beamSize,
    postSize,
    jointLines,
    joistXs,
    beamYs,
    postXs,
    joistSpanIn,
    boardRows,
    composite: comp,
    rail: rail ? { runs: rail.runs.map(({ a, b }) => ({ a, b })), posts: rail.posts } : null,
    stairs,
    areaSqFt: (widthIn * depthIn) / 144,
    groups,
    warnings,
  };
}
