import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { BackButton } from "@/src/components/BackButton";
import { DeckDiagram } from "@/src/components/DeckDiagram";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BigButton } from "@/src/components/ui";
import { planFromParams } from "@/src/deck-params";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";
import { BRANDS, DEFAULT_LINE, type Swatch, TREX_LINES, type TrexLine, WOOD_TONES } from "@/src/trex";

// Between the planner and the blueprint: pick the Trex line + board/border colours (or a wood tone) and preview them.
export default function ColorsScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { full } = useSession();
  const p = useLocalSearchParams<Record<string, string>>();
  const composite = p.bt === "composite";

  const startLine = TREX_LINES.find((l) => l.id === p.dl) ?? TREX_LINES.find((l) => l.id === DEFAULT_LINE)!;
  const [line, setLine] = useState<TrexLine>(startLine.id);
  const colors = TREX_LINES.find((l) => l.id === line)!.colors;
  const has = (id?: string) => !!id && colors.some((c) => c.id === id);
  const [field, setField] = useState(composite && has(p.dc) ? p.dc : colors[0].id);
  const [frame, setFrame] = useState(composite && has(p.fc) ? p.fc : colors[Math.min(colors.length - 1, 2)].id);
  const [tone, setTone] = useState(!composite && WOOD_TONES.some((t) => t.id === p.dc) ? p.dc : WOOD_TONES[0].id);

  // Switching lines keeps colours that exist in the new line (e.g. Saddle), otherwise picks that line's first colours.
  const pickLine = (l: TrexLine) => {
    const list = TREX_LINES.find((x) => x.id === l)!.colors;
    const keep = (id: string, fallback: number) => (list.some((c) => c.id === id) ? id : list[Math.min(list.length - 1, fallback)].id);
    setLine(l);
    setField((f) => keep(f, 0));
    setFrame((f) => keep(f, 2));
  };

  const finishParams = composite ? { dl: line, dc: field, fc: frame } : { dl: "", dc: tone, fc: "" };
  const params = { ...p, ...finishParams };
  const plan = useMemo(() => planFromParams(params, !full),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(params), full]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/planner"));
  const next = () => router.push({ pathname: "/results", params });

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          <BackButton testID="colors-back-button" onPress={back} />
        </TopBar>
        <ScreenTitle testID="colors-title">{composite ? "DECKING COLORS" : "WOOD TONE"}</ScreenTitle>
        <Text style={s.kicker}>{composite ? "Pick a brand line, board color and border color" : "Pick a stain or finish for the preview"}</Text>
      </View>

      <ScrollView contentContainerStyle={[s.scroll, { paddingBottom: 24 }]}>
        {plan ? (
          <DeckDiagram key={JSON.stringify(finishParams)} plan={plan} initialLayer="decking" layers={["decking"]} />
        ) : (
          <Text style={s.empty}>Go back and finish the deck measurements first.</Text>
        )}

        {composite ? (
          <>
            <View style={s.section}>
              {BRANDS.map((b) => (
                <View key={b} style={s.brandBlock}>
                  <Text style={s.label}>{b.toUpperCase()}</Text>
                  <View style={s.lineRow} testID={`brand-${b.toLowerCase()}-lines`}>
                    {TREX_LINES.filter((l) => l.brand === b).map((l) => (
                      <Pressable
                        key={l.id}
                        testID={`trex-line-${l.id}`}
                        onPress={() => pickLine(l.id)}
                        style={({ pressed }) => [s.lineChip, line === l.id && s.lineChipOn, pressed && s.pressed]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: line === l.id }}
                      >
                        <Text style={[s.lineChipText, line === l.id && s.lineChipTextOn]}>{l.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
              <Text style={s.note} testID="trex-line-note">{TREX_LINES.find((l) => l.id === line)!.note}. Priced separately on the Pricing page.</Text>
            </View>
            <SwatchGrid title="DECK BOARDS" testID="field-colors" list={colors} value={field} onPick={setField} />
            <SwatchGrid title="BORDER (PICTURE FRAME, BREAKERS & STAIRS)" testID="frame-colors" list={colors} value={frame} onPick={setFrame} />
          </>
        ) : (
          <SwatchGrid title="WOOD TONE" testID="wood-tones" list={WOOD_TONES} value={tone} onPick={setTone} />
        )}
        <Text style={s.disclaimer}>Colors are close approximations for planning. Check real board samples before ordering.</Text>
      </ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <BigButton testID="colors-generate-button" label="Generate blueprint" onPress={next} />
      </View>
    </View>
  );
}

function SwatchGrid({ title, list, value, onPick, testID }: { title: string; list: Swatch[]; value: string; onPick: (id: string) => void; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const picked = list.find((c) => c.id === value);
  return (
    <View style={s.section} testID={testID}>
      <Text style={s.label}>
        {title}
        {picked ? <Text style={s.picked}>{`  ·  ${picked.name}`}</Text> : null}
      </Text>
      <View style={s.grid}>
        {list.map((c) => {
          const on = c.id === value;
          return (
            <Pressable
              key={c.id}
              testID={`${testID}-${c.id}`}
              onPress={() => onPick(c.id)}
              style={({ pressed }) => [s.swatchBtn, pressed && s.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={c.name}
            >
              <View style={[s.ring, on && s.ringOn]}>
                <View style={[s.swatch, { backgroundColor: c.hex }]}>{on && <MaterialDesignIcons name="check" size={22} color={colors.onBrand} />}</View>
              </View>
              <Text style={[s.swatchName, on && s.swatchNameOn]} numberOfLines={3}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12 },
  kicker: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2, paddingHorizontal: 4 },
  scroll: { paddingTop: 4 },
  empty: { fontFamily: fonts.text, fontSize: 15, color: c.muted, textAlign: "center", padding: 24 },
  section: { marginTop: 16, marginHorizontal: 16 },
  note: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 6 },
  lineRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  brandBlock: { marginBottom: 12 },
  lineChip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center", backgroundColor: c.surfaceTertiary },
  lineChipOn: { backgroundColor: c.brand },
  lineChipText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface },
  lineChipTextOn: { color: c.onBrand },
  label: { fontFamily: fonts.textBold, fontSize: 12, letterSpacing: 1, color: c.muted, marginBottom: 10 },
  picked: { color: c.onSurface },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  swatchBtn: { width: "25%", alignItems: "center", gap: 6, paddingHorizontal: 2 },
  pressed: { opacity: 0.7 },
  ring: { padding: 3, borderRadius: 999, borderWidth: 3, borderColor: "transparent" },
  ringOn: { borderColor: c.brand },
  swatch: { width: 52, height: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  swatchName: { fontFamily: fonts.text, fontSize: 12, color: c.onSurface, textAlign: "center" },
  swatchNameOn: { fontFamily: fonts.textBold },
  disclaimer: { fontFamily: fonts.text, fontSize: 12, color: c.muted, padding: 20, lineHeight: 18 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surface },
}));
