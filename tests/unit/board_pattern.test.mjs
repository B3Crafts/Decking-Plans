// Unit tests: diagonal / herringbone board patterns (12" OC joists, 45° lines clipped, seams, waste, materials). Run: node /app/tests/unit/footing_build.cjs && node /app/tests/unit/board_pattern.test.mjs
import { calculateDeck } from "/tmp/decktest/deck.mjs";
import { buildDrawing, legendEntries, drawingToSvg } from "/tmp/decktest/diagram.mjs";
import { blueprintHtml } from "/tmp/decktest/pdf.mjs";

const C = { info: "#007AFF", success: "#34C759", error: "#F00", onDiagram: "#0A0A0A", brand: "#B5651D", brandPrimary: "#111", brandSecondary: "#427A64", diagram: "#FFF", diagramFill: "#F4F4F4", diagramMuted: "#8A8A8A", diagramStairs: "#E2E2E2", diagramFrame: "#D5E6DC" };
const base = { shape: "rect", wingPos: "front-left", widthIn: 144, depthIn: 120, wingWidthIn: 96, wingDepthIn: 96, attached: true, heightIn: 36, joistSpacing: 16, joistSize: "2x8", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, landings: { top: null, mid: null, bottom: null } };
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };
const items = (p) => p.groups.flatMap((g) => g.items);
const item = (p, k) => items(p).find((i) => i.key === k);
const joistTotal = (p) => items(p).filter((i) => i.key.startsWith("joists-")).reduce((a, i) => a + i.qty, 0);
const legend = (p, l) => legendEntries(p, l, C).map((e) => e.label);
const pitch = 5.625;
const inside = (p, x, y) => p.shape.sections.some((s) => x >= s.x - 0.01 && x <= s.x + s.w + 0.01 && y >= s.y - 0.01 && y <= s.y + s.d + 0.01);

// 1. Straight regression
let p = calculateDeck(base);
t("straight keeps 16 OC", p.input.joistSpacing === 16);
t("straight no pattern lines/seams", p.patternLines.length === 0 && p.seams.length === 0 && p.seamJoists.length === 0);
t("straight rows legend", legend(p, "decking").some((l) => /^\d+ rows of 5\/4x6 wood decking$/.test(l)), JSON.stringify(legend(p, "decking")));
t("straight board spec +10%", item(p, "boards").spec.includes("(+10%)"), item(p, "boards").spec);
t("straight framing legend @ 16", legend(p, "framing")[0].includes('@ 16" OC'));
const straightJoists = joistTotal(p);

// 2. Diagonal wood 12x10 @16 -> forced 12
p = calculateDeck({ ...base, pattern: "diagonal" });
t("diagonal forces 12 OC", p.input.joistSpacing === 12);
t("diagonal joistXs at 12 (13 joists)", p.frames[0].joistXs.length === 13, p.frames[0].joistXs.length);
t("diagonal joist qty >= straight", joistTotal(p) > straightJoists, `${joistTotal(p)} vs ${straightJoists}`);
t("diagonal framing legend @ 12", legend(p, "framing")[0].includes('@ 12" OC'), legend(p, "framing")[0]);
t("diagonal lines exist", p.patternLines.length > 10, p.patternLines.length);
t("diagonal lines 45°", p.patternLines.every((g) => Math.abs(Math.abs(g.x1 - g.x0) - Math.abs(g.y1 - g.y0)) < 0.01));
t("diagonal lines clipped inside", p.patternLines.every((g) => inside(p, g.x0, g.y0) && inside(p, g.x1, g.y1)));
t("diagonal single direction", new Set(p.patternLines.map((g) => Math.sign((g.y1 - g.y0) / (g.x1 - g.x0)))).size === 1);
t("diagonal no seams", p.seams.length === 0 && !item(p, "breaker-joists"));
t("diagonal no rowLines", p.rowLines.length === 0);
let expBoards = Math.ceil(((144 * 120) / pitch / 12) * 1.15 / 16);
t("diagonal boards +15% qty", item(p, "boards").qty === expBoards && item(p, "boards").spec.includes("+15% angled-cut waste") && item(p, "boards").spec.includes("x 16'"), `${item(p, "boards").qty} vs ${expBoards} ${item(p, "boards").spec}`);
t("diagonal single board item", items(p).filter((i) => i.name === "Deck boards").length === 1);
t("diagonal warning", p.warnings.some((w) => w.includes('joists set to 12" on center') && w.includes("+15%")), JSON.stringify(p.warnings));
t("diagonal decking legend", legend(p, "decking").includes("Diagonal 5/4x6 wood decking at 45°"), JSON.stringify(legend(p, "decking")));
const lf = (144 * 120) / pitch / 12;
const expScrews = Math.ceil(((lf * 12) / (12 * Math.SQRT2)) * 1.05) * 2;
t("diagonal screws recomputed", item(p, "screws").spec.includes(`(${expScrews} ct)`), item(p, "screws").spec + " exp " + expScrews);
console.log("  diag items:", items(p).filter((i) => /boards|screws|joists/.test(i.key)).map((i) => `${i.key}:${i.spec}:${i.qty}`));

// 3. Diagonal with 24 spacing selected also forced 12
p = calculateDeck({ ...base, joistSpacing: 24, pattern: "diagonal" });
t("diagonal from 24 -> 12", p.input.joistSpacing === 12 && legend(p, "framing")[0].includes('@ 12" OC'));

