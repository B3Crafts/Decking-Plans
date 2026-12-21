import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { customError, DEFAULT_CUSTOM, encodeCustom, parseCustom, sideHeadings, tracePoints, TURNS, type CustomSide, type Turn as CTurn } from "@/src/custom-shape";
import { deckShape, encodeCorners, encodeLandings, ftIn, NO_LANDINGS, parseCorners, parseLandings } from "@/src/deck";
import type { JoistSize, LandingIn, Pattern, Railing, Shape, StairLandings, StairSide, Turn, WingPos } from "@/src/deck";
import { buildSummary, planFromParams, saveParams } from "@/src/deck-params";
import { DeckDiagram } from "../components/DeckDiagram";
import { Banner, Button, Card, DimInput, PageHeader, Segmented, splitIn, toIn, Toast, type Dim } from "../components/ui";
import { api } from "../lib/api";
import { saveBuild } from "../lib/data";
import { useSession } from "../lib/session";

const D = (ft: string, inch = "0"): Dim => ({ ft, in: inch });
type LandingForm = { on: boolean; len: Dim; depth: Dim; turn: Turn };
type LandingsForm = { top: LandingForm; mid: LandingForm; bottom: LandingForm };
const blankL = (): LandingForm => ({ on: false, len: D("4"), depth: D("4"), turn: "straight" });
const defaultLandings = (): LandingsForm => ({ top: blankL(), mid: blankL(), bottom: blankL() });
const KINDS = [{ key: "top", label: "Top" }, { key: "mid", label: "Middle" }, { key: "bottom", label: "Bottom" }] as const;
const toLandings = (f: LandingsForm): StairLandings => {
  const one = (l: LandingForm): LandingIn | null => (l.on ? { lenIn: toIn(l.len), depthIn: toIn(l.depth) } : null);
  const top = one(f.top), mid = one(f.mid);
  return { top: top ? { ...top, turn: f.top.turn } : null, mid: mid ? { ...mid, turn: f.mid.turn } : null, bottom: one(f.bottom) };
};
const fromLandings = (l: StairLandings): LandingsForm => {
  const one = (x: LandingIn | null, turn?: Turn): LandingForm => (x ? { on: true, len: splitIn(x.lenIn), depth: splitIn(x.depthIn), turn: turn ?? "straight" } : blankL());
  return { top: one(l.top, l.top?.turn), mid: one(l.mid, l.mid?.turn), bottom: one(l.bottom) };
};
function landingError(f: LandingsForm, stairWidth: number): string | null {
  for (const { key, label } of KINDS) {
    const l = f[key];
    if (!l.on) continue;
    if (toIn(l.len) < stairWidth) return `${label} landing must be at least as wide as the stairs (${stairWidth / 12}').`;
    const turned = (key === "mid" || key === "top") && l.turn !== "straight";
    const minDepth = turned ? stairWidth : 36;
    if (toIn(l.depth) < minDepth) return `${label} landing must be at least ${minDepth / 12}' deep${minDepth > 36 ? " to turn" : ""}.`;
    if (toIn(l.len) > 480 || toIn(l.depth) > 480) return "Landings can be at most 40' per side.";
  }
  return null;
}
type EditSide = { len: Dim; turn: CTurn; house: boolean };
const toCustom = (s: EditSide[]): CustomSide[] => s.map((x) => ({ len: toIn(x.len), turn: x.turn, house: x.house }));
const fromCustom = (s: CustomSide[]): EditSide[] => s.map((x) => ({ len: splitIn(x.len), turn: x.turn, house: x.house }));
const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();

const DEF = {
  width: D("16"), depth: D("12"), height: D("3"), spacing: 16 as 12 | 16 | 24, boardType: "wood" as "wood" | "composite", pattern: "straight" as Pattern,
  joistSize: "2x10" as JoistSize, railing: "none" as Railing, footing: "concrete" as "concrete" | "diamond", stairSide: "none" as StairSide,
  stairPos: "center" as "start" | "center" | "end", stairWidth: 48 as 36 | 48 | 60, attached: true, shape: "rect" as Shape, wingPos: "front-left" as WingPos,
  wingW: D("6"), wingD: D("8"), wing2W: D("6"), wing2D: D("8"),
};

