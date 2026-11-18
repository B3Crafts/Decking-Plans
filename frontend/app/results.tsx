import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { saveBuild } from "@/src/builds";
import { DeckDiagram } from "@/src/components/DeckDiagram";
import { HeaderMenu } from "@/src/components/HeaderMenu";
import { SaveBuildSheet } from "@/src/components/SaveBuildSheet";
import { calculateDeck, DeckInput, ftIn, StairSide, WingPos } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { exportBlueprintPdf } from "@/src/pdf";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function ResultsScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ w: string; d: string; h: string; sp: string; js: string; bt: string; rl: string; ft: string; ss: string; spos: string; sw: string; at: string; sh?: string; wp?: string; ww?: string; wd?: string; bid?: string; cn?: string }>();
  const { status, full } = useSession();
  const guest = !full; // only full-access accounts get every feature
  const [buildId, setBuildId] = useState<string | undefined>(p.bid);
  const [customer, setCustomer] = useState(p.cn ?? "");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const { colors } = useTheme();
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);


  const plan = useMemo(() => {
    const input: DeckInput = {
      widthIn: Number(p.w),
      depthIn: Number(p.d),
      heightIn: Number(p.h),
      joistSpacing: Number(p.sp) as DeckInput["joistSpacing"],
      joistSize: p.js as DeckInput["joistSize"],
      boardType: p.bt === "composite" ? "composite" : "wood",
      railing: p.rl === "wood" || p.rl === "aluminum" ? p.rl : "none",
      footing: p.ft === "diamond" ? "diamond" : "concrete",
      stairSide: (p.ss || "none") as StairSide,
      shape: p.sh === "l" && !guest ? "l" : "rect",
      wingPos: (["front-left", "front-right", "side-left", "side-right"].includes(p.wp ?? "") ? p.wp : "front-left") as WingPos,
      wingWidthIn: Number(p.ww) || 0,
      wingDepthIn: Number(p.wd) || 0,
      stairPos: p.spos === "start" || p.spos === "end" ? p.spos : "center",
      stairWidth: ([36, 48, 60].includes(Number(p.sw)) ? Number(p.sw) : 48) as DeckInput["stairWidth"],
      attached: p.at === "1",
    };
    const front = input.wingPos.startsWith("front");
    const wingOk = input.shape === "rect" || (input.wingWidthIn > 0 && input.wingDepthIn > 0 && (front ? input.wingWidthIn < input.widthIn : input.wingDepthIn < input.depthIn));
    const valid =
      input.widthIn > 0 && input.depthIn > 0 && input.heightIn > 0 && wingOk && [12, 16, 24].includes(input.joistSpacing) && ["2x8", "2x10", "2x12"].includes(input.joistSize);
    return valid ? calculateDeck(input) : null;
  }, [p.w, p.d, p.h, p.sp, p.js, p.bt, p.rl, p.ft, p.ss, p.spos, p.sw, p.at, p.sh, p.wp, p.ww, p.wd, guest]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const flash = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };

  const onExport = async () => {
    if (!plan || exporting) return;
    setExporting(true);
    try {
      await exportBlueprintPdf(plan, colors, customer || undefined);
    } catch {
      flash("COULD NOT CREATE PDF. TRY AGAIN.");
    } finally {
      setExporting(false);
    }
  };

  const onSave = async (customer: string, asNew: boolean) => {
    if (!plan) return;
    const i = plan.input;
    const summary = [
      `${i.shape === "l" ? "L-shape " : ""}${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)} @ ${ftIn(i.heightIn)} high`,
      i.boardType === "composite" ? "composite" : "5/4 wood",
      i.railing === "none" ? "no railing" : `${i.railing} railing`,
      plan.stairs ? `${plan.stairs.label.toLowerCase()} stairs` : "no stairs",
    ].join(" · ");
    const params = { w: p.w, d: p.d, h: p.h, sp: p.sp, js: p.js, bt: p.bt, rl: p.rl, ft: p.ft, ss: p.ss, spos: p.spos, sw: p.sw, at: p.at, sh: p.sh ?? "rect", wp: p.wp ?? "front-left", ww: p.ww ?? "0", wd: p.wd ?? "0" };
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const saved = await saveBuild({ customer, summary, params }, asNew ? undefined : buildId);
      const updated = !asNew && !!buildId;
      setBuildId(saved.id);
      setCustomer(saved.customer);
      setSheetOpen(false);
      flash(`${updated ? "UPDATED" : "SAVED"} FOR ${saved.customer.toUpperCase()}`);
    } catch {
      flash("COULD NOT SAVE. TRY AGAIN.");
    } finally {
      savingRef.current = false;
    }
  };

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <View style={s.headerRow}>
          <Pressable testID="back-to-entry-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
            <MaterialDesignIcons name="arrow-left" size={20} color={colors.onSurface} />
            <Text style={s.backText}>BACK</Text>
          </Pressable>
          {plan && !guest && (
            <HeaderMenu
              items={[
                { key: "save", label: buildId ? "UPDATE BUILD" : "SAVE BUILD", icon: "content-save-outline", testID: "save-build-button", onPress: () => setSheetOpen(true), accent: true },
                { key: "pdf", label: exporting ? "CREATING PDF..." : "EXPORT PDF", icon: "file-pdf-box", testID: "export-pdf-button", onPress: onExport },
              ]}
            />
          )}
        </View>
        <Text style={s.kicker}>{customer ? `CUSTOMER · ${customer.toUpperCase()}` : "SHEET A-1 · TOP-DOWN PLAN"}</Text>
        <Text style={s.title} testID="results-title">BLUEPRINT</Text>
      </View>

      {!plan ? (
        <View style={s.empty} testID="results-empty">
          <Text style={s.emptyText}>ENTER STATS FIRST.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll}>
          <View style={s.summary} testID="results-summary">
            <Stat label="SIZE" value={`${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)}`} testID="stat-size" />
            <Stat label="AREA" value={`${plan.areaSqFt.toFixed(1)} SF`} testID="stat-area" border />
            <Stat label="JOIST SPAN" value={ftIn(plan.joistSpanIn)} testID="stat-span" border />
          </View>

          <DeckDiagram plan={plan} />

          {plan.warnings.length > 0 && (
            <View style={s.warnBox} testID="results-warnings">
              {plan.warnings.map((w) => (
                <Text key={w} style={s.warnText}>! {w}</Text>
              ))}
            </View>
          )}

          {guest ? (
            <View style={s.locked} testID="material-list-locked">
              <Text style={s.lockedTitle}>MATERIAL LIST LOCKED</Text>
              <Text style={s.lockedText}>Full access unlocks the material list, saving builds and PDF export.</Text>
            </View>
          ) : (
            plan.groups.map((g) => (
            <View key={g.title} style={s.group} testID={`material-group-${g.title.toLowerCase()}`}>
              <View style={s.groupHead}>
                <Text style={s.groupTitle}>{g.title}</Text>
                <Text style={s.groupCount}>QTY</Text>
              </View>
              {g.items.map((it) => (
                <View key={it.key} style={s.row} testID={`material-${it.key}`}>
                  <View style={s.rowLeft}>
                    <Text style={s.rowName}>{it.name}</Text>
                    <Text style={s.rowSpec}>{it.spec}</Text>
                  </View>
                  <Text style={s.rowQty} testID={`material-${it.key}-qty`}>
                    {it.qty}
                    <Text style={s.rowUnit}> {it.unit}</Text>
                  </Text>
                </View>
              ))}
            </View>
            ))
          )}
          <Text style={s.disclaimer}>Estimates only. Spans assume #2 pressure-treated pine, 40 psf live load. Verify with local building codes before purchase.</Text>
        </ScrollView>
      )}

      {toast && (
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          <View style={s.toast} testID="save-toast">
            <Text style={s.toastText}>{toast}</Text>
          </View>
        </View>
      )}
      <SaveBuildSheet key={`${sheetOpen}-${customer}`} visible={sheetOpen} initialName={customer} canUpdate={!!buildId} onClose={() => setSheetOpen(false)} onSave={onSave} />
    </View>
  );
}

