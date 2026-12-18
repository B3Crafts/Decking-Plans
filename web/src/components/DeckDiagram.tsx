import { useMemo, useState } from "react";

import type { DeckPlan } from "@/src/deck";
import { buildDrawing, drawingToSvg, footingCoord, footingPoints, legendEntries, type Layer } from "@/src/diagram";
import { buildElevation, elevationLegend, viewTitle } from "@/src/elevation";
import { colors } from "@/src/theme";

const LABEL: Record<Layer, string> = { framing: "Framing", decking: "Decking", footing: "Footings", drainage: "Drainage" };

export function Svg({ svg, testId, maxH }: { svg: string; testId?: string; maxH?: number }) {
  return <div className="svg-box" style={maxH ? { maxHeight: maxH } : undefined} data-testid={testId} dangerouslySetInnerHTML={{ __html: svg }} />;
}

// Same drawings as the phone app and the PDF (shared diagram.ts / elevation.ts).
export function DeckDiagram({ plan, layers: only, initial = "framing", compact }: { plan: DeckPlan; layers?: Layer[]; initial?: Layer; compact?: boolean }) {
  const layers: Layer[] = only ?? ["framing", "decking", "footing", ...(plan.input.rainEscape ? (["drainage"] as Layer[]) : [])];
  const [picked, setLayer] = useState<Layer>(initial);
  const layer = layers.includes(picked) ? picked : layers[0];
  const top = useMemo(() => drawingToSvg(buildDrawing(plan, layer, colors)), [plan, layer]);
  const legend = legendEntries(plan, layer, colors);
  return (
    <div className="diagram" data-testid="deck-diagram">
      {layers.length > 1 && (
        <div className="seg diagram-tabs" role="tablist">
          {layers.map((l) => (
            <button key={l} role="tab" aria-selected={l === layer} className={l === layer ? "on" : ""} onClick={() => setLayer(l)} data-testid={`diagram-layer-${l}`}>
              {LABEL[l]}
            </button>
          ))}
        </div>
      )}
      <div className="sheet">
        <Svg svg={top} testId={`diagram-svg-${layer}`} maxH={compact ? 460 : 720} />
        <Legend items={legend} title={layer === "framing" && !compact ? "TOP-DOWN PLAN KEY" : undefined} />
      </div>
      {layer === "framing" && !compact && (
        <div className="elev-grid">
          {(["front", "side"] as const).map((v) => (
            <div className="sheet" key={v} data-testid={`elevation-${v}`}>
              <div className="sheet-title">{viewTitle(plan, v)}</div>
              <Svg svg={drawingToSvg(buildElevation(plan, v, colors))} maxH={360} />
            </div>
          ))}
          <div className="sheet elev-key" data-testid="elevation-legend">
            <Legend items={elevationLegend(plan, colors)} title="ELEVATION KEY" bordered />
          </div>
        </div>
      )}
      {layer === "footing" && !compact && <FootingTable plan={plan} />}
    </div>
  );
}

function Legend({ items, title, bordered }: { items: { swatch: string; label: string; thin?: boolean }[]; title?: string; bordered?: boolean }) {
  return (
    <div className="legend">
      {title && <div className="sheet-title">{title}</div>}
      <div className="legend-items">
        {items.map((e) => (
          <span key={e.label}>
            <i style={{ background: e.swatch, height: e.thin ? 3 : 10, outline: bordered ? "1px solid #0A0A0A" : undefined }} />
            {e.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function FootingTable({ plan }: { plan: DeckPlan }) {
  const i = plan.input;
  return (
    <div className="sheet" data-testid="footing-table">
      <div className="sheet-title">FOOTING LAYOUT</div>
      <p className="note">
        To post centers from the back-left corner{i.shape === "corner" ? (i.wingPos === "side-left" ? " of the side section" : " of the overall outline") : i.attached ? " at the house" : ""} (0,0). X runs left to right, Y runs out toward the front. Negative X is left of the corner.
      </p>
      <table className="table">
        <thead>
          <tr><th>#</th><th>Type</th><th className="r">X (from left)</th><th className="r">Y (from back)</th></tr>
        </thead>
        <tbody>
          {footingPoints(plan).map((f) => (
            <tr key={f.n} data-testid={`footing-row-${f.n}`}>
              <td><b>{f.n}</b></td>
              <td>{f.kind === "deck" ? "Deck" : "Landing"}</td>
              <td className="r mono">{footingCoord(f.x)}</td>
              <td className="r mono">{footingCoord(f.y)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
