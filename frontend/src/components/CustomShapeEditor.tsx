import { ComponentRef, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";

import { DimInput } from "@/src/components/ui";
import { ftIn } from "@/src/deck";
import { sideHeadings, tracePoints, TURNS, type CustomSide, type Turn } from "@/src/custom-shape";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export type EditSide = { ft: string; in: string; turn: Turn; house: boolean };
const toIn = (ft: string, inch: string) => (Number(ft) || 0) * 12 + (Number(inch) || 0);
export const toCustom = (sides: EditSide[]): CustomSide[] => sides.map((s) => ({ len: toIn(s.ft, s.in), turn: s.turn, house: s.house }));
export const fromCustom = (sides: CustomSide[]): EditSide[] =>
  sides.map((s) => ({ ft: String(Math.floor(s.len / 12)), in: String(Math.round((s.len % 12) * 100) / 100), turn: s.turn, house: s.house }));

type Props = { sides: EditSide[]; onChange: (s: EditSide[]) => void; error: string | null; attached: boolean };

// Side-by-side entry of a custom outline with a live sketch; side 1 starts at the dot heading right.
export function CustomShapeEditor({ sides, onChange, error, attached }: Props) {
  const s = useStyles();
  const custom = toCustom(sides);
  const feetRefs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const [active, setActive] = useState<number | null>(null);
  // Tapping a side in the sketch jumps to (and focuses) that side's length box.
  const pick = (k: number) => {
    setActive(k);
    feetRefs.current[k]?.focus();
  };
  const heads = sideHeadings(custom);
  // A side that turns into a 45° side can't stay a house wall (its House chip is hidden).
  const update = (next: EditSide[]) => {
    const hs = sideHeadings(toCustom(next));
    onChange(next.map((x, j) => (x.house && hs[j] % 2 === 1 ? { ...x, house: false } : x)));
  };
  const set = (k: number, patch: Partial<EditSide>) => update(sides.map((x, j) => (j === k ? { ...x, ...patch } : x)));
  return (
    <View testID="custom-shape-editor">
      <Text style={s.hint}>
        Walk around the deck: side 1 starts at the dot heading right. Enter each side&apos;s length (or tap a side in the sketch to jump to it) and the turn to the next side, and tap House on the sides that sit
        against the house. The last side must end back at the dot.
      </Text>
      <Sketch sides={custom} active={active} onPick={pick} />
      {sides.map((side, k) => {
        const angled = heads[k] % 2 === 1;
        const last = k === sides.length - 1;
        return (
          <View key={k} style={s.side} testID={`custom-side-${k + 1}`}>
            <View style={s.sideHead}>
              <Text style={s.sideTitle}>
                Side {k + 1}
                {angled ? " · 45°" : ""}
              </Text>
              {attached && !angled && (
                <Pressable testID={`custom-side-${k + 1}-house`} onPress={() => set(k, { house: !side.house })} style={({ pressed }) => [s.chip, side.house && s.chipOn, pressed && s.pressed]} hitSlop={4}>
                  <Text style={[s.chipText, side.house && s.chipTextOn]}>House</Text>
                </Pressable>
              )}
              {sides.length > 3 && (
                <Pressable testID={`custom-side-${k + 1}-remove`} onPress={() => update(sides.filter((_, j) => j !== k))} style={({ pressed }) => [s.chip, pressed && s.pressed]} hitSlop={4} accessibilityLabel={`Remove side ${k + 1}`}>
                  <Text style={s.chipText}>Remove</Text>
                </Pressable>
              )}
            </View>
            <DimInput
              feetRef={(r) => {
                feetRefs.current[k] = r;
              }}
              testID={`custom-side-${k + 1}-len`}
              label="Length" feet={side.ft} inches={side.in} onFeet={(v) => set(k, { ft: v })} onInches={(v) => set(k, { in: v })} error={!!error && toIn(side.ft, side.in) < 12} />
            {!last && (
              <View style={s.turns}>
                <Text style={s.turnLabel}>Then turn</Text>
                <View style={s.turnRow}>
                  {TURNS.map((t) => (
                    <Pressable key={t.value} testID={`custom-side-${k + 1}-turn-${t.value}`} onPress={() => set(k, { turn: t.value })} style={({ pressed }) => [s.chip, side.turn === t.value && s.chipOn, pressed && s.pressed]} hitSlop={2}>
                      <Text style={[s.chipText, side.turn === t.value && s.chipTextOn]}>{t.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        );
      })}
      <Pressable
        testID="custom-add-side"
        onPress={() => onChange([...sides, { ft: "4", in: "0", turn: "R90", house: false }])}
        style={({ pressed }) => [s.add, pressed && s.pressed]}
        accessibilityRole="button"
      >
        <Text style={s.addText}>+ Add side</Text>
      </Pressable>
      {!!error && (
        <Text style={s.error} testID="custom-shape-error">
          {error}
        </Text>
      )}
    </View>
  );
}

const SKETCH_H = 220;

function Sketch({ sides, active, onPick }: { sides: CustomSide[]; active: number | null; onPick: (k: number) => void }) {
  const s = useStyles();
  const { colors: c } = useTheme();
  const pts = tracePoints(sides);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 48);
  const pad = span * 0.3; // room for "n · length" labels
  const u = span / 100;
  const [vx, vy, vw, vh] = [x0 - pad, y0 - pad, Math.max(...xs) - x0 + pad * 2, Math.max(...ys) - y0 + pad * 2];
  const vb = `${vx} ${vy} ${vw} ${vh}`;
  const [boxW, setBoxW] = useState(0);
  const boxRef = useRef<ComponentRef<typeof View>>(null);
  // Taps are resolved here (nearest side within reach) instead of on SVG shapes, which warn on web.
  const tap = (lx: number, ly: number) => {
    const k = Math.min(boxW / vw, SKETCH_H / vh);
    const px = vx + (lx - (boxW - vw * k) / 2) / k;
    const py = vy + (ly - (SKETCH_H - vh * k) / 2) / k;
    let best = -1;
    let bestD = u * 14;
    sides.forEach((_, i) => {
      const [a, b] = [pts[i], pts[i + 1]];
      const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((px - a.x) * (b.x - a.x) + (py - a.y) * (b.y - a.y)) / L2));
      const d = Math.hypot(a.x + (b.x - a.x) * t - px, a.y + (b.y - a.y) * t - py);
      if (d < bestD) [best, bestD] = [i, d];
    });
    if (best >= 0) onPick(best);
  };
  const end = pts[pts.length - 1];
  const open = Math.hypot(end.x, end.y) > 1;
  // (dy, -dx) points outside a clockwise walk; flip it when the outline was walked the other way.
  const area = pts.reduce((a, p, k) => (k ? a + pts[k - 1].x * p.y - p.x * pts[k - 1].y : a), 0);
  const side = area < 0 ? -1 : 1;
  return (
    <Pressable
      ref={boxRef}
      style={s.sketch}
      testID="custom-sketch"
      onLayout={(ev) => setBoxW(ev.nativeEvent.layout.width)}
      // Page coordinates minus the box's window position: locationX/Y can be relative to an inner SVG node on web.
      onPress={(ev) => {
        const { pageX, pageY } = ev.nativeEvent;
        boxRef.current?.measureInWindow((bx, by) => tap(pageX - bx, pageY - by));
      }} accessibilityLabel="Outline sketch: tap a side to edit it">
      <Svg width="100%" height={SKETCH_H} viewBox={vb} pointerEvents="none">
        <Polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill={open ? "none" : c.diagramFrame} stroke={c.onDiagram} strokeWidth={u * 0.8} />
        {sides.map((sd, k) =>
          sd.house ? <Line key={`h${k}`} x1={pts[k].x} y1={pts[k].y} x2={pts[k + 1].x} y2={pts[k + 1].y} stroke={c.brand} strokeWidth={u * 3} /> : null,
        )}
        {active !== null && active < sides.length && (
          <Line x1={pts[active].x} y1={pts[active].y} x2={pts[active + 1].x} y2={pts[active + 1].y} stroke={c.info} strokeWidth={u * 2.2} strokeLinecap="round" />
        )}
        {open && <Line x1={end.x} y1={end.y} x2={0} y2={0} stroke={c.error} strokeWidth={u * 0.8} strokeDasharray={`${u * 3} ${u * 2}`} />}
        <Circle cx={0} cy={0} r={u * 2.2} fill={c.brand} />
        {sides.map((_, k) => {
          const a = pts[k];
          const b = pts[k + 1];
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          // "n · length" sits just outside the outline; beside up/down sides it moves out by half its width.
          const label = `${k + 1} · ${ftIn(sides[k].len)}`;
          const fs = u * 7.5;
          const ox = ((b.y - a.y) / len) * side;
          const oy = (-(b.x - a.x) / len) * side;
          const off = u * 5 + Math.abs(ox) * label.length * fs * 0.28;
          return (
            <SvgText key={k} testID={`custom-sketch-label-${k + 1}`} x={(a.x + b.x) / 2 + ox * off} y={(a.y + b.y) / 2 + oy * off + fs * 0.35} fontSize={fs} fill={c.onDiagram} textAnchor="middle" fontFamily={fonts.textBold}>
              {label}
            </SvgText>
          );
        })}
      </Svg>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  hint: { fontFamily: fonts.text, fontSize: 13, lineHeight: 18, color: c.muted, paddingHorizontal: 16, paddingTop: 12 },
  sketch: { marginHorizontal: 16, marginTop: 12, borderRadius: 12, backgroundColor: c.surfaceSecondary, overflow: "hidden" },
  side: { borderTopWidth: 1, borderColor: c.divider, marginTop: 12, paddingTop: 4 },
  sideHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  sideTitle: { flex: 1, fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  turns: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
  turnLabel: { fontFamily: fonts.text, fontSize: 13, color: c.muted },
  turnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface },
  chipTextOn: { color: c.onBrandPrimary },
  pressed: { opacity: 0.7 },
  add: { margin: 16, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: c.brand, alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: fonts.textBold, fontSize: 15, color: c.brand },
  error: { fontFamily: fonts.text, fontSize: 13, color: c.error, paddingHorizontal: 16, paddingBottom: 12 },
}));
