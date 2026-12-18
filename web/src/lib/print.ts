import type { DeckPlan } from "@/src/deck";
import { blueprintHtml, type QuoteMode } from "@/src/pdf";
import type { Prices } from "@/src/pricing";
import { colors } from "@/src/theme";

// Same blueprint HTML as the phone app's PDF; the browser's print dialog saves it as a PDF.
export function printBlueprint(plan: DeckPlan, customer?: string, prices?: Prices, quote: QuoteMode = "dealer", markup = 0) {
  const html = blueprintHtml(plan, colors, customer, prices, quote, markup);
  const frame = document.createElement("iframe");
  frame.setAttribute("data-testid", "pdf-print-frame");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0;";
  document.body.appendChild(frame);
  const doc = frame.contentWindow!.document;
  doc.open();
  doc.write(html);
  doc.close();
  doc.title = customer ? `Deck-It Blueprint - ${customer}` : "Deck-It Blueprint";
  setTimeout(() => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 60000);
  }, 300);
}

// Opens the same blueprint in a new tab (for viewing or saving without the print dialog).
export function openBlueprint(plan: DeckPlan, customer?: string, prices?: Prices, quote: QuoteMode = "dealer", markup = 0) {
  const html = blueprintHtml(plan, colors, customer, prices, quote, markup);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
