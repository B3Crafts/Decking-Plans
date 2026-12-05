import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Line, Polygon, Rect, Text as SvgText } from "react-native-svg";

import { DeckPlan } from "@/src/deck";
import { buildDrawing, footingCoord, footingPoints, Layer, legendEntries, Prim } from "@/src/diagram";
import { buildElevation, elevationLegend, viewTitle, View as ElevView } from "@/src/elevation";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export function DeckDiagram({ plan, initialLayer = "framing", layers: only }: { plan: DeckPlan; initialLayer?: Layer; layers?: Layer[] }) {
  const layers: Layer[] = only ?? ["framing", "decking", "footing", ...(plan.input.rainEscape ? (["drainage"] as Layer[]) : [])];
  const s = useStyles();
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [layer, setLayer] = useState<Layer>(initialLayer);
  const { vbW, vbH, prims } = buildDrawing(plan, layer, colors);
  const svgW = Math.min(screenW, 600) - 36;
  const svgH = Math.min(svgW * (vbH / vbW), 520);

  return (
    <View style={s.wrap} testID="deck-diagram">
      {layers.length > 1 && (
        <View style={s.layerRow}>
          {layers.map((l) => (
            <Pressable key={l} testID={`diagram-layer-${l}`} onPress={() => setLayer(l)} style={[s.layerBtn, layer === l && s.layerActive]}>
              <Text style={[s.layerText, layer === l && s.layerTextActive]}>{l === "footing" ? "Footings" : l.charAt(0).toUpperCase() + l.slice(1)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={s.canvas}>
        <Drawing vbW={vbW} vbH={vbH} prims={prims} width={svgW} height={svgH} />
      </View>
      {layer === "framing" &&
        (["front", "side"] as ElevView[]).map((v) => {
          const d = buildElevation(plan, v, colors);
          return (
            <View key={v} style={s.canvas} testID={`elevation-${v}`}>
              <Text style={s.elevTitle}>{viewTitle(plan, v)}</Text>
              <Drawing {...d} width={svgW} height={Math.min(svgW * (d.vbH / d.vbW), 420)} />
            </View>
          );
        })}
      {layer === "framing" && (
        <View style={s.legend} testID="elevation-legend">
          <Text style={[s.elevTitle, s.keyTitle]}>ELEVATION KEY</Text>
          {elevationLegend(plan, colors).map((e) => (
            <View key={e.label} style={s.legendItem}>
              <View style={[s.swatch, { backgroundColor: e.swatch }, s.swatchBorder]} />
              <Text style={s.legendText}>{e.label}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={s.legend}>
        {layer === "framing" && <Text style={[s.elevTitle, s.keyTitle]}>TOP-DOWN PLAN KEY</Text>}
        {legendEntries(plan, layer, colors).map((e) => (
          <View key={e.label} style={s.legendItem}>
            <View style={[s.swatch, { backgroundColor: e.swatch }, e.thin && s.swatchThin]} />
            <Text style={s.legendText}>{e.label}</Text>
          </View>
        ))}
      </View>
      {layer === "footing" && <FootingTable plan={plan} attached={plan.input.attached} />}
    </View>
  );
}

function Drawing({ vbW, vbH, prims, width, height }: { vbW: number; vbH: number; prims: Prim[]; width: number; height: number }) {
  return (
        <Svg width={width} height={height} viewBox={`0 0 ${vbW} ${vbH}`}>
          {prims.map((p, i) => {
            switch (p.t) {
              case "line":
                return <Line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={p.stroke} strokeWidth={p.w} strokeDasharray={p.dash} />;
              case "rect":
                return <Rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} fill={p.fill} stroke={p.stroke} strokeWidth={p.sw} />;
              case "poly":
                return <Polygon key={i} points={p.pts.map((q) => `${q.x},${q.y}`).join(" ")} fill={p.fill} stroke={p.stroke} strokeWidth={p.sw} />;
              case "text":
                return (
                  <SvgText key={i} x={p.x} y={p.y} fontSize={p.size} fontWeight="bold" fill={p.fill} textAnchor="middle" transform={p.rotate ? `rotate(${p.rotate} ${p.x} ${p.y})` : undefined}>
                    {p.text}
                  </SvgText>
                );
            }
          })}
        </Svg>
  );
}

// Post-center measurements from the 0,0 corner, matching the numbers on the drawing.
function FootingTable({ plan, attached }: { plan: DeckPlan; attached: boolean }) {
  const s = useStyles();
  return (
    <View style={s.table} testID="footing-table">
      <Text style={s.note}>
        To post centers from the back-left corner{plan.input.shape === "corner" ? (plan.input.wingPos === "side-left" ? " of the side section" : " of the overall outline, where the side section's back edge and the main deck's left edge lines meet") : attached ? " at the house" : ""} (0,0). X runs left to right, Y runs out toward the front. Negative X is left of the corner.
      </Text>
      <View style={[s.row, s.headRow]}>
        <Text style={[s.cell, s.num, s.head]}>#</Text>
        <Text style={[s.cell, s.head]}>Type</Text>
        <Text style={[s.cell, s.head, s.right]}>X</Text>
        <Text style={[s.cell, s.head, s.right]}>Y</Text>
      </View>
      {footingPoints(plan).map((f) => (
        <View key={f.n} style={s.row} testID={`footing-row-${f.n}`}>
          <Text style={[s.cell, s.num, s.bold]}>{f.n}</Text>
          <Text style={s.cell}>{f.kind === "deck" ? "Deck" : "Landing"}</Text>
          <Text style={[s.cell, s.right, s.bold]}>{footingCoord(f.x)}</Text>
          <Text style={[s.cell, s.right, s.bold]}>{footingCoord(f.y)}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginHorizontal: 16, borderRadius: 20, overflow: "hidden", backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  layerRow: { flexDirection: "row", margin: 12, marginBottom: 0, padding: 2, gap: 2, borderRadius: 9, backgroundColor: c.surfaceTertiary },
  layerBtn: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 7 },
  layerActive: { backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.1, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  layerText: { fontFamily: fonts.text, fontSize: 13, color: c.muted },
  layerTextActive: { fontFamily: fonts.textBold, color: c.onSurface },
  canvas: { alignItems: "center", paddingVertical: 8, overflow: "hidden", backgroundColor: c.diagram },
  legend: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 16, gap: 8, backgroundColor: c.diagram },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 16, height: 10, borderRadius: 2 },
  swatchThin: { height: 3 },
  swatchBorder: { borderWidth: StyleSheet.hairlineWidth, borderColor: c.onDiagram },
  table: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 16, paddingTop: 12, backgroundColor: c.diagram },
  note: { fontFamily: fonts.text, fontSize: 12, color: c.onDiagram, lineHeight: 17, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 36, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  headRow: { minHeight: 32 },
  cell: { flex: 1, fontFamily: fonts.text, fontSize: 14, color: c.onDiagram },
  num: { flexGrow: 0, flexShrink: 0, flexBasis: 40, width: 40 },
  head: { fontFamily: fonts.textBold, fontSize: 12, color: c.diagramMuted, letterSpacing: 1 },
  right: { textAlign: "right" },
  bold: { fontFamily: fonts.textBold },
  elevTitle: { alignSelf: "flex-start", marginLeft: 18, marginTop: 8, fontFamily: fonts.textBold, fontSize: 12, letterSpacing: 1, color: c.diagramMuted },
  keyTitle: { marginLeft: 0, marginTop: 0 },
  legendText: { fontFamily: fonts.text, fontSize: 12, color: c.onDiagram },
}));
