import { useState } from "react";

import { Card, PageHeader, Segmented } from "../components/ui";

const MAX_RISER = 7.75, BOARD_W = 5.5, GAP = 0.1875, POST_W = 3.5, BAL_W = 1.5, BAL_GAP = 3.875;
const num = (v: string) => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
const fmt = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString();
const ftIn = (i: number) => { const ft = Math.floor(i / 12); const r = Math.round((i - ft * 12) * 4) / 4; return `${ft}' ${r}"`; };

function Num({ label, value, onChange, unit, testId }: { label: string; value: string; onChange: (v: string) => void; unit: string; testId: string }) {
  return (
    <label className="text-field">
      <span className="field-label">{label}</span>
      <div className="unit-input"><input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))} data-testid={testId} /><em>{unit}</em></div>
    </label>
  );
}
const Results = ({ rows, testId }: { rows: [string, string][]; testId: string }) => (
  <div className="calc-results" data-testid={testId}>{rows.map(([k, v]) => <div key={k}><span>{k}</span><strong className="mono">{v}</strong></div>)}</div>
);

export default function Calculators() {
  const [tab, setTab] = useState<"stairs" | "boards" | "concrete" | "railing">("stairs");
  const [rise, setRise] = useState("36"), [tread, setTread] = useState("11.25");
  const [bw, setBw] = useState("16"), [bd, setBd] = useState("12"), [stock, setStock] = useState(16);
  const [dia, setDia] = useState("12"), [deep, setDeep] = useState("42"), [count, setCount] = useState("9");
  const [len, setLen] = useState("40"), [runs, setRuns] = useState("3"), [spacing, setSpacing] = useState(6);

  const r = num(rise), t = num(tread), risers = r ? Math.ceil(r / MAX_RISER) : 0, riserH = risers ? r / risers : 0, treads = Math.max(risers - 1, 0), run = treads * t;
  const rows = num(bd) ? Math.ceil((num(bd) * 12) / (BOARD_W + GAP)) : 0, perRow = num(bw) ? Math.ceil(num(bw) / stock) : 0;
  const rad = num(dia) / 2, cuFt = ((Math.PI * rad * rad * num(deep)) / 1728) * Math.floor(num(count));
  const L = num(len), n = Math.max(Math.floor(num(runs)), L ? 1 : 0), perRun = n ? L / n : 0, spr = perRun ? Math.ceil(perRun / spacing) : 0, sections = spr * n;
  const clear = spr ? (perRun * 12) / spr - POST_W : 0, balPer = clear > 0 ? Math.ceil((clear - BAL_GAP) / (BAL_W + BAL_GAP)) : 0;

  return (
    <div className="page">
      <PageHeader title="Quick calculators" kicker="Fast numbers for the job site" />
      <Segmented testId="calc-tabs" value={tab} onChange={setTab} options={[{ label: "Stairs", value: "stairs" as const }, { label: "Deck boards", value: "boards" as const }, { label: "Footing concrete", value: "concrete" as const }, { label: "Railing", value: "railing" as const }]} />
      <div className="grid2 top">
        {tab === "stairs" && (
          <>
            <Card title="Inputs"><Num label="Total rise (deck to grade)" unit="in" value={rise} onChange={setRise} testId="calc-rise" /><Num label="Tread depth" unit="in" value={tread} onChange={setTread} testId="calc-tread" /></Card>
            <Card title="Results"><Results testId="calc-stairs-results" rows={[["Risers", String(risers)], ["Riser height", `${fmt(riserH, 2)}"`], ["Treads", String(treads)], ["Total run", ftIn(run)], ["Stringer length", ftIn(Math.sqrt(r * r + run * run))]]} /></Card>
          </>
        )}
        {tab === "boards" && (
          <>
            <Card title="Inputs"><Num label="Deck width (along boards)" unit="ft" value={bw} onChange={setBw} testId="calc-board-width" /><Num label="Deck depth" unit="ft" value={bd} onChange={setBd} testId="calc-board-depth" /><Segmented label="Board length" value={stock} onChange={setStock} options={[12, 16, 20].map((s) => ({ label: `${s}'`, value: s }))} testId="calc-stock" /></Card>
            <Card title="Results"><Results testId="calc-boards-results" rows={[["Rows", String(rows)], ["Boards per row", String(perRow)], ["Boards (+10% waste)", String(Math.ceil(rows * perRow * 1.1))], ["Area", `${fmt(num(bw) * num(bd))} sq ft`]]} /></Card>
          </>
        )}
        {tab === "concrete" && (
          <>
            <Card title="Inputs"><Num label="Hole / tube diameter" unit="in" value={dia} onChange={setDia} testId="calc-dia" /><Num label="Depth" unit="in" value={deep} onChange={setDeep} testId="calc-deep" /><Num label="Number of footings" unit="pcs" value={count} onChange={setCount} testId="calc-count" /></Card>
            <Card title="Results"><Results testId="calc-concrete-results" rows={[["Concrete", `${fmt(cuFt, 2)} cu ft`], ["Cubic yards", fmt(cuFt / 27, 2)], ["80 lb bags", String(Math.ceil(cuFt / 0.6))], ["60 lb bags", String(Math.ceil(cuFt / 0.45))]]} /></Card>
          </>
        )}
        {tab === "railing" && (
          <>
            <Card title="Inputs"><Num label="Total railing length" unit="ft" value={len} onChange={setLen} testId="calc-rail-length" /><Num label="Separate runs" unit="runs" value={runs} onChange={setRuns} testId="calc-rail-runs" /><Segmented label="Max post spacing" value={spacing} onChange={setSpacing} options={[{ label: "6 ft", value: 6 }, { label: "8 ft", value: 8 }]} testId="calc-rail-spacing" /></Card>
            <Card title="Results"><Results testId="calc-railing-results" rows={[["Posts", String(sections ? sections + n : 0)], ["Rail sections", String(sections)], ["Balusters (4\" rule)", String(balPer * sections)], ["Top + bottom rail", `${fmt(L * 2)} ft`]]} /></Card>
          </>
        )}
      </div>
    </div>
  );
}
