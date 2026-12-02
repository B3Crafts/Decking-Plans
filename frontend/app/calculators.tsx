import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { BackButton } from "@/src/components/BackButton";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type CalcKey = "stairs" | "boards" | "concrete" | "railing";
const TABS: { key: CalcKey; label: string }[] = [
  { key: "stairs", label: "Stairs" },
  { key: "boards", label: "Deck boards" },
  { key: "concrete", label: "Footing concrete" },
  { key: "railing", label: "Railing" },
];
const MAX_RISER = 7.75; // IRC max riser height (in)
const BOARD_W = 5.5; // composite / 5/4x6 face width (in)
const GAP = 0.1875; // 3/16" board gap
const STOCK = [12, 16, 20];

const num = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const fmt = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString();
const ftIn = (inches: number) => {
  const ft = Math.floor(inches / 12);
  const inch = Math.round((inches - ft * 12) * 4) / 4;
  return inch >= 12 ? `${ft + 1}' 0"` : `${ft}' ${inch}"`;
};

export default function CalculatorsScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<CalcKey>("stairs");
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          <BackButton testID="calc-back-button" onPress={back} />
        </TopBar>
        <ScreenTitle testID="calc-title">QUICK CALCULATORS</ScreenTitle>
      </View>
      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <View style={s.tabs} testID="calc-tabs">
          {TABS.map((t) => (
            <Pressable key={t.key} testID={`calc-tab-${t.key}`} onPress={() => setTab(t.key)} style={({ pressed }) => [s.chip, tab === t.key && s.chipOn, pressed && s.pressed]} accessibilityRole="button" accessibilityState={{ selected: tab === t.key }}>
              <Text style={[s.chipText, tab === t.key && s.chipTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
        {tab === "stairs" && <StairsCalc />}
        {tab === "boards" && <BoardsCalc />}
        {tab === "concrete" && <ConcreteCalc />}
        {tab === "railing" && <RailingCalc />}
      </KeyboardAwareScrollView>
    </View>
  );
}

function Field({ label, value, onChange, unit, testID }: { label: string; value: string; onChange: (v: string) => void; unit: string; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={s.inputRow}>
        <TextInput testID={testID} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.muted} style={s.input} returnKeyType="done" />
        <Text style={s.unit}>{unit}</Text>
      </View>
    </View>
  );
}

function Results({ rows, testID, note }: { rows: [string, string][]; testID: string; note?: string }) {
  const s = useStyles();
  return (
    <View style={s.card} testID={testID}>
      {rows.map(([k, v], i) => (
        <View key={k} style={[s.resRow, i > 0 && s.resBorder]}>
          <Text style={s.resKey}>{k}</Text>
          <Text style={s.resVal}>{v}</Text>
        </View>
      ))}
      {!!note && <Text style={s.note}>{note}</Text>}
    </View>
  );
}

function StairsCalc() {
  const [rise, setRise] = useState("36");
  const [tread, setTread] = useState("11.25");
  const r = num(rise);
  const t = num(tread);
  const risers = r ? Math.ceil(r / MAX_RISER) : 0;
  const riserH = risers ? r / risers : 0;
  const treads = Math.max(risers - 1, 0);
  const run = treads * t;
  const stringer = Math.sqrt(r * r + run * run);
  return (
    <>
      <Field label="TOTAL RISE (DECK SURFACE TO GRADE)" value={rise} onChange={setRise} unit="in" testID="calc-stairs-rise" />
      <Field label="TREAD DEPTH" value={tread} onChange={setTread} unit="in" testID="calc-stairs-tread" />
      <Results
        testID="calc-stairs-results"
        rows={[
          ["Risers", `${risers}`],
          ["Riser height", `${fmt(riserH, 2)}"`],
          ["Treads", `${treads}`],
          ["Total run", run ? ftIn(run) : "—"],
          ["Stringer length (approx.)", stringer ? ftIn(stringer) : "—"],
        ]}
        note={`Riser height kept at or under ${MAX_RISER}". Tread depth of 11.25" = two 5.5" boards with a gap.`}
      />
    </>
  );
}

function BoardsCalc() {
  const s = useStyles();
  const [width, setWidth] = useState("16");
  const [depth, setDepth] = useState("12");
  const [stock, setStock] = useState(16);
  const w = num(width);
  const d = num(depth);
  const rows = d ? Math.ceil((d * 12) / (BOARD_W + GAP)) : 0;
  const perRow = w ? Math.ceil(w / stock) : 0;
  const boards = Math.ceil(rows * perRow * 1.1);
  return (
    <>
      <Field label="DECK WIDTH (BOARDS RUN THIS WAY)" value={width} onChange={setWidth} unit="ft" testID="calc-boards-width" />
      <Field label="DECK DEPTH" value={depth} onChange={setDepth} unit="ft" testID="calc-boards-depth" />
      <Text style={s.label}>BOARD LENGTH</Text>
      <View style={s.tabs}>
        {STOCK.map((L) => (
          <Pressable key={L} testID={`calc-boards-stock-${L}`} onPress={() => setStock(L)} style={({ pressed }) => [s.chip, stock === L && s.chipOn, pressed && s.pressed]}>
            <Text style={[s.chipText, stock === L && s.chipTextOn]}>{L} ft</Text>
          </Pressable>
        ))}
      </View>
      <Results
        testID="calc-boards-results"
        rows={[
          ["Deck area", `${fmt(w * d)} sq ft`],
          ["Board rows", `${rows}`],
          ["Boards per row", `${perRow}`],
          [`${stock}' boards (incl. 10% waste)`, `${boards}`],
          ["Linear feet", `${fmt(boards * stock, 0)} ft`],
        ]}
        note={`Based on 5.5" wide boards with a 3/16" gap. Picture frame and stairs not included.`}
      />
    </>
  );
}

function ConcreteCalc() {
  const [dia, setDia] = useState("12");
  const [deep, setDeep] = useState("42");
  const [count, setCount] = useState("9");
  const r = num(dia) / 2;
  const n = Math.floor(num(count));
  const cuFt = ((Math.PI * r * r * num(deep)) / 1728) * n;
  return (
    <>
      <Field label="FOOTING DIAMETER" value={dia} onChange={setDia} unit="in" testID="calc-concrete-dia" />
      <Field label="FOOTING DEPTH" value={deep} onChange={setDeep} unit="in" testID="calc-concrete-depth" />
      <Field label="NUMBER OF FOOTINGS" value={count} onChange={setCount} unit="ea" testID="calc-concrete-count" />
      <Results
        testID="calc-concrete-results"
        rows={[
          ["Total concrete", `${fmt(cuFt, 2)} cu ft`],
          ["Cubic yards", `${fmt(cuFt / 27, 2)} cu yd`],
          ["80 lb bags", `${Math.ceil(cuFt / 0.6)}`],
          ["60 lb bags", `${Math.ceil(cuFt / 0.45)}`],
        ]}
        note="80 lb bag ≈ 0.60 cu ft, 60 lb bag ≈ 0.45 cu ft. Bags rounded up."
      />
    </>
  );
}

const POST_W = 3.5; // 4x4 post (in)
const BAL_W = 1.5; // 2x2 / square baluster (in)
const BAL_GAP = 3.875; // keeps the opening under the 4" sphere rule

function RailingCalc() {
  const s = useStyles();
  const [length, setLength] = useState("40");
  const [runs, setRuns] = useState("3");
  const [spacing, setSpacing] = useState(6);
  const L = num(length);
  const n = Math.max(Math.floor(num(runs)), L ? 1 : 0);
  const perRun = n ? L / n : 0;
  const sectionsPerRun = perRun ? Math.ceil(perRun / spacing) : 0;
  const sections = sectionsPerRun * n;
  const posts = sections ? sections + n : 0;
  const clear = sectionsPerRun ? (perRun * 12) / sectionsPerRun - POST_W : 0;
  const balPer = clear > 0 ? Math.ceil((clear - BAL_GAP) / (BAL_W + BAL_GAP)) : 0;
  return (
    <>
      <Field label="TOTAL RAILING LENGTH" value={length} onChange={setLength} unit="ft" testID="calc-rail-length" />
      <Field label="NUMBER OF SEPARATE RUNS" value={runs} onChange={setRuns} unit="ea" testID="calc-rail-runs" />
      <Text style={s.label}>MAX POST SPACING</Text>
      <View style={s.tabs}>
        {[6, 8].map((sp) => (
          <Pressable key={sp} testID={`calc-rail-spacing-${sp}`} onPress={() => setSpacing(sp)} style={({ pressed }) => [s.chip, spacing === sp && s.chipOn, pressed && s.pressed]}>
            <Text style={[s.chipText, spacing === sp && s.chipTextOn]}>{sp} ft</Text>
          </Pressable>
        ))}
      </View>
      <Results
        testID="calc-rail-results"
        rows={[
          ["Posts", `${posts}`],
          [`Rail sections (≤ ${spacing}')`, `${sections}`],
          ["Balusters per section", `${balPer}`],
          ["Total balusters", `${balPer * sections}`],
          ["Top & bottom rail", `${fmt(L * 2, 0)} ft`],
        ]}
        note={`Each run is split evenly with a post at both ends. Balusters are 1.5" wide with gaps under 4". Corners shared between runs count as one post each, so subtract any shared corner posts.`}
      />
    </>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 20, gap: 8 },
  scroll: { paddingHorizontal: 20, paddingTop: 16, gap: 12 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center", backgroundColor: c.surfaceTertiary },
  chipOn: { backgroundColor: c.brandPrimary },
  chipText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurfaceTertiary },
  chipTextOn: { color: c.onBrandPrimary },
  pressed: { opacity: 0.7 },
  field: { gap: 6, marginTop: 4 },
  label: { fontFamily: fonts.textBold, fontSize: 12, letterSpacing: 0.8, color: c.muted, marginTop: 4 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, minHeight: 48, borderRadius: 12, paddingHorizontal: 14, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, fontFamily: fonts.text, fontSize: 17, color: c.onSurface },
  unit: { width: 28, fontFamily: fonts.textBold, fontSize: 15, color: c.muted },
  card: { marginTop: 8, borderRadius: 16, padding: 16, backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  resRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 40 },
  resBorder: { borderTopWidth: 1, borderColor: c.divider },
  resKey: { flexShrink: 1, fontFamily: fonts.text, fontSize: 15, color: c.onSurface },
  resVal: { fontFamily: fonts.textBold, fontSize: 17, color: c.brand },
  note: { marginTop: 10, fontFamily: fonts.text, fontSize: 13, lineHeight: 18, color: c.muted },
}));
