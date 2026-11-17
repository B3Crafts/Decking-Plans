import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, DimInput, SectionLabel, Segmented } from "@/src/components/ui";
import type { JoistSize, Railing, StairSide } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

const toIn = (ft: string, inch: string) => (Number(ft) || 0) * 12 + (Number(inch) || 0);

export default function InputScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState({ ft: "16", in: "0" });
  const [depth, setDepth] = useState({ ft: "12", in: "0" });
  const [height, setHeight] = useState({ ft: "3", in: "0" });
  const [spacing, setSpacing] = useState<12 | 16 | 24>(16);
  const [boardType, setBoardType] = useState<"composite" | "wood">("wood");
  const [joistSize, setJoistSize] = useState<JoistSize>("2x10");
  const [railing, setRailing] = useState<Railing>("none");
  const [footing, setFooting] = useState<"concrete" | "diamond">("concrete");
  const [stairSide, setStairSide] = useState<StairSide>("none");
  const [stairPos, setStairPos] = useState<"start" | "center" | "end">("center");
  const [stairWidth, setStairWidth] = useState<36 | 48 | 60>(48);
  const changeAttached = (v: boolean) => {
    setAttached(v);
    if (v && stairSide === "back") setStairSide("front");
  };
  const [attached, setAttached] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const w = toIn(width.ft, width.in);
  const d = toIn(depth.ft, depth.in);
  const h = toIn(height.ft, height.in);

  const generate = () => {
    if (w < 48 || d < 48) return setError("WIDTH AND DEPTH MUST BE AT LEAST 4 FT.");
    if (w > 1200 || d > 1200) return setError("MAX SIZE IS 100 FT PER SIDE.");
    if (h < 6) return setError("HEIGHT MUST BE AT LEAST 6 IN.");
    setError(null);
    router.push({
      pathname: "/results",
      params: { w: String(w), d: String(d), h: String(h), sp: String(spacing), js: joistSize, bt: boardType, rl: railing, ft: footing, ss: stairSide, spos: stairPos, sw: String(stairWidth), at: attached ? "1" : "0" },
    });
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <View style={s.headerRow}>
          <Text style={s.kicker}>RECTANGLE · IMPERIAL</Text>
          <Pressable testID="open-saved-builds-button" onPress={() => router.push("/saved")} style={({ pressed }) => [s.savedBtn, pressed && s.savedBtnPressed]} hitSlop={8}>
            <Text style={s.savedBtnText}>SAVED BUILDS</Text>
          </Pressable>
        </View>
        <Text style={s.title} testID="app-title">DECK PLANNER</Text>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={s.scroll} bottomOffset={96} keyboardShouldPersistTaps="handled">
        <SectionLabel index="01" title="DIMENSIONS" />
        <DimInput testID="input-width" label="WIDTH · ALONG HOUSE" feet={width.ft} inches={width.in} onFeet={(v) => setWidth({ ...width, ft: v })} onInches={(v) => setWidth({ ...width, in: v })} error={!!error && (w < 48 || w > 1200)} />
        <DimInput testID="input-depth" label="DEPTH · PROJECTION" feet={depth.ft} inches={depth.in} onFeet={(v) => setDepth({ ...depth, ft: v })} onInches={(v) => setDepth({ ...depth, in: v })} error={!!error && (d < 48 || d > 1200)} />
        <DimInput testID="input-height" label="HEIGHT · ABOVE GRADE" feet={height.ft} inches={height.in} onFeet={(v) => setHeight({ ...height, ft: v })} onInches={(v) => setHeight({ ...height, in: v })} error={!!error && h < 6} />
        <View style={s.area}>
          <Text style={s.areaLabel}>AREA</Text>
          <Text style={s.areaValue} testID="area-value">{((w * d) / 144).toFixed(1)} SQ FT</Text>
        </View>

        <SectionLabel index="02" title="STRUCTURE" />
        <Segmented testID="seg-attached" label="SUPPORT" value={attached} onChange={changeAttached} options={[{ label: "LEDGER", value: true }, { label: "FREESTANDING", value: false }]} />
        <Segmented testID="seg-spacing" label="JOIST SPACING (ON CENTER)" value={spacing} onChange={setSpacing} options={[{ label: '12"', value: 12 }, { label: '16"', value: 16 }, { label: '24"', value: 24 }]} />
        <Segmented testID="seg-joist-size" label="BOARD WIDTH · JOISTS & FRAMING" value={joistSize} onChange={setJoistSize} options={[{ label: "2x8", value: "2x8" }, { label: "2x10", value: "2x10" }, { label: "2x12", value: "2x12" }]} />
        <Segmented testID="seg-footing" label="FOOTINGS" value={footing} onChange={setFooting} options={[{ label: "CONCRETE", value: "concrete" }, { label: "DIAMOND PIER", value: "diamond" }]} />

        <SectionLabel index="03" title="DECKING" />
        <Segmented testID="seg-board-type" label="DECK BOARD TYPE" value={boardType} onChange={setBoardType} options={[{ label: "5/4 WOOD", value: "wood" }, { label: "COMPOSITE", value: "composite" }]} />

        <SectionLabel index="04" title="RAILING" />
        <Segmented testID="seg-railing" label={h > 30 ? 'RAILING · REQUIRED OVER 30"' : "RAILING · EXPOSED SIDES"} value={railing} onChange={setRailing} options={[{ label: "NONE", value: "none" }, { label: "WOOD", value: "wood" }, { label: "ALUMINUM", value: "aluminum" }]} />

        <SectionLabel index="05" title="STAIRS" />
        <Segmented
          testID="seg-stair-side"
          label="LOCATION"
          value={stairSide}
          onChange={setStairSide}
          options={[
            { label: "NONE", value: "none" as StairSide },
            { label: "FRONT", value: "front" as StairSide },
            { label: "LEFT", value: "left" as StairSide },
            { label: "RIGHT", value: "right" as StairSide },
            ...(attached ? [] : [{ label: "BACK", value: "back" as StairSide }]),
          ]}
        />
        {stairSide !== "none" && (
          <>
            <Segmented
              testID="seg-stair-pos"
              label="POSITION ON SIDE"
              value={stairPos}
              onChange={setStairPos}
              options={
                stairSide === "front" || stairSide === "back"
                  ? [{ label: "LEFT", value: "start" }, { label: "CENTER", value: "center" }, { label: "RIGHT", value: "end" }]
                  : [{ label: attached ? "HOUSE END" : "BACK", value: "start" }, { label: "CENTER", value: "center" }, { label: "FRONT", value: "end" }]
              }
            />
            <Segmented testID="seg-stair-width" label="STAIR WIDTH" value={stairWidth} onChange={setStairWidth} options={[{ label: "3'", value: 36 }, { label: "4'", value: 48 }, { label: "5'", value: 60 }]} />
          </>
        )}
        <View style={s.endRule} />

        {error && (
          <View style={s.errorBox} testID="input-error">
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
      </KeyboardAwareScrollView>

      <KeyboardStickyView>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          <BigButton testID="generate-blueprint-button" label="GENERATE BLUEPRINT" onPress={generate} />
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  kicker: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, letterSpacing: 1.5 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  savedBtn: { borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 36, justifyContent: "center" },
  savedBtnPressed: { backgroundColor: c.surfaceTertiary },
  savedBtnText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { paddingBottom: 24 },
  area: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.surfaceInverse },
  areaLabel: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurfaceInverse, letterSpacing: 1 },
  areaValue: { fontFamily: fonts.mono, fontSize: 20, fontWeight: "700", color: c.brand },
  endRule: { borderTopWidth: 2, borderColor: c.border },
  errorBox: { margin: 16, padding: 16, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 14, color: c.error },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surface },
}));
