import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { ftIn } from "@/src/deck";
import { buildSummary, planFromParams, saveParams } from "@/src/deck-params";
import type { QuoteMode } from "@/src/pdf";
import { money, orderList, planCost, priceOf } from "@/src/pricing";
import { DeckDiagram } from "../components/DeckDiagram";
import { Banner, Button, PageHeader, Segmented, TextField, Toast } from "../components/ui";
import { saveBuild, useTeamPrices } from "../lib/data";
import { openBlueprint, printBlueprint } from "../lib/print";
import { useSession } from "../lib/session";

export default function Blueprint() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const p = Object.fromEntries(sp.entries());
  const { full, needsPayment } = useSession();
  const guest = !full;
  const [buildId, setBuildId] = useState<string | undefined>(p.bid);
  const [customer, setCustomer] = useState(p.cn ?? "");
  const [nameDraft, setNameDraft] = useState(p.cn ?? "");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const key = sp.toString();
  const plan = useMemo(() => planFromParams(p, guest), [key, guest]); // eslint-disable-line react-hooks/exhaustive-deps
  const { prices, markups } = useTeamPrices();
  const hasPrices = !guest && Object.keys(prices).length > 0;
  const costAll = plan && hasPrices ? planCost(plan.groups, prices) : null;
  const cost = costAll && costAll.priced > 0 ? costAll : null;
  const [quote, setQuote] = useState<QuoteMode>("dealer");
  const [picked, setView] = useState<"job" | "order">("job");
  const view = quote === "supplier" ? "order" : picked;
  const showLines = hasPrices && quote !== "customer";
  const markupPct = quote === "dealer" ? markups.dealer : quote === "customer" ? markups.customer : 0;
  const quoteTotal = cost ? Math.round(cost.total * (1 + markupPct / 100) * 100) / 100 : 0;

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2600);
  };
  const onSave = async (name: string, asNew: boolean) => {
    if (!plan || saving || !name.trim()) return;
    setSaving(true);
    try {
      const saved = await saveBuild({ customer: name.trim(), summary: buildSummary(plan), params: saveParams(p, plan) }, asNew ? undefined : buildId);
      const updated = !asNew && !!buildId;
      setBuildId(saved.id);
      setCustomer(saved.customer);
      setSaveOpen(false);
      setSp({ ...p, bid: saved.id, cn: saved.customer }, { replace: true });
      flash(`${updated ? "Updated" : "Saved"} for ${saved.customer}`);
    } catch {
      flash("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const pdfArgs = () => [plan!, customer || undefined, cost ? prices : undefined, quote, markupPct] as const;
  const back = new URLSearchParams({ ...p, ...(buildId ? { bid: buildId, cn: customer } : {}) }).toString();

  if (!plan)
    return (
      <div className="page">
        <PageHeader title="Blueprint" />
        <div className="empty" data-testid="results-empty">Enter your deck measurements first. <Button small onClick={() => nav("/planner")}>Open planner</Button></div>
      </div>
    );

  return (
    <div className="page wide">
      <PageHeader
        title="Blueprint"
        kicker={customer ? `Customer · ${customer}` : "Top-down plan, elevations, footings and materials"}
        actions={
          <>
            <Button variant="ghost" small onClick={() => nav(`/colors?${back}`)} testId="back-to-colors-button">← Colors</Button>
            <Button variant="ghost" small onClick={() => nav(`/planner?${back}`)} testId="back-to-entry-button">Edit inputs</Button>
            {!guest && <Button variant="secondary" small onClick={() => openBlueprint(...pdfArgs())} testId="view-sheet-button">View sheet</Button>}
            {!guest && <Button variant="secondary" small onClick={() => printBlueprint(...pdfArgs())} testId="export-pdf-button">Export PDF</Button>}
            {!guest && <Button small onClick={() => (buildId && customer ? onSave(customer, false) : setSaveOpen(true))} testId="results-save-button">{saving ? "Saving…" : buildId ? "Save changes" : "Save build"}</Button>}
            {!guest && buildId && <Button variant="ghost" small onClick={() => { setNameDraft(customer); setSaveOpen(true); }} testId="save-as-button">Save as…</Button>}
          </>
        }
      />
      <div className="stats" data-testid="results-summary">
        <div><span>Size</span><strong data-testid="stat-size">{ftIn(plan.shape.totalW)} x {ftIn(plan.shape.totalD)}</strong></div>
        <div><span>Area</span><strong data-testid="stat-area">{plan.areaSqFt.toFixed(1)} sq ft</strong></div>
        <div><span>Joist span</span><strong data-testid="stat-span">{ftIn(plan.joistSpanIn)}</strong></div>
        <div><span>Joists</span><strong>{plan.joistSize} @ {plan.input.joistSpacing}&quot;</strong></div>
        {plan.stairs && <div><span>Stairs</span><strong>{plan.stairs.risers} risers</strong></div>}
      </div>
      <div className="bp-grid">
        <div className="bp-drawings">
          <DeckDiagram plan={plan} />
          {plan.warnings.length > 0 && <div className="warn-box" data-testid="results-warnings">{plan.warnings.map((w) => <p key={w}>{w}</p>)}</div>}
        </div>
        <div className="bp-materials">
          {guest ? (
            <Banner testId="material-list-locked" title="Material list locked" text="Full access unlocks the material list, saving builds, quotes and PDF export." action={needsPayment ? "Subscribe" : "See options"} onAction={() => nav(needsPayment ? "/subscribe" : "/account")} />
          ) : (
            <>
              {cost && (
                <div className="total-card" data-testid="materials-total">
                  <Segmented label="QUOTE TYPE" testId="quote-toggle" value={quote} onChange={setQuote} options={[{ label: "Dealer", value: "dealer" as QuoteMode }, { label: "Customer", value: "customer" as QuoteMode }, { label: "Supplier", value: "supplier" as QuoteMode }]} />
                  <p className="hint" data-testid="quote-note">{quote === "dealer" ? "Line prices and total, for the office." : quote === "customer" ? "Total only. Export PDF to give the customer a quote without line prices." : "Like boards combined into one line each, at cost with no markup."}</p>
                  {quote === "dealer" && markupPct > 0 && (
                    <>
                      <div className="line"><span>Material cost</span><span data-testid="materials-subtotal">{money(cost.total)}</span></div>
                      <div className="line"><span>Markup {markupPct}%</span><span data-testid="materials-markup">{money(quoteTotal - cost.total)}</span></div>
                    </>
                  )}
                  <div className="total-label">{quote === "dealer" ? (markupPct > 0 ? "Dealer total" : "Estimated material cost") : quote === "supplier" ? "Supplier total" : "Estimated total"}</div>
                  <div className="total-value mono" data-testid="materials-total-value">{money(quoteTotal)}</div>
                  {cost.priced < cost.lines && <p className={`hint${quote === "customer" ? " err" : ""}`} data-testid="materials-unpriced-note">{cost.lines - cost.priced} of {cost.lines} items have no price yet{quote === "customer" ? ", so this total is low. Add them in Pricing before sending." : ""}</p>}
                </div>
              )}
              {quote !== "supplier" && <Segmented label="MATERIAL LIST" testId="list-view-toggle" value={view} onChange={setView} options={[{ label: "By job", value: "job" as const }, { label: "Order list", value: "order" as const }]} />}
              {view === "order" ? (
                <div className="card" data-testid="order-list">
                  <header className="card-head"><h3>{quote === "supplier" ? "Supplier quote" : "Order list"}</h3><span className="muted">Qty</span></header>
                  {orderList(plan.groups, prices).map((o) => (
                    <div className="mat-row" key={o.key} data-testid={`order-${o.key}`}>
                      <div><strong>{o.label}</strong><small>For: {o.usedFor.join(", ")}</small></div>
                      <div className="r"><b className="qty">{o.qty}<em> {o.unit}</em></b>{showLines && o.cost > 0 && <small className="mono">{money(o.cost)}{quote === "supplier" && ` @ ${money(o.cost / o.qty)}`}</small>}</div>
                    </div>
                  ))}
                </div>
              ) : (
                plan.groups.map((g) => (
                  <div className="card" key={g.title} data-testid={`material-group-${g.title.toLowerCase()}`}>
                    <header className="card-head"><h3>{g.title.charAt(0) + g.title.slice(1).toLowerCase()}</h3><span className="muted">Qty</span></header>
                    {g.items.map((it) => {
                      const pr = priceOf(prices, it);
                      return (
                        <div className="mat-row" key={it.key} data-testid={`material-${it.key}`}>
                          <div><strong>{it.name}</strong><small>{it.spec}</small></div>
                          <div className="r"><b className="qty" data-testid={`material-${it.key}-qty`}>{it.qty}<em> {it.unit}</em></b>{showLines && !!pr && <small className="mono">{money(pr * it.qty)} @ {money(pr)}</small>}</div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </>
          )}
          <p className="hint">Estimates only. Spans assume #2 pressure-treated pine, 40 psf live load. Verify with local building codes before purchase.</p>
        </div>
      </div>
      {saveOpen && (
        <div className="modal-back" onClick={() => setSaveOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} data-testid="save-build-dialog">
            <h3>{buildId ? "Save build" : "Save this build"}</h3>
            <TextField label="Customer or job name" value={nameDraft} onChange={setNameDraft} maxLength={60} testId="save-build-name-input" />
            <div className="row gap end">
              <Button variant="ghost" onClick={() => setSaveOpen(false)}>Cancel</Button>
              {buildId && <Button variant="secondary" disabled={!nameDraft.trim()} onClick={() => onSave(nameDraft, false)} testId="save-build-update">Update</Button>}
              <Button disabled={!nameDraft.trim() || saving} onClick={() => onSave(nameDraft, !!buildId)} testId="save-build-confirm">{buildId ? "Save as new" : "Save"}</Button>
            </div>
          </div>
        </div>
      )}
      <Toast msg={toast} />
    </div>
  );
}
