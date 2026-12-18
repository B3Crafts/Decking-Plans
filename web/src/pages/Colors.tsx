import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { planFromParams } from "@/src/deck-params";
import { BRANDS, DEFAULT_LINE, TREX_LINES, WOOD_TONES, type Swatch, type TrexLine } from "@/src/trex";
import { DeckDiagram } from "../components/DeckDiagram";
import { Button, PageHeader } from "../components/ui";
import { useSession } from "../lib/session";

// Between the planner and the blueprint: Trex / TimberTech line + board and border colours, or a wood tone.
export default function Colors() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const p = Object.fromEntries(sp.entries());
  const { full } = useSession();
  const composite = p.bt === "composite";
  const startLine = TREX_LINES.find((l) => l.id === p.dl) ?? TREX_LINES.find((l) => l.id === DEFAULT_LINE)!;
  const [line, setLine] = useState<TrexLine>(startLine.id);
  const list = TREX_LINES.find((l) => l.id === line)!.colors;
  const has = (id?: string) => !!id && list.some((c) => c.id === id);
  const [field, setField] = useState(composite && has(p.dc) ? p.dc : list[0].id);
  const [frame, setFrame] = useState(composite && has(p.fc) ? p.fc : list[Math.min(list.length - 1, 2)].id);
  const [tone, setTone] = useState(!composite && WOOD_TONES.some((t) => t.id === p.dc) ? p.dc : WOOD_TONES[0].id);
  const pickLine = (l: TrexLine) => {
    const next = TREX_LINES.find((x) => x.id === l)!.colors;
    const keep = (id: string, fb: number) => (next.some((c) => c.id === id) ? id : next[Math.min(next.length - 1, fb)].id);
    setLine(l);
    setField((f) => keep(f, 0));
    setFrame((f) => keep(f, 2));
  };
  const finish = composite ? { dl: line, dc: field, fc: frame } : { dl: "", dc: tone, fc: "" };
  const params = { ...p, ...finish };
  const key = JSON.stringify(params);
  const plan = useMemo(() => planFromParams(params, !full), [key, full]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = new URLSearchParams(params as Record<string, string>).toString();

  return (
    <div className="split">
      <div className="split-form">
        <PageHeader title={composite ? "Decking colors" : "Wood tone"} kicker={composite ? "Pick a brand line, board color and border color" : "Pick a stain or finish for the preview"}
          actions={<Button variant="ghost" small onClick={() => nav(`/planner?${q}`)} testId="colors-back-button">← Back to planner</Button>} />
        {composite ? (
          <>
            <div className="card card-body">
              {BRANDS.map((b) => (
                <div key={b} className="field" data-testid={`brand-${b.toLowerCase()}-lines`}>
                  <div className="field-label">{b.toUpperCase()}</div>
                  <div className="chips">
                    {TREX_LINES.filter((l) => l.brand === b).map((l) => (
                      <button key={l.id} className={`chip${line === l.id ? " on" : ""}`} onClick={() => pickLine(l.id)} data-testid={`trex-line-${l.id}`}>{l.label}</button>
                    ))}
                  </div>
                </div>
              ))}
              <p className="hint" data-testid="trex-line-note">{TREX_LINES.find((l) => l.id === line)!.note}. Priced separately on the Pricing page.</p>
            </div>
            <Swatches title="DECK BOARDS" testId="field-colors" list={list} value={field} onPick={setField} />
            <Swatches title="BORDER (PICTURE FRAME, BREAKERS & STAIRS)" testId="frame-colors" list={list} value={frame} onPick={setFrame} />
          </>
        ) : (
          <Swatches title="WOOD TONE" testId="wood-tones" list={WOOD_TONES} value={tone} onPick={setTone} />
        )}
        <p className="hint">Colors are close approximations for planning. Check real board samples before ordering.</p>
        <div className="sticky-actions">
          <Button onClick={() => nav(`/blueprint?${q}`)} testId="colors-generate-button">Generate blueprint →</Button>
        </div>
      </div>
      <aside className="split-preview">
        <div className="preview-head"><h3>Decking preview</h3></div>
        {plan ? <DeckDiagram key={JSON.stringify(finish)} plan={plan} layers={["decking"]} initial="decking" compact /> : <div className="empty">Go back and finish the deck measurements first.</div>}
      </aside>
    </div>
  );
}

function Swatches({ title, list, value, onPick, testId }: { title: string; list: Swatch[]; value: string; onPick: (id: string) => void; testId: string }) {
  const picked = list.find((c) => c.id === value);
  return (
    <div className="card card-body" data-testid={testId}>
      <div className="field-label">{title}{picked && <span className="picked"> · {picked.name}</span>}</div>
      <div className="swatches">
        {list.map((c) => (
          <button key={c.id} className={`swatch${c.id === value ? " on" : ""}`} onClick={() => onPick(c.id)} title={c.name} data-testid={`${testId}-${c.id}`}>
            <span className="dot" style={{ background: c.hex }}>{c.id === value ? "✓" : ""}</span>
            <span className="name">{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
