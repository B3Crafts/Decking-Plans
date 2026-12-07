import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { money, orderList, planCost, priceOf, type Prices } from "@/src/pricing";
import { DeckPlan, ftIn, PATTERN_LABEL } from "@/src/deck";
import { buildElevation, elevationLegend, viewTitle } from "@/src/elevation";
import { buildDrawing, drawingToSvg, esc, footingCoord, footingPoints, Layer, legendEntries } from "@/src/diagram";
import type { ThemeColors } from "@/src/theme";
import { finishLabel } from "@/src/trex";

// Print-friendly blueprint: both diagram layers, legend, material list, warnings.
// Deck-It "D" with a stair-step notch (same artwork as the app icon), inline so the PDF needs no image files.
const LOGO_SVG = (bg: string) =>
  `<svg class="logo" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg"><rect width="1024" height="1024" rx="224" fill="${bg}"/><path fill="#FFFFFF" fill-rule="evenodd" d="M300 250H498A262 262 0 0 1 498 774H420V734H380V694H340V654H300Z M420 370H498A142 142 0 0 1 498 654H420Z"/></svg>`;


// quote "dealer": every line with unit price and cost plus the total; "customer": material list and the total only.
export type QuoteMode = "dealer" | "customer" | "supplier";
export function blueprintHtml(plan: DeckPlan, c: ThemeColors, customer?: string, prices?: Prices, quote: QuoteMode = "dealer", markup = 0) {
  const total = prices ? planCost(plan.groups, prices) : null;
  const lines = !!prices && quote !== "customer";
  // Markup is never shown as its own line to the customer: it is folded into their total.
  const grand = total ? Math.round(total.total * (1 + markup / 100) * 100) / 100 : 0;
  const i = plan.input;
  const date = new Date().toLocaleDateString();
  const sheet = (layer: Layer, title: string) => `
    <section class="sheet">
      <h2>${title}</h2>
      <div class="svg">${drawingToSvg(buildDrawing(plan, layer, c))}</div>
      <div class="legend">${legendEntries(plan, layer, c)
        .map((e) => `<span><i style="background:${e.swatch};height:${e.thin ? 3 : 10}px"></i>${esc(e.label)}</span>`)
        .join("")}</div>
    </section>`;
  const footings = footingPoints(plan);
  const origin = i.shape === "custom" ? "top-left corner of the outline's bounding box (house wall at the top)" : i.shape === "corner" ? "back-left corner of the overall deck outline" : i.attached ? "back-left corner of the deck at the house (ledger line)" : "back-left corner of the deck";
  const footingRows = footings
    .map((f) => `<tr><td><b>${f.n}</b></td><td>${f.kind === "deck" ? "Deck" : "Landing"}</td><td>${footingCoord(f.x)}</td><td>${footingCoord(f.y)}</td></tr>`)
    .join("");
  const specs = [
    ["Shape", i.shape === "custom" ? `Custom outline (${i.custom?.length ?? 0} sides${i.custom?.some((s) => s.house) ? `, house on side ${i.custom.flatMap((s, k) => (s.house ? [k + 1] : [])).join(", ")}` : ""})` : i.shape === "l" ? `L-shape (wing ${i.wingPos.replace("-", " ")})` : i.shape === "u" ? `U-shape (left wing ${ftIn(i.wingWidthIn)} x ${ftIn(i.wingDepthIn)}, right wing ${ftIn(i.wing2WidthIn ?? 0)} x ${ftIn(i.wing2DepthIn ?? 0)})` : i.shape === "corner" ? `Wraparound (${i.wingPos === "side-left" ? "left" : "right"} house corner; side ${ftIn(i.wingWidthIn)} wide, runs ${ftIn(i.wingDepthIn)} along the house side wall)` : i.shape === "wrap" ? `Double Wing (left wing ${ftIn(i.wingWidthIn)} x ${ftIn(i.wingDepthIn)}, right wing ${ftIn(i.wing2WidthIn ?? 0)} x ${ftIn(i.wing2DepthIn ?? 0)})` : "Rectangle"],
    ["Overall size", `${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)}`],
    ["Area", `${plan.areaSqFt.toFixed(1)} sq ft`],
    ["Height", ftIn(i.heightIn)],
    ["Support", i.attached ? "Ledger (attached)" : "Freestanding"],
    ["Joists", `${plan.joistSize} @ ${i.joistSpacing}" OC, span ${ftIn(plan.joistSpanIn)}`],
    ...(plan.shape.cuts.length ? [["Angled corners", plan.shape.cuts.map((t) => `${t.label} ${ftIn(t.c)}`).join(", ")]] : []),
    ["Decking", `${i.boardType === "composite" ? "Composite (picture framed)" : "5/4 wood"}${i.pattern && i.pattern !== "straight" ? ` · ${PATTERN_LABEL[i.pattern]}` : ""}`],
    ...(plan.finish ? [["Colors", finishLabel(plan.finish)]] : []),
    ["Railing", i.railing === "none" ? "None" : i.railing === "wood" ? "Wood" : "Aluminum"],
    ["Footings", i.footing === "diamond" ? "Diamond Pier" : "Concrete"],
    ["Stairs", plan.stairs ? `${plan.stairs.label.toLowerCase()}, ${ftIn(plan.stairs.widthIn)} wide, ${plan.stairs.risers} risers${i.stairFrame ? ", picture-framed treads" : ""}` : "None"],
    ...(i.rainEscape ? [["Under-deck", "Trex RainEscape drainage"]] : []),
    ...(plan.stairs?.landings.length
      ? [["Landings", plan.stairs.landings.map((l) => `${l.kind === "mid" ? "middle" : l.kind}${l.turn && l.turn !== "straight" ? (l.kind === "top" ? ` (stairs off ${l.turn} side)` : ` (turn ${l.turn})`) : ""} ${ftIn(l.lenIn)} x ${ftIn(l.depthIn)}`).join(", ")]]
      : []),
  ];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
  <style>
    @page { margin: 18mm 14mm; }
    body { font-family: Helvetica, Arial, sans-serif; color: #0A0A0A; margin: 0; }
    header { border-bottom: 4px solid ${c.brand}; padding-bottom: 8px; margin-bottom: 12px; }
    header .kicker { font-size: 11px; letter-spacing: 2px; color: ${c.brand}; font-weight: bold; }
    header .brand { display: flex; align-items: center; gap: 14px; }
    header .logo { width: 64px; height: 64px; flex: none; }
    h1 { font-size: 30px; margin: 2px 0 0; letter-spacing: -0.5px; }
    .customer { font-size: 18px; font-weight: bold; margin-top: 6px; }
    .meta { font-size: 11px; color: #555; margin-top: 2px; }
    h2 { font-size: 14px; letter-spacing: 2px; margin: 0 0 6px; }
    .sheet { border: 2px solid #0A0A0A; padding: 10px; margin-bottom: 14px; page-break-inside: avoid; }
    .svg svg { display: block; max-height: 520px; }
    .legend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 10px; margin-top: 8px; }
    .legend i { display: inline-block; width: 16px; margin-right: 6px; vertical-align: middle; border: 0.5px solid #999; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 10px; }
    th, td { border-bottom: 1px solid #ccc; padding: 5px 6px; text-align: left; }
    th.group { background: #0A0A0A; color: #fff; letter-spacing: 2px; font-size: 11px; }
    td.qty { text-align: right; font-weight: bold; white-space: nowrap; }
    .specs td:first-child { color: #555; width: 32%; }
    .warn { background: #FFF4CC; border: 1px solid #E0B000; padding: 6px 8px; font-size: 11px; margin-bottom: 10px; }
    .page-break { page-break-before: always; }
    .note { font-size: 11px; color: #333; margin: 0 0 8px; }
    .footings th { background: #0A0A0A; color: #fff; font-size: 11px; letter-spacing: 1px; }
    .footings td:nth-child(3), .footings td:nth-child(4) { font-weight: bold; }
    .disclaimer { font-size: 9px; color: #777; margin-top: 8px; }
  </style></head><body>
  <header>
    <div class="brand">${LOGO_SVG(c.brand)}<div>
    <div class="kicker">DECK-IT · SHEET A-1</div>
    <h1>DECK BLUEPRINT</h1>
    ${customer ? `<div class="customer">Customer: ${esc(customer)}</div>` : ""}
    <div class="meta">Prepared ${date}</div>
    </div></div>
  </header>
  <table class="specs">${specs.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join("")}</table>
  ${sheet("framing", "FRAMING PLAN")}
  ${(["front", "side"] as const).map((v) => `<section class="sheet"><h2>FRAMING · ${viewTitle(plan, v)}</h2><div class="svg">${drawingToSvg(buildElevation(plan, v, c))}</div><div class="legend">${elevationLegend(plan, c)
    .map((e) => `<span><i style="background:${e.swatch};height:10px;outline:1px solid #0A0A0A"></i>${esc(e.label)}</span>`)
    .join("")}</div></section>`).join("")}
  <div class="page-break"></div>
  ${sheet("decking", "DECKING PLAN")}
  <div class="page-break"></div>
  ${sheet("footing", "FOOTING LAYOUT")}
  <div class="note">All measurements are to post centers from the ${origin}. X runs left to right along the back edge; Y runs out toward the front. Negative X is left of the corner. Snap a string line on the 0,0 corner and square it (3-4-5) before staking.</div>
  <table class="footings"><tr><th>#</th><th>Type</th><th>X (from left)</th><th>Y (from back)</th></tr>${footingRows}</table>
  ${i.rainEscape ? `<div class="page-break"></div>${sheet("drainage", "UNDER-DECK DRAINAGE PLAN (TREX RAINESCAPE)")}<div class="note">Install troughs shiny side up in every joist bay, sloped 1/4" per foot toward the low edge. Seal seams and edges with butyl tape over the trough (never directly on wood) and butyl caulk at the house wall. Each trough drains through a downspout into a gutter along the low edge.</div>` : ""}
  <div class="page-break"></div>
  <h2>${quote === "supplier" ? "SUPPLIER QUOTE" : "MATERIAL LIST"}</h2>
  ${plan.warnings.map((w) => `<div class="warn">! ${esc(w)}</div>`).join("")}
  ${quote === "supplier" ? supplierTable(plan, prices, total) : `<table>${lines ? `<tr><th>Item</th><th>Size / spec</th><th class="qty">Qty</th><th class="qty">Unit price</th><th class="qty">Cost</th></tr>` : ""}${plan.groups
    .map(
      (g) =>
        `<tr><th class="group" colspan="${lines ? 5 : 3}">${g.title}</th></tr>` +
        g.items
          .map((it) => {
            const p = prices ? priceOf(prices, it) : undefined;
            const cost = lines ? `<td class="qty">${p ? money(p) : "-"}</td><td class="qty">${p ? money(p * it.qty) : "-"}</td>` : "";
            return `<tr><td><b>${esc(it.name)}</b></td><td>${esc(it.spec)}</td><td class="qty">${it.qty} ${it.unit}</td>${cost}</tr>`;
          })
          .join(""),
    )
    .join("")}${
    total
      ? lines
        ? `<tr><th class="group" colspan="4">${markup ? "MATERIAL COST" : "ESTIMATED MATERIAL COST"}${total.priced < total.lines ? ` (${total.lines - total.priced} items unpriced)` : ""}</th><th class="group qty">${money(total.total)}</th></tr>` +
          (markup
            ? `<tr><td colspan="4">Markup ${markup}%</td><td class="qty">${money(grand - total.total)}</td></tr><tr><th class="group" colspan="4">DEALER TOTAL</th><th class="group qty">${money(grand)}</th></tr>`
            : "")
        : `<tr><th class="group" colspan="2">ESTIMATED TOTAL</th><th class="group qty">${money(grand)}</th></tr>`
      : ""
  }</table>`}
  ${
    quote === "dealer"
      ? `<h2>ORDER LIST</h2><div class="note">Same products added up across every job above, ready to send to the yard.</div>
  <table><tr><th>Product</th><th>Used for</th><th class="qty">Qty</th>${lines ? `<th class="qty">Cost</th>` : ""}</tr>${orderList(plan.groups, prices)
    .map((o) => `<tr><td><b>${esc(o.label)}</b></td><td>${esc(o.usedFor.join(", "))}</td><td class="qty">${o.qty} ${o.unit}</td>${lines ? `<td class="qty">${o.cost ? money(o.cost) : "-"}</td>` : ""}</tr>`)
    .join("")}</table>`
      : ""
  }
  <div class="disclaimer">Estimates only. Spans assume #2 pressure-treated pine, 40 psf live load. Verify with local building codes before purchase.</div>
  </body></html>`;
}

// Supplier quote: like products collapsed into one line each (e.g. all 2x8 x 16' boards), unit price, cost and total, no markup.
function supplierTable(plan: DeckPlan, prices: Prices | undefined, total: ReturnType<typeof planCost> | null) {
  const priced = !!prices;
  const rows = orderList(plan.groups, prices)
    .map((o) => {
      const unit = o.cost && o.qty ? o.cost / o.qty : 0;
      return `<tr><td><b>${esc(o.label)}</b></td><td class="qty">${o.qty} ${o.unit}</td>${priced ? `<td class="qty">${unit ? money(unit) : "-"}</td><td class="qty">${o.cost ? money(o.cost) : "-"}</td>` : ""}</tr>`;
    })
    .join("");
  const head = `<tr><th>Product</th><th class="qty">Qty</th>${priced ? `<th class="qty">Unit price</th><th class="qty">Cost</th>` : ""}</tr>`;
  const foot = total
    ? `<tr><th class="group" colspan="3">SUPPLIER TOTAL${total.priced < total.lines ? ` (${total.lines - total.priced} items unpriced)` : ""}</th><th class="group qty">${money(total.total)}</th></tr>`
    : "";
  return `<table>${head}${rows}${foot}</table>`;
}

export async function exportBlueprintPdf(plan: DeckPlan, c: ThemeColors, customer?: string, prices?: Prices, quote: QuoteMode = "dealer", markup = 0) {
  const html = blueprintHtml(plan, c, customer, prices, quote, markup);
  if (Platform.OS === "web") {
    // expo-print on web only prints the current page, so print our HTML from a hidden iframe.
    const frame = document.createElement("iframe");
    frame.setAttribute("data-testid", "pdf-print-frame");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0;";
    document.body.appendChild(frame);
    const doc = frame.contentWindow!.document;
    doc.open();
    doc.write(html);
    doc.close();
    if (customer) doc.title = `Deck-It Blueprint - ${customer}`;
    setTimeout(() => {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
      setTimeout(() => frame.remove(), 60000);
    }, 300);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: 612, height: 792 });
  if (await Sharing.isAvailableAsync()) {
    const name = customer ? `Deck-It Blueprint - ${customer}` : "Deck-It Blueprint";
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: name });
  }
}
