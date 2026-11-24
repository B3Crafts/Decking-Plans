import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { saveBuild } from "@/src/builds";
import { DeckDiagram } from "@/src/components/DeckDiagram";
import { HeaderMenu } from "@/src/components/HeaderMenu";
import { SaveBuildSheet } from "@/src/components/SaveBuildSheet";
import { calculateDeck, DeckInput, encodeLandings, ftIn, parseCorners, SHAPE_LABEL, parseLandings, StairSide, WingPos } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { exportBlueprintPdf } from "@/src/pdf";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function ResultsScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ w: string; d: string; h: string; sp: string; js: string; bt: string; rl: string; ft: string; ss: string; spos: string; sw: string; at: string; pat?: string; ch?: string; w2w?: string; w2d?: string; sh?: string; wp?: string; ww?: string; wd?: string; lt?: string; lm?: string; lb?: string; bid?: string; cn?: string }>();
  const { status, full, authFetch } = useSession();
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
      shape: !guest && (p.sh === "l" || p.sh === "u" || p.sh === "wrap") ? p.sh : "rect",
      wing2WidthIn: Number(p.w2w) || 0,
      wing2DepthIn: Number(p.w2d) || 0,
      wingPos: (["front-left", "front-right", "side-left", "side-right"].includes(p.wp ?? "") ? p.wp : "front-left") as WingPos,
      wingWidthIn: Number(p.ww) || 0,
      wingDepthIn: Number(p.wd) || 0,
      stairPos: p.spos === "start" || p.spos === "end" ? p.spos : "center",
      stairWidth: ([36, 48, 60].includes(Number(p.sw)) ? Number(p.sw) : 48) as DeckInput["stairWidth"],
      attached: p.at === "1",
      landings: parseLandings(p.lt, p.lm, p.lb),
      corners: guest ? {} : parseCorners(p.ch),
      pattern: p.pat === "diagonal" || p.pat === "herringbone" ? p.pat : "straight",
    };
    const front = input.wingPos.startsWith("front");
    const wingOk = input.shape === "rect" || (input.wingWidthIn > 0 && input.wingDepthIn > 0 && (front ? input.wingWidthIn < input.widthIn : input.wingDepthIn < input.depthIn));
    const valid =
      input.widthIn > 0 && input.depthIn > 0 && input.heightIn > 0 && wingOk && [12, 16, 24].includes(input.joistSpacing) && ["2x8", "2x10", "2x12"].includes(input.joistSize);
    return valid ? calculateDeck(input) : null;
  }, [p.w, p.d, p.h, p.sp, p.js, p.bt, p.rl, p.ft, p.ss, p.spos, p.sw, p.at, p.sh, p.wp, p.ww, p.wd, p.w2w, p.w2d, p.lt, p.lm, p.lb, p.pat, p.ch, guest]);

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
      flash("Could not create PDF. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const onSave = async (customer: string, asNew: boolean) => {
    if (!plan) return;
    const i = plan.input;
    const summary = [
      `${i.shape !== "rect" ? `${SHAPE_LABEL[i.shape]} ` : ""}${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)} @ ${ftIn(i.heightIn)} high`,
      `${i.boardType === "composite" ? "composite" : "5/4 wood"}${i.pattern && i.pattern !== "straight" ? ` ${i.pattern}` : ""}`,
      i.railing === "none" ? "no railing" : `${i.railing} railing`,
      plan.stairs ? `${plan.stairs.label.toLowerCase()} stairs${plan.stairs.landings.length ? ` + ${plan.stairs.landings.length} landing${plan.stairs.landings.length > 1 ? "s" : ""}` : ""}` : "no stairs",
    ].join(" · ");
    const params = { w: p.w, d: p.d, h: p.h, sp: p.sp, js: p.js, bt: p.bt, rl: p.rl, ft: p.ft, ss: p.ss, spos: p.spos, sw: p.sw, at: p.at, pat: i.pattern ?? "straight", ch: p.ch ?? "", w2w: p.w2w ?? "", w2d: p.w2d ?? "", sh: p.sh ?? "rect", wp: p.wp ?? "front-left", ww: p.ww ?? "0", wd: p.wd ?? "0", ...encodeLandings(i.landings) };
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const saved = await saveBuild(authFetch, { customer, summary, params }, asNew ? undefined : buildId);
      const updated = !asNew && !!buildId;
      setBuildId(saved.id);
      setCustomer(saved.customer);
      setSheetOpen(false);
      flash(`${updated ? "Updated" : "Saved"} for ${saved.customer}`);
    } catch {
      flash("Could not save. Try again.");
    } finally {
      savingRef.current = false;
    }
  };

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <View style={s.headerRow}>
          <Pressable testID="back-to-entry-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
            <MaterialDesignIcons name="chevron-left" size={26} color={colors.brand} />
            <Text style={s.backText}>Back</Text>
          </Pressable>
          {plan && !guest && (
            <HeaderMenu
              items={[
                { key: "save", label: buildId ? "Update build" : "Save build", icon: "content-save-outline", testID: "save-build-button", onPress: () => setSheetOpen(true), accent: true },
                { key: "pdf", label: exporting ? "Creating PDF..." : "Export PDF", icon: "file-pdf-box", testID: "export-pdf-button", onPress: onExport },
              ]}
            />
          )}
        </View>
        <Text style={s.title} testID="results-title">Blueprint</Text>
        <Text style={s.kicker}>{customer ? `Customer · ${customer}` : "Top-down plan"}</Text>
      </View>

      {!plan ? (
        <View style={s.empty} testID="results-empty">
          <Text style={s.emptyText}>Enter your deck measurements first.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.scroll}>
          <View style={s.summary} testID="results-summary">
            <Stat label="Size" value={`${ftIn(plan.shape.totalW)} x ${ftIn(plan.shape.totalD)}`} testID="stat-size" />
            <Stat label="Area" value={`${plan.areaSqFt.toFixed(1)} sq ft`} testID="stat-area" />
            <Stat label="Joist span" value={ftIn(plan.joistSpanIn)} testID="stat-span" />
          </View>

          <DeckDiagram plan={plan} />

          {plan.warnings.length > 0 && (
            <View style={s.warnBox} testID="results-warnings">
              {plan.warnings.map((w) => (
                <Text key={w} style={s.warnText}>{w}</Text>
              ))}
            </View>
          )}

          {guest ? (
            <View style={s.locked} testID="material-list-locked">
              <Text style={s.lockedTitle}>Material list locked</Text>
              <Text style={s.lockedText}>Full access unlocks the material list, saving builds and PDF export.</Text>
            </View>
          ) : (
            plan.groups.map((g) => (
            <View key={g.title} style={s.group} testID={`material-group-${g.title.toLowerCase()}`}>
              <View style={s.groupHead}>
                <Text style={s.groupTitle}>{g.title.charAt(0) + g.title.slice(1).toLowerCase()}</Text>
                <Text style={s.groupCount}>Qty</Text>
              </View>
              {g.items.map((it, idx) => (
                <View key={it.key} style={[s.row, idx > 0 && s.rowDivider]} testID={`material-${it.key}`}>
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

function Stat({ label, value, testID }: { label: string; value: string; testID: string }) {
  const s = useStyles();
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue} testID={testID} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, backgroundColor: c.surface },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  backBtn: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingRight: 8, marginLeft: -6 },
  backPressed: { opacity: 0.6 },
  backText: { fontFamily: fonts.textBold, fontSize: 16, color: c.brand },
  title: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, letterSpacing: -0.5, paddingHorizontal: 4 },
  kicker: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2, paddingHorizontal: 4 },
  scroll: { paddingBottom: 32 },
  summary: { flexDirection: "row", gap: 8, marginHorizontal: 16, marginBottom: 12 },
  stat: { flex: 1, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  statLabel: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  statValue: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 20, color: c.onSurface, marginTop: 4 },
  warnBox: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: c.warningSoft, gap: 6 },
  warnText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19 },
  group: { marginTop: 16, marginHorizontal: 16, borderRadius: 20, overflow: "hidden", backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  groupHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  groupTitle: { fontFamily: fonts.display, fontSize: 17, color: c.onSurface },
  groupCount: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  rowLeft: { flex: 1 },
  rowName: { fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  rowSpec: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 2 },
  rowQty: { fontFamily: fonts.mono, fontSize: 20, color: c.brand },
  rowUnit: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  disclaimer: { fontFamily: fonts.text, fontSize: 12, color: c.muted, padding: 20, lineHeight: 18 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyText: { fontFamily: fonts.text, fontSize: 16, color: c.muted },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  locked: { marginTop: 16, marginHorizontal: 16, padding: 16, borderRadius: 20, backgroundColor: c.brandTertiary, gap: 6 },
  lockedTitle: { fontFamily: fonts.display, fontSize: 17, color: c.onBrandTertiary },
  lockedText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19 },
  flex1: { flex: 1 },
  toast: { alignSelf: "center", backgroundColor: c.surfaceInverse, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999 },
  toastText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurfaceInverse },
}));
