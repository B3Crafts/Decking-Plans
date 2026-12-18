// AUTO-COPIED from frontend/src/deck-params.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
import { calculateDeck, DeckInput, encodeLandings, ftIn, parseCorners, parseLandings, SHAPE_LABEL, StairSide, WingPos } from "@/src/deck";
import { customError, encodeCustom, parseCustom } from "@/src/custom-shape";
import { finishFromParams, finishLabel, type Finish } from "@/src/trex";

export type DeckParams = Record<string, string | undefined>;
type Plan = ReturnType<typeof calculateDeck>;

// Composite boards that carry the chosen Trex line; grooved field boards take the board colour, the rest the border colour.
const COMPOSITE_RE = /^(Composite field|Grooved-edge composite|Picture frame|Composite square-edge|Square-edge composite|Breaker board|Composite fascia)/;
const FIELD_RE = /^(Composite field|Grooved-edge composite)/;
function applyFinish(plan: Plan, f: Finish): Plan {
  if (!f.line) return { ...plan, finish: f };
  const groups = plan.groups.map((g) => ({
    ...g,
    items: g.items.map((it) => (COMPOSITE_RE.test(it.spec) ? { ...it, spec: `${f.lineLabel} (${(FIELD_RE.test(it.spec) ? f.field : f.frame).name}) ${it.spec}` } : it)),
  }));
  return { ...plan, groups, finish: f };
}

// Turn the planner's URL-style params into a calculated plan (null when the inputs are invalid).
export function planFromParams(p: DeckParams, guest: boolean): Plan | null {
  const input: DeckInput = {
    widthIn: Number(p.w),
    depthIn: Number(p.d),
    heightIn: Number(p.h),
    joistSpacing: Number(p.sp) as DeckInput["joistSpacing"],
    joistSize: p.js as DeckInput["joistSize"],
    boardType: p.bt === "composite" ? "composite" : "wood",
    railing: p.rl === "wood" || p.rl === "aluminum" ? p.rl : "none",
    footing: p.ft === "diamond" ? "diamond" : "concrete",
    stairSide: (p.ss || "none") as StairSide,
    shape: !guest && (p.sh === "l" || p.sh === "u" || p.sh === "wrap" || p.sh === "corner" || p.sh === "custom") ? p.sh : "rect",
    custom: parseCustom(p.cs),
    wing2WidthIn: Number(p.w2w) || 0,
    wing2DepthIn: Number(p.w2d) || 0,
    wingPos: (["front-left", "front-right", "side-left", "side-right"].includes(p.wp ?? "") ? p.wp : "front-left") as WingPos,
    wingWidthIn: Number(p.ww) || 0,
    wingDepthIn: Number(p.wd) || 0,
    stairPos: p.spos === "start" || p.spos === "end" ? p.spos : "center",
    stairWidth: ([36, 48, 60].includes(Number(p.sw)) ? Number(p.sw) : 48) as DeckInput["stairWidth"],
    stairFrame: p.stf === "1",
    rainEscape: p.rx === "1",
    attached: p.at === "1",
    landings: parseLandings(p.lt, p.lm, p.lb),
    corners: guest ? {} : parseCorners(p.ch),
    pattern: p.pat === "diagonal" || p.pat === "herringbone" ? p.pat : "straight",
  };
  const front = input.wingPos.startsWith("front");
  const wingOk = input.shape === "rect" || input.shape === "custom" || (input.wingWidthIn > 0 && input.wingDepthIn > 0 && (input.shape === "corner" || (front ? input.wingWidthIn < input.widthIn : input.wingDepthIn < input.depthIn)));
  if (input.shape === "custom" && customError(input.custom ?? [], input.attached)) return null;
  const sized = input.shape === "custom" || (input.widthIn > 0 && input.depthIn > 0);
  const valid =
    sized && input.heightIn > 0 && wingOk && [12, 16, 24].includes(input.joistSpacing) && ["2x8", "2x10", "2x12"].includes(input.joistSize);
  if (!valid) return null;
  const plan = calculateDeck(input);
  const finish = finishFromParams(p);
  return finish ? applyFinish(plan, finish) : plan;
}

// One-line description stored with a saved build.
export function buildSummary(plan: Plan): string {
  const i = plan.input;
  return [
    `${i.shape !== "rect" ? `${SHAPE_LABEL[i.shape]} ` : ""}${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)} @ ${ftIn(i.heightIn)} high`,
    `${i.boardType === "composite" ? "composite" : "5/4 wood"}${i.pattern && i.pattern !== "straight" ? ` ${i.pattern}` : ""}${plan.finish ? ` (${finishLabel(plan.finish)})` : ""}`,
    i.railing === "none" ? "no railing" : `${i.railing} railing`,
    plan.stairs ? `${plan.stairs.label.toLowerCase()} stairs${plan.stairs.landings.length ? ` + ${plan.stairs.landings.length} landing${plan.stairs.landings.length > 1 ? "s" : ""}` : ""}` : "no stairs",
  ].join(" · ");
}

// The params stored with a saved build (what EDIT later uses to refill the planner).
export function saveParams(p: DeckParams, plan: Plan): Record<string, string> {
  const i = plan.input;
  return {
    w: p.w ?? "", d: p.d ?? "", h: p.h ?? "", sp: p.sp ?? "", js: p.js ?? "", bt: p.bt ?? "", rl: p.rl ?? "", ft: p.ft ?? "", ss: p.ss ?? "", spos: p.spos ?? "", sw: p.sw ?? "", stf: p.stf ?? "", rx: p.rx ?? "", at: p.at ?? "",
    pat: i.pattern ?? "straight", ch: p.ch ?? "", w2w: p.w2w ?? "", w2d: p.w2d ?? "", sh: p.sh ?? "rect", wp: p.wp ?? "front-left", ww: p.ww ?? "0", wd: p.wd ?? "0", cs: i.shape === "custom" ? encodeCustom(i.custom ?? []) : "", ...encodeLandings(i.landings),
    dl: p.dl ?? "", dc: p.dc ?? "", fc: p.fc ?? "",
  };
}
