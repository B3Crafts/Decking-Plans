// U-shape and wrap-around decks. Run: node tests/unit/build.cjs && node tests/unit/u_wrap.test.mjs
import { calculateDeck, deckShape } from "/tmp/decktest/deck.mjs";
import { buildDrawing, footingPoints, legendEntries } from "/tmp/decktest/diagram.mjs";

let pass = 0, fail = 0;
const t = (name, ok, info = "") => { ok ? pass++ : fail++; if (!ok) console.log("FAIL", name, info); };
const C = new Proxy({}, { get: () => "#000" });
const base = { widthIn: 240, depthIn: 144, heightIn: 36, joistSpacing: 16, joistSize: "2x10", boardType: "wood", railing: "wood", footing: "concrete", stairSide: "none", stairPos: "center", stairWidth: 48, attached: true, wingPos: "front-left", wingWidthIn: 72, wingDepthIn: 96, wing2WidthIn: 96, wing2DepthIn: 60, landings: { top: null, mid: null, bottom: null } };

for (const shape of ["u", "wrap"]) {
  for (const attached of [true, false]) {
    for (const boardType of ["wood", "composite"]) {
      for (const pattern of ["straight", "diagonal", "herringbone"]) {
        const tag = `${shape}/${attached ? "att" : "free"}/${boardType}/${pattern}`;
        const i = { ...base, shape, attached, boardType, pattern };
        const sh = deckShape(i);
        t(`${tag}: 3 sections`, sh.sections.length === 3);
        t(`${tag}: 8-point outline`, sh.outline.length === 8, String(sh.outline.length));
        const keys = sh.edges.map((e) => e.key);
        t(`${tag}: unique edge keys`, new Set(keys).size === keys.length, keys.join());
        const p = calculateDeck(i);
        const exp = shape === "u" ? 240 * 144 + 72 * 96 + 96 * 60 : 240 * 144 + 72 * 96 + 96 * 60;
        t(`${tag}: area`, Math.abs(p.areaSqFt - exp / 144) < 0.01, `${p.areaSqFt}`);
        t(`${tag}: totals`, shape === "u" ? p.shape.totalW === 240 && p.shape.totalD === 144 + 96 : p.shape.totalW === 240 + 72 + 96 && p.shape.totalD === 144);
        t(`${tag}: house edge`, attached ? p.shape.edges.some((e) => e.house) : !p.shape.edges.some((e) => e.house));
        t(`${tag}: footings`, footingPoints(p).length > 0);
        if (shape === "u") t(`${tag}: main front beam kept at edge`, p.frames[0].beamYs.includes(144));
        for (const layer of ["framing", "decking", "footing"]) {
          let ok = true;
          try { buildDrawing(p, layer, C); legendEntries(p, layer, C); } catch (e) { ok = false; console.log(e); }
          t(`${tag}: draws ${layer}`, ok);
        }
        // stairs on every non-house straight edge
        for (const e of p.shape.edges.filter((x) => !x.house && !x.key.startsWith("angle"))) {
          let ok = true;
          try { const q = calculateDeck({ ...i, stairSide: e.key }); ok = !!q.stairs; } catch (err) { ok = false; }
          t(`${tag}: stairs on ${e.key}`, ok);
        }
        // angled corners on every option
        const opts = sh.cornerOptions;
        const q = calculateDeck({ ...i, corners: Object.fromEntries(opts.map((o) => [o.idx, 24])) });
        t(`${tag}: all corners cut`, q.shape.cuts.length === opts.length, `${q.shape.cuts.length}/${opts.length}`);
        t(`${tag}: corner labels distinct`, new Set(opts.map((o) => o.label)).size === opts.length, opts.map((o) => o.label).join());
      }
    }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
