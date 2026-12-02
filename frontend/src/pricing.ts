import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import type { MaterialItem } from "@/src/deck";
import { useSession } from "@/src/session";

export type Prices = Record<string, number>;

type ItemRef = Pick<MaterialItem, "name" | "spec">;

// Spec without the changing counts/waste/layout notes, e.g. "2x10 x 12' @ 16" OC · 12' x 10'" -> "2x10 x 12'".
const baseSpec = (spec: string) =>
  spec.replace(/\s*\([^)]*\)/g, "").replace(/\s*·\s*\d+ rows across [^·]*/g, "").replace(/\s*@\s*\d+" OC/g, "").replace(/\s*·\s*\d+'[^·]* x \d+'[^·]*/g, "").trim();

// Older price lists stored one price per line name + spec, e.g. "Joists|2x10 x 12'".
export const legacyPriceKey = (it: ItemRef) => `${it.name}|${baseSpec(it.spec)}`;

// The real product a material line is bought as, so the same board/box is priced once
// no matter which job it does (rim, ledger, stringer...). Lines that match no rule keep their own key.
// Composite lines as written in specs, e.g. "Trex Transcend ..." or "TimberTech Terrain & Terrain+ ...".
const LINE = "(?:(Trex|TimberTech) (.+?) )?";
// Product-key part for a brand line; Trex keys stay as before ("transcend", "transcend-lineage").
const T = (brand?: string, line?: string) =>
  brand && line ? `${brand === "Trex" ? "" : `${brand.toLowerCase()}-`}${line.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "")}|` : "";
const B = (brand?: string, line?: string) => (brand && line ? `${brand} ${line} ` : ""); // brand line part of a product label
const PRODUCTS: { re: RegExp; key: (m: RegExpMatchArray) => string; label: (m: RegExpMatchArray) => string }[] = [
  { re: /^(\d+x\d+) x (\d+)'$/, key: (m) => `lumber|${m[1]} x ${m[2]}'`, label: (m) => `${m[1]} x ${m[2]}' lumber` },
  { re: /^5\/4x6 wood(?: deck board)? x (\d+)'/, key: (m) => `wood-deck|${m[1]}`, label: (m) => `5/4x6 wood deck board x ${m[1]}'` },
  // Composite boards are priced per Trex line (Enhance / Select / Transcend) when one is chosen; colour doesn't change price.
  { re: new RegExp(`^${LINE}(?:Composite field|Grooved-edge composite) x (\\d+)'`), key: (m) => `comp-grooved|${T(m[1], m[2])}${m[3]}`, label: (m) => `${B(m[1], m[2])}Composite grooved-edge board x ${m[3]}'` },
  { re: new RegExp(`^${LINE}(?:Picture frame|Composite square-edge|Square-edge composite|Breaker board) x (\\d+)'`), key: (m) => `comp-square|${T(m[1], m[2])}${m[3]}`, label: (m) => `${B(m[1], m[2])}Composite square-edge board x ${m[3]}'` },
  { re: new RegExp(`^${LINE}Composite fascia x (\\d+)'`), key: (m) => `comp-fascia|${T(m[1], m[2])}${m[3]}`, label: (m) => `${B(m[1], m[2])}Composite fascia x ${m[3]}'` },
  { re: /^(?:2-1\/2" exterior|Exterior 2-1\/2")/, key: () => "screws|exterior-2.5", label: () => '2-1/2" exterior screws' },
  { re: /^(?:Composite 2-1\/2"|Square-edge face screws)/, key: () => "screws|composite", label: () => "Composite deck screws" },
  { re: /^(?:Grooved-edge clips|Hidden clips)/, key: () => "clips|hidden", label: () => "Hidden deck clips" },
  { re: /^(\d+x\d+) face-mount$/, key: (m) => `hanger|${m[1]}`, label: (m) => `${m[1]} face-mount joist hanger` },
  { re: /^2x2 x (\d+)"$/, key: (m) => `baluster|${m[1]}`, label: (m) => `2x2 baluster x ${m[1]}"` },
  { re: /80 lb bag$/, key: () => "concrete|80lb", label: () => "Concrete mix, 80 lb bag" },
  { re: /^36" x (.+) pre-assembled$/, key: (m) => `alu-section|${m[1]}`, label: (m) => `Aluminum rail section 36" x ${m[1]}` },
  { re: /^3\/8" x 5" SS$/, key: () => "lag|3/8x5ss", label: () => '3/8" x 5" SS lag screws' },
];

export function product(it: ItemRef): { key: string; label: string } {
  const s = baseSpec(it.spec);
  for (const p of PRODUCTS) {
    const m = s.match(p.re);
    if (m) return { key: p.key(m), label: p.label(m) };
  }
  return { key: legacyPriceKey(it), label: `${it.name} · ${s}` };
}

export const priceKey = (it: ItemRef) => product(it).key;

// Old per-line prices merged by product (highest wins, like the Pricing page), cached per price list.
const legacyByProduct = new WeakMap<Prices, Map<string, number>>();
function legacyProductPrices(prices: Prices) {
  let m = legacyByProduct.get(prices);
  if (!m) {
    m = new Map();
    for (const [k, v] of Object.entries(prices)) {
      const i = k.indexOf("|");
      if (i < 0 || !(v > 0)) continue;
      const pk = product({ name: k.slice(0, i), spec: k.slice(i + 1) }).key;
      if (pk !== k) m.set(pk, Math.max(m.get(pk) ?? 0, v));
    }
    legacyByProduct.set(prices, m);
  }
  return m;
}

// Composite boards priced before Trex lines existed: a line's board falls back to the old no-line price.
const unlined = (key: string) => key.replace(/^(comp-[a-z]+)\|[a-z-]+\|(?=\d+$)/, "$1|");

// Price saved under an older key for this product (merged per-line prices, or the no-line composite price).
export const fallbackPrice = (prices: Prices, key: string): number | undefined => {
  const old = legacyProductPrices(prices);
  return old.get(key) || prices[unlined(key)] || old.get(unlined(key)) || undefined;
};

// Price for a line: its product's price, or (until the Leader re-saves) an older saved price for it.
export const priceOf = (prices: Prices, it: ItemRef): number | undefined => {
  const key = priceKey(it);
  return prices[key] || fallbackPrice(prices, key) || prices[legacyPriceKey(it)] || undefined;
};

// Same products added up across every line, e.g. "2x8 x 16' lumber — 14 pcs", for ordering from the yard.
export type OrderLine = { key: string; label: string; qty: number; unit: string; usedFor: string[]; cost: number };
export function orderList(groups: { items: MaterialItem[] }[], prices: Prices = {}): OrderLine[] {
  const out = new Map<string, OrderLine>();
  for (const g of groups)
    for (const it of g.items) {
      const p = product(it);
      const k = `${p.key}#${it.unit}`;
      const line = out.get(k) ?? { key: k, label: p.label, qty: 0, unit: it.unit, usedFor: [], cost: 0 };
      line.qty += it.qty;
      line.cost += (priceOf(prices, it) ?? 0) * it.qty;
      const used = it.name.replace(/^(Top|Middle|Bottom) landing /, "Landing ");
      if (!line.usedFor.includes(used)) line.usedFor.push(used);
      out.set(k, line);
    }
  return [...out.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export type Markups = { dealer: number; customer: number }; // percent on top of material cost

export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Cost of a material list with the team's prices (only priced lines count toward the total).
export function planCost(groups: { items: MaterialItem[] }[], prices: Prices) {
  let total = 0;
  let priced = 0;
  let lines = 0;
  for (const g of groups)
    for (const it of g.items) {
      lines++;
      const p = priceOf(prices, it);
      if (p) {
        total += p * it.qty;
        priced++;
      }
    }
  return { total, priced, lines };
}

// The team's price list (Leader's own, or their Leader's). Reloads whenever the screen is focused.
export function useTeamPrices() {
  const { authFetch, full, status } = useSession();
  const [prices, setPrices] = useState<Prices>({});
  const [canEdit, setCanEdit] = useState(false);
  const [markups, setMarkups] = useState<Markups>({ dealer: 0, customer: 0 });
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    if (status !== "user" || !full) return setLoaded(true);
    try {
      const r = await authFetch("/api/team/prices");
      if (r.ok) {
        const d = await r.json();
        setPrices(d.prices ?? {});
        setCanEdit(!!d.can_edit);
        setMarkups({ dealer: Number(d.dealer_markup) || 0, customer: Number(d.customer_markup) || 0 });
      }
    } finally {
      setLoaded(true);
    }
  }, [authFetch, full, status]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { prices, setPrices, markups, setMarkups, canEdit, loaded, reload };
}
