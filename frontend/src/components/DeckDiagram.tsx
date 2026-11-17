import { useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import Svg, { Line, Polygon, Rect, Text as SvgText } from "react-native-svg";

import { DeckPlan } from "@/src/deck";
import { buildDrawing, Layer, legendEntries } from "@/src/diagram";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export function DeckDiagram({ plan }: { plan: DeckPlan }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { width: screenW } = useWindowDimensions();
  const [layer, setLayer] = useState<Layer>("framing");
  const { vbW, vbH, prims } = buildDrawing(plan, layer, colors);
  const svgW = Math.min(screenW, 600) - 36;
  const svgH = Math.min(svgW * (vbH / vbW), 520);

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
      </View>
      <View style={s.legend}>
        {legendEntries(plan, layer, colors).map((e) => (
          <View key={e.label} style={s.legendItem}>
            <View style={[s.swatch, { backgroundColor: e.swatch }, e.thin && s.swatchThin]} />
            <Text style={s.legendText}>{e.label}</Text>
          </View>
        ))}
      </View>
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
  canvas: { alignItems: "center", paddingVertical: 8, overflow: "hidden", backgroundColor: c.diagram },
  legend: { borderTopWidth: 2, borderColor: c.border, padding: 12, gap: 8, backgroundColor: c.diagram },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 16, height: 10 },
  swatchThin: { height: 3 },
  legendText: { fontFamily: fonts.mono, fontSize: 12, color: c.onDiagram },
}));
