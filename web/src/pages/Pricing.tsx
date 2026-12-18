import { useEffect, useMemo, useRef, useState } from "react";

import { planFromParams } from "@/src/deck-params";
import { fallbackPrice, legacyPriceKey, product } from "@/src/pricing";
import { Button, PageHeader, Toast } from "../components/ui";
import { api } from "../lib/api";
import { listBuilds, useTeamPrices } from "../lib/data";

type Row = { key: string; name: string; spec: string; unit: string; legacy: string[] };

// Same sample decks as the phone app's Pricing page, so every usual item can be priced before any build is saved.
const BASE = { spos: "center", sw: "48", at: "1", sh: "rect" };
const FEET = [6, 8, 10, 12, 14, 16, 18, 20];
const SAMPLES = ["2x8", "2x10", "2x12"].flatMap((js, j) =>
  FEET.flatMap((wf, a) =>
    FEET.map((df, b) => ({
      ...BASE, js, w: String(wf * 12), d: String(df * 12), h: String([24, 36, 60, 96, 120][(a + b + j) % 5]), sp: ["12", "16", "24"][(a + j) % 3],
      bt: (a + b) % 2 ? "composite" : "wood", dl: ["enhance", "select", "transcend", "lineage", "signature", "tt-terrain", "tt-premier", "tt-prime", "tt-reserve", "tt-legacy"][(a + b + j) % 10],
      rx: (a + b + j) % 4 === 0 ? "1" : "", rl: ["none", "wood", "aluminum"][(a + b + j) % 3], ft: b % 2 ? "diamond" : "concrete", ss: ["none", "front", "left"][(a + 2 * b) % 3],
    })),
  ),
);