export default function Planner() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { guest, needsPayment, user, refresh } = useSession();
  const [width, setWidth] = useState(DEF.width);
  const [depth, setDepth] = useState(DEF.depth);
  const [height, setHeight] = useState(DEF.height);
  const [spacing, setSpacing] = useState(DEF.spacing);
  const [boardType, setBoardType] = useState(DEF.boardType);
  const [pattern, setPattern] = useState(DEF.pattern);
  const [joistSize, setJoistSize] = useState(DEF.joistSize);
  const [railing, setRailing] = useState(DEF.railing);
  const [footing, setFooting] = useState(DEF.footing);
  const [stairSide, setStairSide] = useState(DEF.stairSide);
  const [stairPos, setStairPos] = useState(DEF.stairPos);
  const [stairWidth, setStairWidth] = useState(DEF.stairWidth);
  const [stairFrame, setStairFrame] = useState(false);
  const [rainEscape, setRainEscape] = useState(false);
  const [landings, setLandings] = useState<LandingsForm>(defaultLandings);
  const [attached, setAttached] = useState(DEF.attached);
  const [shape, setShape] = useState(DEF.shape);
  const [corners, setCorners] = useState<Record<number, Dim>>({});
  const [sides, setSides] = useState<EditSide[]>(() => fromCustom(DEFAULT_CUSTOM));
  const [wingPos, setWingPos] = useState(DEF.wingPos);
  const [wingW, setWingW] = useState(DEF.wingW);
  const [wingD, setWingD] = useState(DEF.wingD);
  const [wing2W, setWing2W] = useState(DEF.wing2W);
  const [wing2D, setWing2D] = useState(DEF.wing2D);
  const [finish, setFinish] = useState({ dl: "", dc: "", fc: "" });
  const [editing, setEditing] = useState<{ id: string; customer: string } | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [baseline, setBaseline] = useState<string | null>(null);
  const sideRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [activeSide, setActiveSide] = useState<number | null>(null);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2600);
  };

  // Opening a saved build (or coming back from the blueprint) fills every field from the URL.
  const loadedKey = useRef<string>("");
  useEffect(() => {
    const ep = Object.fromEntries(sp.entries());
    const key = sp.toString();
    if (!ep.w && !ep.cs) return;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    setWidth(splitIn(ep.w)); setDepth(splitIn(ep.d)); setHeight(splitIn(ep.h));
    if (["12", "16", "24"].includes(ep.sp)) setSpacing(Number(ep.sp) as 12 | 16 | 24);
    if (["2x8", "2x10", "2x12"].includes(ep.js)) setJoistSize(ep.js as JoistSize);
    setBoardType(ep.bt === "composite" ? "composite" : "wood");
    setPattern(ep.pat === "diagonal" || ep.pat === "herringbone" ? ep.pat : "straight");
    setRailing(ep.rl === "wood" || ep.rl === "aluminum" ? ep.rl : "none");
    setFooting(ep.ft === "diamond" ? "diamond" : "concrete");
    setStairSide((ep.ss || "none") as StairSide);
    setStairPos(ep.spos === "start" || ep.spos === "end" ? ep.spos : "center");
    if (["36", "48", "60"].includes(ep.sw)) setStairWidth(Number(ep.sw) as 36 | 48 | 60);
    setStairFrame(ep.stf === "1"); setRainEscape(ep.rx === "1");
    setLandings(fromLandings(parseLandings(ep.lt, ep.lm, ep.lb)));
    setAttached(ep.at !== "0");
    const sh = ["l", "u", "wrap", "corner", "custom"].includes(ep.sh) ? (ep.sh as Shape) : "rect";
    setShape(sh);
    setSides(fromCustom(sh === "custom" && parseCustom(ep.cs).length ? parseCustom(ep.cs) : DEFAULT_CUSTOM));
    if (["front-left", "front-right", "side-left", "side-right"].includes(ep.wp)) setWingPos(ep.wp as WingPos);
    if (sh !== "rect" && sh !== "custom") { setWingW(splitIn(ep.ww)); setWingD(splitIn(ep.wd)); }
    if ((sh === "u" || sh === "wrap") && ep.w2w) { setWing2W(splitIn(ep.w2w)); setWing2D(splitIn(ep.w2d)); }
    setCorners(Object.fromEntries(Object.entries(parseCorners(ep.ch)).map(([k, v]) => [k, splitIn(v)])));
    setFinish({ dl: ep.dl ?? "", dc: ep.dc ?? "", fc: ep.fc ?? "" });
    setEditing(ep.bid ? { id: ep.bid, customer: ep.cn ?? "" } : null);
    setBaseline(null);
  }, [sp]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const w = toIn(width), d = toIn(depth), h = toIn(height), ww = toIn(wingW), wd = toIn(wingD), w2w = toIn(wing2W), w2d = toIn(wing2D);
  const isL = shape === "l" && !guest;
  const twoWings = (shape === "u" || shape === "wrap") && !guest;
  const isCorner = shape === "corner" && !guest;
  const isCustom = shape === "custom" && !guest;
  const custom = toCustom(sides);
  const customErr = isCustom ? customError(custom, attached) : null;
  const hasWing = isL || twoWings || isCorner || isCustom;
  const frontWing = shape === "u" || wingPos.startsWith("front");
  const wing2 = { wing2WidthIn: Math.max(w2w, 1), wing2DepthIn: Math.max(w2d, 1) };
  const liveKind = guest || customErr ? "rect" : shape;
  const cornerIn: Record<number, number> = Object.fromEntries(Object.entries(corners).map(([k, v]) => [k, toIn(v)]));
  const base = { custom, shape: liveKind, wingPos, widthIn: Math.max(w, 1), depthIn: Math.max(d, 1), wingWidthIn: Math.max(ww, 1), wingDepthIn: Math.max(wd, 1), ...wing2, attached };
  const stairEdges = deckShape(base).edges.filter((e) => !e.house && !e.key.startsWith("angle"));
  const liveShape = deckShape({ ...base, corners: guest ? {} : cornerIn });
  const cornerOpts = liveShape.cornerOptions;
  const outlineArea = Math.abs(liveShape.outline.reduce((a, p, k) => { const q = liveShape.outline[(k + 1) % liveShape.outline.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2 / 144;
  const activeStair = stairEdges.find((e) => e.key === stairSide);
  const stairValue = activeStair ? stairSide : "none";
  const stairEdgeLen = liveShape.edges.find((e) => e.key === stairValue)?.len ?? Infinity;
  const resetCorners = <T,>(set: (v: T) => void) => (v: T) => { set(v); setCorners({}); };

  const wingError = (): string | null => {
    if (twoWings) {
      if (ww < 48 || wd < 48 || w2w < 48 || w2d < 48) return "Each wing must be at least 4 ft wide and deep.";
      if (shape === "u" && ww + w2w > w - 24) return "The two front wings must leave at least 2 ft open between them.";
      if (shape === "wrap" && (wd >= d || w2d >= d)) return "Side wings must be shallower than the main depth.";
      if (ww > 1200 || wd > 1200 || w2w > 1200 || w2d > 1200) return "Max size is 100 ft per side.";
      return null;
    }
    if (isCorner) {
      if (ww < 48 || wd < 48) return "Side width and length along the house must be at least 4 ft.";
      return ww > 1200 || wd > 1200 ? "Max size is 100 ft per side." : null;
    }
    if (!isL) return null;
    if (ww < 48 || wd < 48) return "Wing width and depth must be at least 4 ft.";
    if (frontWing && ww >= w) return "Front wing must be narrower than the main width.";
    if (!frontWing && wd >= d) return "Side wing must be shallower than the main depth.";
    return ww > 1200 || wd > 1200 ? "Max size is 100 ft per side." : null;
  };
  const validate = (): string | null => {
    if (customErr) return customErr;
    if (!isCustom && (w < 48 || d < 48)) return "Width and depth must be at least 4 ft.";
    if (!isCustom && (w > 1200 || d > 1200)) return "Max size is 100 ft per side.";
    if (h < 6) return "Height must be at least 6 in.";
    if (activeStair) {
      const le = landingError(landings, stairWidth);
      if (le) return le;
    }
    return wingError();
  };
  const currentError = validate();
  const error = showErrors ? currentError : null;

  const params = (): Record<string, string> => ({
    w: String(w), d: String(d), h: String(h), sp: String(spacing), js: joistSize, bt: boardType, pat: pattern, rl: railing, ft: footing,
    ss: stairValue, spos: stairPos, sw: String(stairWidth), stf: activeStair && stairFrame ? "1" : "0", rx: rainEscape ? "1" : "0", at: attached ? "1" : "0",
    sh: hasWing ? shape : "rect", wp: isCorner ? (wingPos === "side-left" ? "side-left" : "side-right") : wingPos, ww: String(ww), wd: String(wd),
    w2w: twoWings ? String(w2w) : "", w2d: twoWings ? String(w2d) : "", ch: guest || isCustom ? "" : encodeCorners(cornerIn),
    cs: isCustom ? encodeCustom(custom) : "", ...encodeLandings(activeStair ? toLandings(landings) : NO_LANDINGS),
    ...(finish.dl || finish.dc ? finish : {}),
  });
  const cur = params();
  const curKey = JSON.stringify(cur);
  const plan = useMemo(() => (currentError ? null : planFromParams(cur, guest)), // eslint-disable-line react-hooks/exhaustive-deps
    [curKey, guest, currentError]);
  const snapshot = editing ? JSON.stringify({ p: cur, n: editing.customer.trim() }) : null;
  useEffect(() => {
    if (snapshot && baseline === null) setBaseline(snapshot);
  }, [snapshot, baseline]);
  const dirty = !!snapshot && baseline !== null && snapshot !== baseline;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const toQuery = (extra: Record<string, string> = {}) => new URLSearchParams({ ...cur, ...(editing ? { bid: editing.id, cn: editing.customer } : {}), ...extra }).toString();
  const next = () => {
    if (currentError) return setShowErrors(true);
    setSp(toQuery(), { replace: true }); // Back from colors returns to these values
    nav(`/colors?${toQuery()}`);
  };
  const newBuild = () => {
    if (dirty && !window.confirm("Discard unsaved changes to this build?")) return;
    loadedKey.current = "";
    setSp({}, { replace: true });
    setWidth(DEF.width); setDepth(DEF.depth); setHeight(DEF.height); setSpacing(DEF.spacing); setBoardType(DEF.boardType); setPattern(DEF.pattern);
    setJoistSize(DEF.joistSize); setRailing(DEF.railing); setFooting(DEF.footing); setStairSide(DEF.stairSide); setStairPos(DEF.stairPos);
    setStairWidth(DEF.stairWidth); setStairFrame(false); setRainEscape(false); setLandings(defaultLandings()); setAttached(true); setShape("rect");
    setCorners({}); setSides(fromCustom(DEFAULT_CUSTOM)); setWingPos(DEF.wingPos); setWingW(DEF.wingW); setWingD(DEF.wingD); setWing2W(DEF.wing2W); setWing2D(DEF.wing2D);
    setFinish({ dl: "", dc: "", fc: "" }); setEditing(null); setShowErrors(false); setBaseline(null);
  };
  const saveEdit = async () => {
    if (!editing || saving) return;
    if (currentError || !plan) return setShowErrors(true);
    const name = editing.customer.trim();
    if (!name) return flash("Enter a name for this build.");
    setSaving(true);
    try {
      const saved = await saveBuild({ customer: name, summary: buildSummary(plan), params: saveParams(cur, plan) }, editing.id);
      setEditing({ id: saved.id, customer: saved.customer });
      setBaseline(JSON.stringify({ p: cur, n: saved.customer.trim() }));
      flash(`Saved · ${saved.customer}`);
    } catch {
      flash("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const ackNotice = () => api("/api/auth/notice/ack", { method: "POST" }).then(refresh).catch(() => {});

  const setL = (k: keyof LandingsForm, patch: Partial<LandingForm>) => setLandings({ ...landings, [k]: { ...landings[k], ...patch } });

  return (
    <div className="split">
      <div className="split-form">
        <PageHeader title="Deck planner" kicker={guest ? (needsPayment ? "Subscription needed for full features" : "Guest mode · rectangle decks") : `@${user?.username}`} actions={editing ? <Button variant="secondary" small onClick={newBuild} testId="new-build-button">New build</Button> : undefined} />
        {user?.notice === "granted" && !guest && <Banner testId="access-granted-banner" title="You now have full access" text="L-shaped decks, material lists, saving builds and PDF export are unlocked." action="Got it" onAction={ackNotice} />}
        {!guest && !!user?.invite && <Banner testId="team-invite-banner" title={`@${user.invite} invited you to their team`} text="Join to see, edit and export your team's builds." action="View" onAction={() => nav("/team")} />}
        {editing && !guest && (
          <div className="edit-card" data-testid="editing-banner">
            <div className="field-label">EDITING SAVED BUILD {dirty && <em className="dirty">· unsaved changes</em>}</div>
            <input className="input-lg" value={editing.customer} maxLength={60} placeholder="Customer or job name" onChange={(e) => setEditing({ ...editing, customer: e.target.value })} data-testid="edit-build-name-input" />
          </div>
        )}
        {guest && (
          <Banner tone="warn" testId="guest-restrictions-note" title={needsPayment ? "Subscribe to unlock everything" : "Guest account"}
            text={needsPayment ? "Subscribe for $9.99/month to unlock L-shapes, material lists, saving, team builds and PDF export. Until then: rectangle decks only." : "Rectangle decks only, no material lists, saving or PDF export."}
            action={needsPayment ? "Subscribe" : user?.access_request === "none" || user?.access_request === "denied" ? "Get full access" : undefined}
            onAction={() => nav(needsPayment ? "/subscribe" : "/account")} />
        )}

        <Card title="Dimensions">
          {!guest && (
            <Segmented testId="seg-shape" label="Deck shape" value={shape} onChange={resetCorners(setShape)} wrap
              options={[{ label: "Rectangle", value: "rect" }, { label: "L-shape", value: "l" }, { label: "U-shape", value: "u" }, { label: "Double Wing", value: "wrap" }, { label: "Wraparound", value: "corner" }, { label: "Custom", value: "custom" }]} />
          )}
          {isCustom && (
            <div className="custom-editor" data-testid="custom-shape-editor">
              <p className="hint">Walk around the deck: side 1 starts at the dot heading right. Enter each side&apos;s length and the turn to the next side, and tick House on sides against the house. The last side must end back at the dot. Click a side in the sketch to jump to it.</p>
              <Sketch sides={custom} active={activeSide} onPick={(k) => { setActiveSide(k); sideRefs.current[k]?.focus(); }} />
              <div className="sides">
                {sides.map((sd, k) => {
                  const heads = sideHeadings(custom);
                  return (
                    <div key={k} className={`side${activeSide === k ? " active" : ""}`} data-testid={`custom-side-${k + 1}`}>
                      <div className="side-head">
                        <strong>Side {k + 1}{heads[k] % 2 === 1 ? " · 45°" : ""}</strong>
                        {attached && <button className={`chip${sd.house ? " on" : ""}`} onClick={() => setSides(sides.map((x, j) => (j === k ? { ...x, house: !x.house } : x)))} data-testid={`custom-side-${k + 1}-house`}>House</button>}
                        {sides.length > 3 && <button className="chip" onClick={() => setSides(sides.filter((_, j) => j !== k))} data-testid={`custom-side-${k + 1}-remove`}>Remove</button>}
                      </div>
                      <DimInput label="Length" value={sd.len} inputRef={(el) => { sideRefs.current[k] = el; }} onChange={(v) => setSides(sides.map((x, j) => (j === k ? { ...x, len: v } : x)))} testId={`custom-side-${k + 1}-len`} error={!!error && toIn(sd.len) < 12} />
                      {k < sides.length - 1 && (
                        <div className="chips">
                          <span className="hint">Then turn</span>
                          {TURNS.map((t) => (
                            <button key={t.value} className={`chip${sd.turn === t.value ? " on" : ""}`} onClick={() => setSides(sides.map((x, j) => (j === k ? { ...x, turn: t.value } : x)))} data-testid={`custom-side-${k + 1}-turn-${t.value}`}>{t.label}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button className="add-side" onClick={() => setSides([...sides, { len: D("4"), turn: "R90", house: false }])} data-testid="custom-add-side">+ Add side</button>
            </div>
          )}
          {!isCustom && (
            <div className="grid2">
              <DimInput testId="input-width" label={hasWing ? "Main width · along house" : "Width · along house"} value={width} onChange={setWidth} error={!!error && (w < 48 || w > 1200)} />
              <DimInput testId="input-depth" label={hasWing ? "Main depth · projection" : "Depth · projection"} value={depth} onChange={setDepth} error={!!error && (d < 48 || d > 1200)} />
            </div>
          )}
          <div className="grid2">
            <DimInput testId="input-height" label="Height · above grade" value={height} onChange={setHeight} error={!!error && h < 6} />
          </div>
          {isL && (
            <>
              <Segmented testId="seg-wing-pos" label="Wing location" value={wingPos} onChange={resetCorners(setWingPos)} wrap options={[{ label: "Front · left", value: "front-left" }, { label: "Front · right", value: "front-right" }, { label: "Side · left", value: "side-left" }, { label: "Side · right", value: "side-right" }]} />
              <div className="grid2">
                <DimInput testId="input-wing-width" label={frontWing ? "Wing width · left to right" : "Wing width · out from main"} value={wingW} onChange={setWingW} error={!!error && !!wingError()} />
                <DimInput testId="input-wing-depth" label={frontWing ? "Wing depth · beyond main front" : "Wing depth · from house"} value={wingD} onChange={setWingD} error={!!error && !!wingError()} />
              </div>
            </>
          )}
          {isCorner && (
            <>
              <p className="hint">Wraps around an outside corner of the house: the main deck sits on the back wall, the side section runs along the side wall and past the corner.</p>
              <Segmented testId="seg-corner-side" label="House corner" value={wingPos === "side-left" ? "side-left" : "side-right"} onChange={resetCorners(setWingPos)} options={[{ label: "Left corner", value: "side-left" as WingPos }, { label: "Right corner", value: "side-right" as WingPos }]} />
              <div className="grid2">
                <DimInput testId="input-wing-width" label="Side width · out from house side wall" value={wingW} onChange={setWingW} error={!!error && !!wingError()} />
                <DimInput testId="input-wing-depth" label="Side length · along house side wall" value={wingD} onChange={setWingD} error={!!error && !!wingError()} />
              </div>
            </>
          )}
          {twoWings && (
            <>
              <p className="hint">{shape === "u" ? "Two front wings, one at each end of the main front edge." : "Two side wings along the house, one off each end of the main deck."}</p>
              <div className="grid2">
                <DimInput testId="input-wing-width" label={shape === "u" ? "Left wing width" : "Left wing width · out from main"} value={wingW} onChange={setWingW} error={!!error && !!wingError()} />
                <DimInput testId="input-wing-depth" label={shape === "u" ? "Left wing depth · beyond front" : "Left wing depth · from house"} value={wingD} onChange={setWingD} error={!!error && !!wingError()} />
                <DimInput testId="input-wing2-width" label={shape === "u" ? "Right wing width" : "Right wing width · out from main"} value={wing2W} onChange={setWing2W} error={!!error && !!wingError()} />
                <DimInput testId="input-wing2-depth" label={shape === "u" ? "Right wing depth · beyond front" : "Right wing depth · from house"} value={wing2D} onChange={setWing2D} error={!!error && !!wingError()} />
              </div>
            </>
          )}
          {!guest && cornerOpts.length > 0 && (
            <div className="field" data-testid="angled-corners">
              <div className="field-label">Angled corners · 45°</div>
              <div className="chips">
                {cornerOpts.map((o) => (
                  <button key={o.idx} className={`chip${corners[o.idx] ? " on" : ""}`} onClick={() => setCorners((c) => { const n = { ...c }; if (n[o.idx]) delete n[o.idx]; else n[o.idx] = D("2"); return n; })} data-testid={`corner-chip-${o.idx}`}>{o.label}</button>
                ))}
              </div>
              <div className="grid2">
                {cornerOpts.filter((o) => corners[o.idx]).map((o) => (
                  <DimInput key={o.idx} testId={`input-corner-${o.idx}`} label={`${o.label} cut (max ${ftIn(o.maxIn)})`} value={corners[o.idx]} onChange={(v) => setCorners((c) => ({ ...c, [o.idx]: v }))} error={toIn(corners[o.idx]) > o.maxIn} />
                ))}
              </div>
            </div>
          )}
          <div className="area-row"><span>Area</span><strong className="mono" data-testid="area-value">{outlineArea.toFixed(1)} sq ft</strong></div>
        </Card>

        <Card title="Structure">
          <div className="grid2">
            <Segmented testId="seg-attached" label="Support" value={attached} onChange={setAttached} options={[{ label: "Ledger", value: true }, { label: "Freestanding", value: false }]} />
            {pattern === "straight" ? (
              <Segmented testId="seg-spacing" label="Joist spacing (on center)" value={spacing} onChange={setSpacing} options={[{ label: '12"', value: 12 as const }, { label: '16"', value: 16 as const }, { label: '24"', value: 24 as const }]} />
            ) : (
              <p className="hint" data-testid="spacing-pattern-hint">{`Joist spacing: 12" on center (required for ${pattern} decking)`}</p>
            )}
            <Segmented testId="seg-joist-size" label="Joist & framing lumber" value={joistSize} onChange={setJoistSize} options={[{ label: "2x8", value: "2x8" as JoistSize }, { label: "2x10", value: "2x10" as JoistSize }, { label: "2x12", value: "2x12" as JoistSize }]} />
            <Segmented testId="seg-footing" label="Footings" value={footing} onChange={setFooting} options={[{ label: "Concrete", value: "concrete" as const }, { label: "Diamond pier", value: "diamond" as const }]} />
            <Segmented testId="seg-rainescape" label="Under-deck drainage" value={rainEscape} onChange={setRainEscape} options={[{ label: "None", value: false }, { label: "Trex RainEscape", value: true }]} />
          </div>
        </Card>

        <Card title="Decking & railing">
          <div className="grid2">
            <Segmented testId="seg-board-type" label="Deck board type" value={boardType} onChange={(v) => { setBoardType(v); setFinish({ dl: "", dc: "", fc: "" }); }} options={[{ label: "5/4 wood", value: "wood" as const }, { label: "Composite", value: "composite" as const }]} />
            <Segmented testId="seg-pattern" label="Board pattern" value={pattern} onChange={setPattern} options={[{ label: "Straight", value: "straight" as Pattern }, { label: "Diagonal", value: "diagonal" as Pattern }, { label: "Herringbone", value: "herringbone" as Pattern }]} />
            <Segmented testId="seg-railing" label={h > 30 ? 'Railing · required over 30"' : "Railing · exposed sides"} value={railing} onChange={setRailing} options={[{ label: "None", value: "none" as Railing }, { label: "Wood", value: "wood" as Railing }, { label: "Aluminum", value: "aluminum" as Railing }]} />
          </div>
          {pattern !== "straight" && <p className="hint" data-testid="pattern-note">{`Joists switch to 12" on center. Boards include ${pattern === "diagonal" ? "15" : "20"}% extra for angled cuts.`}</p>}
        </Card>

        <Card title="Stairs">
          <Segmented testId="seg-stair-side" label="Location" value={stairValue} onChange={setStairSide} wrap options={[{ label: "None", value: "none" as StairSide }, ...stairEdges.map((e) => ({ label: sentence(e.label), value: e.key as StairSide }))]} />
          {activeStair && (
            <>
              <div className="grid2">
                <Segmented testId="seg-stair-pos" label="Position on side" value={stairPos} onChange={setStairPos}
                  options={!activeStair.vertical ? [{ label: "Left", value: "start" as const }, { label: "Center", value: "center" as const }, { label: "Right", value: "end" as const }] : [{ label: attached ? "House end" : "Back", value: "start" as const }, { label: "Center", value: "center" as const }, { label: "Front", value: "end" as const }]} />
                <Segmented testId="seg-stair-width" label="Stair width" value={stairWidth} onChange={setStairWidth} options={[{ label: "3'", value: 36 as const }, { label: "4'", value: 48 as const }, { label: "5'", value: 60 as const }]} />
                <Segmented testId="seg-stair-frame" label="Tread style" value={stairFrame} onChange={setStairFrame} options={[{ label: "Plain", value: false }, { label: "Picture frame (3 sides)", value: true }]} />
              </div>
              {stairEdgeLen < stairWidth - 0.5 && <p className="warn-note" data-testid="stair-width-warning">{`Angled corners leave only ${ftIn(stairEdgeLen)} of straight edge here, so the stairs will be narrowed to ${ftIn(stairEdgeLen)}.`}</p>}
              <div className="field" data-testid="landing-toggles">
                <div className="field-label">Landings</div>
                <div className="chips">
                  {KINDS.map(({ key, label }) => (
                    <button key={key} className={`chip${landings[key].on ? " on" : ""}`} role="checkbox" aria-checked={landings[key].on} onClick={() => setL(key, { on: !landings[key].on })} data-testid={`landing-toggle-${key}`}>{landings[key].on ? "✓ " : ""}{label}</button>
                  ))}
                </div>
                <p className="hint">Pick any combination. Each landing is framed like the deck. Left and right are as seen walking down the stairs.</p>
              </div>
              {KINDS.filter(({ key }) => landings[key].on).map(({ key, label }) => (
                <div key={key} className="landing">
                  {key === "top" && <Segmented testId="seg-landing-top-turn" label="Top landing · stairs come off" value={landings.top.turn} onChange={(t) => setL("top", { turn: t })} options={[{ label: "Front", value: "straight" as Turn }, { label: "Left side", value: "left" as Turn }, { label: "Right side", value: "right" as Turn }]} />}
                  {key === "mid" && <Segmented testId="seg-landing-mid-turn" label="Middle landing · stairs continue" value={landings.mid.turn} onChange={(t) => setL("mid", { turn: t })} options={[{ label: "Straight", value: "straight" as Turn }, { label: "Turn left", value: "left" as Turn }, { label: "Turn right", value: "right" as Turn }]} />}
                  <div className="grid2">
                    <DimInput testId={`input-landing-${key}-len`} label={`${label} landing · width across stairs`} value={landings[key].len} onChange={(v) => setL(key, { len: v })} error={!!error && !!landingError(landings, stairWidth)} />
                    <DimInput testId={`input-landing-${key}-depth`} label={`${label} landing · depth`} value={landings[key].depth} onChange={(v) => setL(key, { depth: v })} error={!!error && !!landingError(landings, stairWidth)} />
                  </div>
                </div>
              ))}
            </>
          )}
        </Card>

        <div className="sticky-actions">
          {error && <div className="error-box" data-testid="input-error">{error}</div>}
          <div className="row gap">
            {editing && !guest && <Button variant="secondary" onClick={saveEdit} testId="edit-save-button">{saving ? "Saving…" : "Save"}</Button>}
            <Button onClick={next} testId="generate-blueprint-button">Color selection →</Button>
          </div>
        </div>
      </div>

      <aside className="split-preview" data-testid="live-preview">
        <div className="preview-head">
          <h3>Live preview</h3>
          {plan && <span className="mono muted">{ftIn(plan.shape.totalW)} x {ftIn(plan.shape.totalD)} · {plan.areaSqFt.toFixed(0)} sq ft</span>}
        </div>
        {plan ? (
          <>
            <DeckDiagram plan={plan} layers={["framing", "decking", "footing"]} compact />
            {plan.warnings.length > 0 && (
              <div className="warn-box" data-testid="preview-warnings">{plan.warnings.map((x) => <p key={x}>{x}</p>)}</div>
            )}
          </>
        ) : (
          <div className="empty" data-testid="preview-empty">{currentError ?? "Enter deck measurements to see the plan."}</div>
        )}
      </aside>
      <Toast msg={toast} />
    </div>
  );
}

function Sketch({ sides, active, onPick }: { sides: CustomSide[]; active: number | null; onPick: (k: number) => void }) {
  const pts = tracePoints(sides);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 48);
  const pad = span * 0.3, u = span / 100;
  const vb = [x0 - pad, y0 - pad, Math.max(...xs) - x0 + pad * 2, Math.max(...ys) - y0 + pad * 2];
  const end = pts[pts.length - 1];
  const open = Math.hypot(end.x, end.y) > 1;
  const area = pts.reduce((a, p, k) => (k ? a + pts[k - 1].x * p.y - p.x * pts[k - 1].y : a), 0);
  const dir = area < 0 ? -1 : 1;
  return (
    <svg className="sketch" viewBox={vb.join(" ")} data-testid="custom-sketch">
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill={open ? "none" : "#D5E6DC"} stroke="#0A0A0A" strokeWidth={u * 0.8} />
      {sides.map((sd, k) => sd.house && <line key={`h${k}`} x1={pts[k].x} y1={pts[k].y} x2={pts[k + 1].x} y2={pts[k + 1].y} stroke="#167D4B" strokeWidth={u * 3} />)}
      {active !== null && active < sides.length && <line x1={pts[active].x} y1={pts[active].y} x2={pts[active + 1].x} y2={pts[active + 1].y} stroke="#007AFF" strokeWidth={u * 2.2} strokeLinecap="round" />}
      {open && <line x1={end.x} y1={end.y} x2={0} y2={0} stroke="#D70015" strokeWidth={u * 0.8} strokeDasharray={`${u * 3} ${u * 2}`} />}
      <circle cx={0} cy={0} r={u * 2.2} fill="#167D4B" />
      {sides.map((_, k) => {
        const a = pts[k], b = pts[k + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const label = `${k + 1} · ${ftIn(sides[k].len)}`;
        const fs = u * 7.5;
        const ox = ((b.y - a.y) / len) * dir, oy = (-(b.x - a.x) / len) * dir;
        const off = u * 5 + Math.abs(ox) * label.length * fs * 0.28;
        return (
          <g key={k} onClick={() => onPick(k)} style={{ cursor: "pointer" }}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={u * 10} />
            <text x={(a.x + b.x) / 2 + ox * off} y={(a.y + b.y) / 2 + oy * off + fs * 0.35} fontSize={fs} fontWeight={700} textAnchor="middle" fill="#0A0A0A">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}
