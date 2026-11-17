import { useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import Svg, { G, Line, Rect, Text as SvgText } from "react-native-svg";

import { BOARD_FACE_IN, DeckPlan, ftIn } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type Layer = "framing" | "decking";

export function DeckDiagram({ plan }: { plan: DeckPlan }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [layer, setLayer] = useState<Layer>("framing");
  const { widthIn: W, depthIn: D, attached, boardType } = plan.input;
  const boardWidth = BOARD_FACE_IN;

  // Drawing units are inches; pad around for dimension labels.
  const pad = Math.max(W, D) * 0.14;
  const vbW = W + pad * 2;
  const vbH = D + pad * 2 + (attached ? pad * 0.5 : 0);
  const top = pad + (attached ? pad * 0.5 : 0);
  const unit = Math.max(W, D) / 100; // relative stroke/text sizing
  const svgW = Math.min(screenW, 600) - 36;
  const svgH = Math.min(svgW * (vbH / vbW), 520);
  const postSz = plan.postSize === "6x6" ? 5.5 : 3.5;
  const drawPost = Math.max(postSz, unit * 2.4);

  const boardLines: number[] = [];
  for (let y = boardWidth + 0.125; y < D; y += boardWidth + 0.125) boardLines.push(y);

  return (
    <View style={s.wrap} testID="deck-diagram">
      <View style={s.layerRow}>
        {(["framing", "decking"] as Layer[]).map((l) => (
          <Pressable key={l} testID={`diagram-layer-${l}`} onPress={() => setLayer(l)} style={[s.layerBtn, l === "decking" && s.layerBtnBorder, layer === l && s.layerActive]}>
            <Text style={[s.layerText, layer === l && s.layerTextActive]}>{l.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.canvas}>
        <Svg width={svgW} height={svgH} viewBox={`0 0 ${vbW} ${vbH}`}>

          {attached && (
            <G>
              {Array.from({ length: Math.ceil((W + unit * 8) / (unit * 3)) }, (_, i) => {
                const x = pad - unit * 4 + i * unit * 3;
                const hgt = pad * 0.5 - unit;
                return <Line key={`h${i}`} x1={x} y1={top - unit} x2={x + hgt} y2={top - pad * 0.5} stroke={colors.onSurface} strokeWidth={unit * 0.5} />;
              })}
              <SvgText x={pad + W / 2} y={top - pad * 0.5 - unit * 1.5} fontSize={unit * 4} fontWeight="bold" fill={colors.onSurface} textAnchor="middle">HOUSE</SvgText>
            </G>
          )}

          <G x={pad} y={top}>
            <Rect x={0} y={0} width={W} height={D} fill={colors.surfaceSecondary} stroke={colors.onSurface} strokeWidth={unit * 0.8} />

            {layer === "decking" ? (
              plan.composite ? (
                <CompositeDecking plan={plan} unit={unit} />
              ) : (
                boardLines.map((y, i) => <Line key={`b${i}`} x1={0} y1={y} x2={W} y2={y} stroke={colors.muted} strokeWidth={unit * 0.25} />)
              )
            ) : (
              <G>
                {plan.joistXs.map((x, i) => (
                  <Line key={`j${i}`} x1={x} y1={0} x2={x} y2={D} stroke={colors.onSurface} strokeWidth={unit * 0.5} />
                ))}
                {plan.composite?.breakerXs.flatMap((bx, i) =>
                  [bx - 1.5, bx + plan.composite!.frameW + 1.5].map((x, k) => (
                    <Rect key={`bj${i}-${k}`} x={x - 1.5} y={0} width={3} height={D} fill={colors.brandSecondary} stroke={colors.onSurface} strokeWidth={unit * 0.2} />
                  )),
                )}
                {attached && <Rect x={0} y={-unit * 0.8} width={W} height={unit * 1.6} fill={colors.onSurface} />}
                {plan.beamYs.map((y, i) => (
                  <Rect key={`bm${i}`} x={-unit} y={y - unit * 1.2} width={W + unit * 2} height={unit * 2.4} fill={colors.brand} stroke={colors.onSurface} strokeWidth={unit * 0.3} />
                ))}
                {plan.beamYs.flatMap((y, bi) =>
                  plan.postXs.map((x, pi) => (
                    <Rect key={`p${bi}-${pi}`} x={x - drawPost / 2} y={y - drawPost / 2} width={drawPost} height={drawPost} fill={colors.onSurface} />
                  )),
                )}
              </G>
            )}

            {/* Railing: drawn on both layers */}
            {plan.rail?.runs.map((r, i) => (
              <Line key={`rl${i}`} x1={r.a.x} y1={r.a.y} x2={r.b.x} y2={r.b.y} stroke={colors.success} strokeWidth={unit * 0.9} strokeDasharray={`${unit * 2} ${unit}`} />
            ))}
            {plan.rail?.posts.map((pt, i) => (
              <Rect key={`rp${i}`} x={pt.x - unit * 1.3} y={pt.y - unit * 1.3} width={unit * 2.6} height={unit * 2.6} fill={colors.success} stroke={colors.onSurface} strokeWidth={unit * 0.3} />
            ))}

            {/* Dimensions */}
            <Line x1={0} y1={D + pad * 0.45} x2={W} y2={D + pad * 0.45} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <Line x1={0} y1={D + pad * 0.3} x2={0} y2={D + pad * 0.6} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <Line x1={W} y1={D + pad * 0.3} x2={W} y2={D + pad * 0.6} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <SvgText x={W / 2} y={D + pad * 0.85} fontSize={unit * 4.5} fontWeight="bold" fill={colors.onSurface} textAnchor="middle">{ftIn(W)}</SvgText>

            <Line x1={W + pad * 0.3} y1={0} x2={W + pad * 0.3} y2={D} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <Line x1={W + pad * 0.15} y1={0} x2={W + pad * 0.45} y2={0} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <Line x1={W + pad * 0.15} y1={D} x2={W + pad * 0.45} y2={D} stroke={colors.brand} strokeWidth={unit * 0.5} />
            <SvgText x={W + pad * 0.62} y={D / 2} fontSize={unit * 4.5} fontWeight="bold" fill={colors.onSurface} textAnchor="middle" transform={`rotate(90 ${W + pad * 0.62} ${D / 2})`}>{ftIn(D)}</SvgText>
          </G>
        </Svg>
      </View>
      <View style={s.legend}>
        {layer === "framing" ? (
          <>
            <LegendItem swatch={colors.onSurface} thin label={`JOIST ${plan.joistSize} @ ${plan.input.joistSpacing}" OC`} />
            <LegendItem swatch={colors.brand} label={`BEAM ${plan.beamSize}`} />
            <LegendItem swatch={colors.onSurface} label={`POST ${plan.postSize} (${plan.postXs.length * plan.beamYs.length})`} />
            {!!plan.composite?.breakerXs.length && <LegendItem swatch={colors.brandSecondary} label="DOUBLED JOIST AT BREAKER" />}
          </>
        ) : plan.composite ? (
          <>
            <LegendItem swatch={colors.brandTertiary} label="SQUARE-EDGE PICTURE FRAME" />
            {!!plan.composite.breakerXs.length && <LegendItem swatch={colors.brandPrimary} label={`SQUARE-EDGE BREAKER (${plan.composite.breakerXs.length})`} />}
            <LegendItem swatch={colors.muted} thin label={`${plan.boardRows} ROWS GROOVED COMPOSITE`} />
          </>
        ) : (
          <LegendItem swatch={colors.muted} thin label={`${plan.boardRows} ROWS OF ${boardType === "composite" ? "COMPOSITE" : "5/4x6 WOOD"} DECKING`} />
        )}
        {plan.rail && <LegendItem swatch={colors.success} label={`${plan.input.railing.toUpperCase()} RAILING · ${plan.rail.posts.length} POSTS`} />}
      </View>
    </View>
  );
}

function CompositeDecking({ plan, unit }: { plan: DeckPlan; unit: number }) {
  const { colors } = useTheme();
  const c = plan.composite!;
  const { widthIn: W, depthIn: D } = plan.input;
  const f = c.frameW;
  const stroke = { stroke: colors.onSurface, strokeWidth: unit * 0.3 };
  const rowYs: number[] = [];
  for (let i = 1; i < c.rows; i++) rowYs.push(c.fieldTop + (i * (c.fieldBottom - c.fieldTop)) / c.rows);
  return (
    <G>
      {/* Picture frame: front, left, right (+ back when freestanding) */}
      <Rect x={0} y={D - f} width={W} height={f} fill={colors.brandTertiary} {...stroke} />
      <Rect x={0} y={c.backFrame ? f : 0} width={f} height={D - f - (c.backFrame ? f : 0)} fill={colors.brandTertiary} {...stroke} />
      <Rect x={W - f} y={c.backFrame ? f : 0} width={f} height={D - f - (c.backFrame ? f : 0)} fill={colors.brandTertiary} {...stroke} />
      {c.backFrame && <Rect x={0} y={0} width={W} height={f} fill={colors.brandTertiary} {...stroke} />}
      {c.breakerXs.map((x, i) => (
        <Rect key={`br${i}`} x={x} y={c.fieldTop} width={f} height={c.fieldBottom - c.fieldTop} fill={colors.brandPrimary} {...stroke} />
      ))}
      {c.segments.flatMap((s, si) =>
        rowYs.map((y, i) => <Line key={`r${si}-${i}`} x1={s.x0} y1={y} x2={s.x1} y2={y} stroke={colors.muted} strokeWidth={unit * 0.25} />),
      )}
    </G>
  );
}

function LegendItem({ swatch, label, thin }: { swatch: string; label: string; thin?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.legendItem}>
      <View style={[s.swatch, { backgroundColor: swatch }, thin && s.swatchThin]} />
      <Text style={s.legendText}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginHorizontal: 16, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  layerRow: { flexDirection: "row", borderBottomWidth: 2, borderColor: c.border },
  layerBtn: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center" },
  layerBtnBorder: { borderLeftWidth: 2, borderColor: c.border },
  layerActive: { backgroundColor: c.surfaceInverse },
  layerText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", letterSpacing: 1, color: c.onSurface },
  layerTextActive: { color: c.brand },
  canvas: { alignItems: "center", paddingVertical: 8, overflow: "hidden" },
  legend: { borderTopWidth: 2, borderColor: c.border, padding: 12, gap: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 16, height: 10 },
  swatchThin: { height: 3 },
  legendText: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurface },
}));