export default function Pricing() {
  const { prices, setPrices, markups, setMarkups, canEdit, loaded } = useTeamPrices();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [mk, setMk] = useState({ dealer: "", customer: "" });
  const [builds, setBuilds] = useState<Record<string, string>[]>([]);
  const [query, setQuery] = useState("");
  const [unpricedOnly, setUnpricedOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    listBuilds().then((l) => setBuilds(l.map((b) => b.params))).catch(() => {});
  }, []);
  useEffect(() => setMk({ dealer: markups.dealer ? String(markups.dealer) : "", customer: markups.customer ? String(markups.customer) : "" }), [markups]);

  const groups = useMemo(() => {
    const out = new Map<string, Map<string, Row & { uses: Set<string> }>>();
    const where = new Map<string, string>();
    for (const p of [...builds, ...SAMPLES]) {
      planFromParams(p, false)?.groups.forEach((g) =>
        g.items.forEach((it) => {
          const { key, label } = product(it);
          const title = where.get(key) ?? g.title;
          where.set(key, title);
          const rows = out.get(title) ?? new Map();
          const row = rows.get(key) ?? { key, name: label, spec: "", unit: it.unit === "pcs" ? "each" : `per ${it.unit}`, legacy: [], uses: new Set<string>() };
          row.uses.add(it.name.replace(/^(Top|Middle|Bottom) landing /, "Landing "));
          const old = legacyPriceKey(it);
          if (old !== key && !row.legacy.includes(old)) row.legacy.push(old);
          rows.set(key, row);
          out.set(title, rows);
        }),
      );
    }
    return [...out.entries()].map(([title, rows]) => ({
      title,
      rows: [...rows.values()].map(({ uses, ...r }) => ({ ...r, spec: `Used for: ${[...uses].join(", ")}` })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    }));
  }, [builds]);

  const { start, conflicts } = useMemo(() => {
    const start: Record<string, number> = {};
    const conflicts = new Set<string>();
    const merged = new Set<string>();
    for (const g of groups)
      for (const r of g.rows) {
        r.legacy.forEach((k) => merged.add(k));
        if (prices[r.key]) {
          start[r.key] = prices[r.key];
          continue;
        }
        const olds = [...new Set(r.legacy.map((k) => prices[k]).filter((v) => v > 0))];
        if (olds.length) start[r.key] = Math.max(...olds);
        else {
          const fb = fallbackPrice(prices, r.key);
          if (fb) start[r.key] = fb;
        }
        if (olds.length > 1) conflicts.add(r.key);
      }
    for (const [k, v] of Object.entries(prices)) if (!merged.has(k) && !(k in start)) start[k] = v;
    return { start, conflicts };
  }, [groups, prices]);
  // Refill from saved prices when they (or the item list) change, but keep anything the user already typed.
  const touched = useRef<Set<string>>(new Set());
  useEffect(() => setDrafts((cur) => {
    const next: Record<string, string> = Object.fromEntries(Object.entries(start).map(([k, v]) => [k, v.toFixed(2)]));
    for (const k of touched.current) if (k in cur) next[k] = cur[k];
    return next;
  }), [start]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return groups
      .map((g) => ({ ...g, rows: g.rows.filter((r) => (!unpricedOnly || !start[r.key]) && words.every((w) => `${r.name} ${r.spec} ${g.title}`.toLowerCase().includes(w))) }))
      .filter((g) => g.rows.length);
  }, [groups, query, unpricedOnly, start]);
  const unpriced = groups.reduce((n, g) => n + g.rows.filter((r) => !start[r.key]).length, 0);
  const priced = Object.values(drafts).filter((v) => Number(v) > 0).length;
  const pct = (v: string) => Math.min(1000, Math.max(0, Math.round((Number(v) || 0) * 100) / 100));

  const save = async () => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(drafts)) {
      const n = Number(v.replace(/[$,\s]/g, ""));
      if (n > 0) out[k] = Math.round(n * 100) / 100;
    }
    setSaving(true);
    try {
      const d = await api<{ prices: Record<string, number>; dealer_markup: number; customer_markup: number }>("/api/team/prices", { method: "PUT", json: { prices: out, dealer_markup: pct(mk.dealer), customer_markup: pct(mk.customer) } });
      setPrices(d.prices ?? {});
      setMarkups({ dealer: Number(d.dealer_markup) || 0, customer: Number(d.customer_markup) || 0 });
      setToast("Prices saved");
    } catch {
      setToast("Could not save prices. Try again.");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2500);
    }
  };

  return (
    <div className="page">
      <PageHeader title="Pricing" kicker="One price per product. Your team's blueprints, quotes and PDFs use these." actions={canEdit && <Button onClick={save} disabled={saving} testId="pricing-save-button">{saving ? "Saving…" : `Save prices${priced ? ` (${priced})` : ""}`}</Button>} />
      {!loaded ? null : !canEdit && <div className="warn-box">Only the team Leader can change prices.</div>}
      <div className="toolbar">
        <input className="search" placeholder='Search, e.g. "2x10 12" or "screws"' value={query} onChange={(e) => setQuery(e.target.value)} data-testid="pricing-search-input" />
        <label className="switch"><input type="checkbox" checked={unpricedOnly} onChange={(e) => setUnpricedOnly(e.target.checked)} data-testid="pricing-unpriced-switch" /> Unpriced only ({unpriced})</label>
      </div>
      <section className="card" data-testid="pricing-markups">
        <header className="card-head"><h3>Markups</h3></header>
        <div className="card-body grid2">
          {(["dealer", "customer"] as const).map((k) => (
            <label className="text-field" key={k}>
              <span className="field-label">{k === "dealer" ? "Dealer markup %" : "Customer markup %"}</span>
              <input inputMode="decimal" disabled={!canEdit} value={mk[k]} onChange={(e) => setMk({ ...mk, [k]: e.target.value.replace(/[^0-9.]/g, "") })} data-testid={`markup-input-${k}`} placeholder="0" />
            </label>
          ))}
        </div>
      </section>
      {shown.length === 0 && <div className="empty" data-testid="pricing-search-empty">No items match.</div>}
      {shown.map((g) => (
        <section className="card" key={g.title} data-testid={`pricing-group-${g.title.toLowerCase()}`}>
          <header className="card-head"><h3>{g.title.charAt(0) + g.title.slice(1).toLowerCase()}</h3></header>
          {g.rows.map((r) => (
            <div className="price-row" key={r.key}>
              <div>
                <strong>{r.name}</strong>
                <small>{r.spec}</small>
                {conflicts.has(r.key) && <small className="err" data-testid={`price-check-${r.key}`}>Check price: these lines had different prices</small>}
              </div>
              <label className="money">
                <span>$</span>
                <input inputMode="decimal" disabled={!canEdit} value={drafts[r.key] ?? ""} placeholder="0.00" onChange={(e) => { touched.current.add(r.key); setDrafts({ ...drafts, [r.key]: e.target.value.replace(/[^0-9.]/g, "") }); }} data-testid={`price-input-${r.key}`} />
                <em>{r.unit}</em>
              </label>
            </div>
          ))}
        </section>
      ))}
      <Toast msg={toast} />
    </div>
  );
}