function Stat({ label, value, testID, border }: { label: string; value: string; testID: string; border?: boolean }) {
  const s = useStyles();
  return (
    <View style={[s.stat, border && s.statBorder]}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue} testID={testID} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  kicker: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, letterSpacing: 1.5 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { paddingBottom: 24 },
  summary: { flexDirection: "row", borderBottomWidth: 2, borderColor: c.border, marginBottom: 16, backgroundColor: c.surfaceInverse },
  stat: { flex: 1, padding: 12 },
  statBorder: { borderLeftWidth: 2, borderColor: c.surface },
  statLabel: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurfaceInverse, letterSpacing: 1 },
  statValue: { fontFamily: fonts.mono, fontSize: 16, fontWeight: "700", color: c.brand, marginTop: 4 },
  warnBox: { margin: 16, marginBottom: 0, padding: 12, backgroundColor: c.warning, borderWidth: 2, borderColor: c.border, gap: 4 },
  warnText: { fontFamily: fonts.mono, fontSize: 12, color: c.onWarning },
  group: { marginTop: 24, borderTopWidth: 2, borderColor: c.border },
  groupHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.surfaceInverse },
  groupTitle: { fontFamily: fonts.display, fontSize: 16, fontWeight: "900", letterSpacing: 2, color: c.brand },
  groupCount: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurfaceInverse },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, gap: 12 },
  rowLeft: { flex: 1 },
  rowName: { fontFamily: fonts.display, fontSize: 16, fontWeight: "700", color: c.onSurface },
  rowSpec: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 2 },
  rowQty: { fontFamily: fonts.mono, fontSize: 24, fontWeight: "700", color: c.onSurface },
  rowUnit: { fontSize: 12, color: c.muted },
  disclaimer: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, padding: 16 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyText: { fontFamily: fonts.mono, fontSize: 16, color: c.onSurface },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 44 },
  backPressed: { backgroundColor: c.surfaceTertiary },
  backText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  locked: { marginTop: 24, marginHorizontal: 16, padding: 16, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, gap: 6 },
  lockedTitle: { fontFamily: fonts.display, fontSize: 18, fontWeight: "900", letterSpacing: 1.5, color: c.brand },
  lockedText: { fontFamily: fonts.mono, fontSize: 13, color: c.onSurface },
  flex1: { flex: 1 },
  toast: { backgroundColor: c.surfaceInverse, padding: 12, marginBottom: 12, borderLeftWidth: 8, borderColor: c.brand },
  toastText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse },
}));
