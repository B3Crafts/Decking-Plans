// Deck framing + material calculator (imperial, rectangular decks).
// Simplified prescriptive rules; always verify with local building codes.

export type DeckInput = {
  widthIn: number; // along the house / ledger (inches)
  depthIn: number; // projection away from house (inches)
  heightIn: number; // deck surface height above grade (inches)
  joistSpacing: 12 | 16 | 24; // inches on-center
  joistSize: JoistSize; // framing lumber chosen by user
  boardType: "composite" | "wood";
  attached: boolean; // ledger-attached to house vs freestanding
};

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
  areaSqFt: number;
  groups: MaterialGroup[];
  warnings: string[];
};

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
  const boardRows = Math.ceil(depthIn / (boardWidth + GAP));
  const boardsPerRow = Math.ceil(widthIn / 12 / boardLength);
  const deckBoards = Math.ceil(boardRows * boardsPerRow * 1.1);
  const fasciaPieces = rimPiecesPerRun + 2 * Math.ceil(depthIn / 12 / STOCK_RIM_FT) + (attached ? 0 : rimPiecesPerRun);

  // Hardware
  const screws = Math.ceil(boardRows * jointLines * 2 * 1.05);
  const screwBoxes = Math.ceil(screws / 350);
  const hangers = attached ? jointLines - 2 : 0;
  const hangerNails = hangers * 10;
  const hurricaneTies = jointLines * beamYs.length;
  const ledgerLags = attached ? Math.ceil(widthIn / 16) * 2 : 0;
  const footingCuFt = Math.PI * 0.5 * 0.5 * 3; // 12" dia x 36" deep
  const concreteBags = Math.ceil((footingCuFt * postCount) / 0.6);
  const boltCount = postCount * 2;

  if (heightIn > 30) warnings.push("Deck over 30\" high: guardrails required (not included).");
  if (heightIn > 144) warnings.push("Very tall deck: consult an engineer for post bracing.");
  if (spanCount > 1) warnings.push(`${joistSize} joists span max ${ftIn(maxSpanIn)} at ${joistSpacing}" OC: ${spanCount - 1} intermediate beam(s) added.`);
  if (boardType === "composite" && joistSpacing > 16) warnings.push("Composite decking typically requires joists at 16\" OC or less.");

  const deckSpec = boardType === "composite" ? "Composite deck board" : "5/4x6 wood deck board";
  const screwSpec = boardType === "composite" ? '2-1/2" composite screws' : '2-1/2" exterior screws';
  const groups: MaterialGroup[] = [
    {
      title: "FRAMING",
      items: [
        { key: "joists", name: "Joists", spec: `${joistSize} x ${joistPieceFt}'`, qty: joistPieces, unit: "pcs" },
        { key: "rim", name: attached ? "Rim joist" : "Rim joists", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: rimPiecesPerRun * (attached ? 1 : 2), unit: "pcs" },
        ...(attached ? [{ key: "ledger", name: "Ledger board", spec: `${joistSize} x ${STOCK_RIM_FT}'`, qty: rimPiecesPerRun, unit: "pcs" }] : []),
        { key: "beams", name: "Beam plies", spec: `${beamSize.replace("(2) ", "")} x ${STOCK_RIM_FT}'`, qty: beamPieces, unit: "pcs" },
        { key: "posts", name: "Posts (PT)", spec: `${postSize} x ${postStockFt}'`, qty: postCount, unit: "pcs" },
        ...(blocking ? [{ key: "blocking", name: "Mid-span blocking", spec: `${joistSize} cut-offs`, qty: blocking, unit: "pcs" }] : []),
      ],
    },
    {
      title: "DECKING",
      items: [
        { key: "boards", name: "Deck boards", spec: `${deckSpec} x ${boardLength}' (+10%)`, qty: deckBoards, unit: "pcs" },
        { key: "fascia", name: "Fascia boards", spec: `1x8 x ${STOCK_RIM_FT}'`, qty: fasciaPieces, unit: "pcs" },
      ],
    },
    {
      title: "HARDWARE",
      items: [
        { key: "screws", name: "Deck screws", spec: `${screwSpec} (${screws} ct)`, qty: screwBoxes, unit: "box" },
        ...(attached
          ? [
              { key: "hangers", name: "Joist hangers", spec: `${joistSize} face-mount`, qty: hangers, unit: "pcs" },
              { key: "hanger-nails", name: "Hanger nails", spec: '1-1/2" 10d galv.', qty: hangerNails, unit: "pcs" },
              { key: "ledger-lags", name: "Ledger lags", spec: '1/2" x 4" w/ washers', qty: ledgerLags, unit: "pcs" },
            ]
          : []),
        { key: "ties", name: "Hurricane ties", spec: "Joist-to-beam", qty: hurricaneTies, unit: "pcs" },
        { key: "post-caps", name: "Post caps", spec: `${postSize} to ${beamSize}`, qty: postCount, unit: "pcs" },
        { key: "post-bases", name: "Post bases", spec: `${postSize} adjustable`, qty: postCount, unit: "pcs" },
        { key: "bolts", name: "Carriage bolts", spec: '1/2" x 8" w/ nut', qty: boltCount, unit: "pcs" },
      ],
    },
    {
      title: "FOOTINGS",
      items: [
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
    areaSqFt: (widthIn * depthIn) / 144,
    groups,
    warnings,
  };
}