// 4. Herringbone wood 16x12
p = calculateDeck({ ...base, widthIn: 192, depthIn: 144, pattern: "herringbone" });
t("herringbone 12 OC", p.input.joistSpacing === 12);
t("herringbone 4 bands -> 3 seams", p.seams.length === 3, p.seams.length);
t("herringbone 6 seam joists", p.seamJoists.length === 6);
t("herringbone both directions", new Set(p.patternLines.map((g) => Math.sign((g.y1 - g.y0) / (g.x1 - g.x0)))).size === 2);
t("herringbone lines don't cross seams", p.patternLines.every((g) => p.seams.every((s) => !(Math.min(g.x0, g.x1) < s.x0 - 0.01 && Math.max(g.x0, g.x1) > s.x0 + 0.01))));
t("herringbone seam support joists item", item(p, "breaker-joists")?.name === "Seam support joists", JSON.stringify(item(p, "breaker-joists")));
t("herringbone framing legend seam", legend(p, "framing").includes("Doubled joist at herringbone seam"));
t("herringbone decking legend seam", legend(p, "decking").some((l) => l.startsWith("Herringbone seam (3)")));
expBoards = Math.ceil(((192 * 144) / pitch / 12) * 1.2 / 16);
t("herringbone boards +20%", item(p, "boards").qty === expBoards && item(p, "boards").spec.includes("+20% angled-cut waste"), `${item(p, "boards").qty} vs ${expBoards}`);
t("herringbone warning seams", p.warnings.some((w) => w.includes("3 herringbone seam line(s)")), JSON.stringify(p.warnings));
const fsvg = drawingToSvg(buildDrawing(p, "framing", C));
t("framing svg contains seam joist color", fsvg.includes(C.brandSecondary));

// 5. Composite 24x12: straight has breakers, diagonal none
p = calculateDeck({ ...base, widthIn: 288, depthIn: 144, boardType: "composite" });
t("composite straight 24' has breakers (regression)", p.composite.breakers.length > 0 && legend(p, "decking").some((l) => l.startsWith("Square-edge breaker")));
const strClips = item(p, "clips").qty;
p = calculateDeck({ ...base, widthIn: 288, depthIn: 144, boardType: "composite", pattern: "diagonal" });
t("composite diagonal no breakers", p.composite.breakers.length === 0 && p.composite.breakerJoists.length === 0 && !item(p, "breaker-joists"));
t("composite diagonal strips present", p.composite.strips.length > 0);
t("composite diagonal no grooved-* items", !items(p).some((i) => i.key.startsWith("grooved-")) && item(p, "pattern-boards"));
const fa = 288 * 144 - p.composite.strips.reduce((a, r) => a + r.w * r.d, 0);
expBoards = Math.ceil((fa / pitch / 12) * 1.15 / 16);
t("composite diagonal board qty", item(p, "pattern-boards").qty === expBoards && item(p, "pattern-boards").spec.includes("+15%"), `${item(p, "pattern-boards").qty} vs ${expBoards}`);
t("composite clips recomputed", item(p, "clips").qty !== strClips || item(p, "clips").spec !== "", item(p, "clips").spec);
t("composite frame items retained", items(p).some((i) => i.key.startsWith("frame-")) && item(p, "fascia"));
const dsvg = buildDrawing(p, "decking", C).prims;
const firstFrameIdx = dsvg.findIndex((q) => q.t === "rect" && q.fill === C.diagramFrame);
const lastPatternIdx = dsvg.map((q) => q.t === "line" && q.stroke === C.diagramMuted).lastIndexOf(true);
t("picture frame drawn on top of pattern lines", firstFrameIdx > -1 && firstFrameIdx > lastPatternIdx, `${firstFrameIdx} ${lastPatternIdx}`);

// 6. Herringbone composite 24'
p = calculateDeck({ ...base, widthIn: 288, depthIn: 144, boardType: "composite", pattern: "herringbone" });
t("composite herringbone: seams, no breakers", p.seams.length === 5 && p.composite.breakers.length === 0, p.seams.length);
t("composite herringbone +20%", item(p, "pattern-boards").spec.includes("+20%"));

// 7. L-shapes
for (const wp of ["front-left", "front-right", "left-front", "right-back"]) {
  for (const pat of ["diagonal", "herringbone"]) {
    p = calculateDeck({ ...base, shape: "l", wingPos: wp, widthIn: 192, depthIn: 144, wingWidthIn: 96, wingDepthIn: 96, pattern: pat });
    const ok = p.patternLines.length > 0 && p.patternLines.every((g) => inside(p, g.x0, g.y0) && inside(p, g.x1, g.y1) && inside(p, (g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2));
    t(`L ${wp} ${pat} lines inside shape`, ok, p.patternLines.length);
    if (pat === "herringbone") t(`L ${wp} seams within frames`, p.seams.every((s) => p.frames.some((f) => s.x0 > f.s.x && s.x0 < f.s.x + f.s.w)) && p.seams.length > 0, p.seams.length);
    t(`L ${wp} ${pat} 12 OC`, p.frames.every((f) => f.joistXs.length >= Math.floor(f.s.w / 12)));
  }
}

// 8. PDF spec
p = calculateDeck({ ...base, pattern: "diagonal" });
let html = blueprintHtml(p, C, "TEST_cust");
t("pdf decking diagonal", html.includes("5/4 wood · Diagonal 45°"));
t("pdf joists @ 12", html.includes('2x8 @ 12&quot; OC'));
p = calculateDeck({ ...base, boardType: "composite", pattern: "herringbone" });
html = blueprintHtml(p, C);
t("pdf decking herringbone", html.includes("Composite (picture framed) · Herringbone"));
p = calculateDeck(base);
t("pdf straight no suffix", blueprintHtml(p, C).includes("<td>5/4 wood</td>") || !blueprintHtml(p, C).includes("· Straight"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
