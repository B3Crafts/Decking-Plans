import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, Segmented } from "@/src/components/ui";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BackButton } from "@/src/components/BackButton";
import { noteSave, saveBuild } from "@/src/builds";
import { DeckDiagram } from "@/src/components/DeckDiagram";
import { TopBar } from "@/src/components/AppMenu";
import { SaveBuildSheet } from "@/src/components/SaveBuildSheet";
import { ftIn } from "@/src/deck";
import { buildSummary, planFromParams, saveParams } from "@/src/deck-params";
import { fonts } from "@/src/fonts";
import { exportBlueprintPdf, type QuoteMode } from "@/src/pdf";
import { money, orderList, planCost, priceOf, useTeamPrices } from "@/src/pricing";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function ResultsScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ w: string; d: string; h: string; sp: string; js: string; bt: string; rl: string; ft: string; ss: string; spos: string; sw: string; stf?: string; rx?: string; at: string; pat?: string; ch?: string; w2w?: string; w2d?: string; sh?: string; wp?: string; ww?: string; wd?: string; lt?: string; lm?: string; lb?: string; dl?: string; dc?: string; fc?: string; bid?: string; cn?: string }>();
  const { status, full, authFetch, needsFirstPayment } = useSession();
  const guest = !full; // only full-access accounts get every feature
  const [buildId, setBuildId] = useState<string | undefined>(p.bid);
  const [customer, setCustomer] = useState(p.cn ?? "");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const { colors } = useTheme();
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);


  const plan = useMemo(() => planFromParams(p, guest),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.w, p.d, p.h, p.sp, p.js, p.bt, p.rl, p.ft, p.ss, p.spos, p.sw, p.stf, p.rx, p.at, p.sh, p.wp, p.ww, p.wd, p.w2w, p.w2d, p.lt, p.lm, p.lb, p.pat, p.ch, p.dl, p.dc, p.fc, guest]);

  const { prices, markups } = useTeamPrices();
  const hasPrices = !guest && Object.keys(prices).length > 0;
  const costAll = plan && hasPrices ? planCost(plan.groups, prices) : null;
  const cost = costAll && costAll.priced > 0 ? costAll : null; // nothing priced for this deck: no $0.00 quote
  // Dealer: line prices + total (office). Customer: total only. Supplier: like boards collapsed into one line each, at cost (no markup).
  const [quote, setQuote] = useState<QuoteMode>("dealer");
  const [pickedView, setListView] = useState<"job" | "order">("job");
  const listView = quote === "supplier" ? "order" : pickedView;
  const showLines = hasPrices && quote !== "customer";
  const markupPct = quote === "dealer" ? markups.dealer : quote === "customer" ? markups.customer : 0;
  const quoteTotal = cost ? Math.round(cost.total * (1 + markupPct / 100) * 100) / 100 : 0;

  const back = () => (router.canGoBack() ? router.back() : router.replace("/planner"));

  const flash = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };

  const onExport = async () => {
    if (!plan || exporting) return;
    setExporting(true);
    try {
      await exportBlueprintPdf(plan, colors, customer || undefined, cost ? prices : undefined, quote, markupPct);
    } catch {
      flash("Could not create PDF. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const onSave = async (customer: string, asNew: boolean) => {
    if (!plan) return;
    const summary = buildSummary(plan);
    const params = saveParams(p, plan);
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await saveBuild(authFetch, { customer, summary, params }, asNew ? undefined : buildId);
      noteSave({ prevId: buildId, id: saved.id, customer: saved.customer });
      const updated = !asNew && !!buildId;
      setBuildId(saved.id);
      setCustomer(saved.customer);
      setSheetOpen(false);
      flash(`${updated ? "Updated" : "Saved"} for ${saved.customer}`);
    } catch {
      flash("Could not save. Try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (needsFirstPayment) return <Redirect href="/subscribe" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar
          extra={
            plan && !guest
              ? [
                  // Saving (new or existing builds) is done with the blue Save button at the bottom.
                  { key: "pdf", label: exporting ? "Creating PDF..." : "Export PDF", icon: "file-pdf-box", testID: "export-pdf-button", onPress: onExport },
                ]
              : []
          }
        >
          <BackButton testID="back-to-entry-button" onPress={back} />
        </TopBar>
        <ScreenTitle testID="results-title">BLUEPRINT</ScreenTitle>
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
            <>
            {quote !== "supplier" && (
            <View style={s.viewToggle}>
              <Segmented
                label="MATERIAL LIST"
                testID="list-view-toggle"
                options={[
                  { label: "By job", value: "job" },
                  { label: "Order list", value: "order" },
                ]}
                value={listView}
                onChange={setListView}
              />
            </View>
            )}
            {listView === "order" ? (
              <View style={s.group} testID="order-list">
                <View style={s.groupHead}>
                  <Text style={s.groupTitle}>{quote === "supplier" ? "Supplier quote" : "Order list"}</Text>
                  <Text style={s.groupCount}>Qty</Text>
                </View>
                {orderList(plan.groups, prices).map((o, idx) => (
                  <View key={o.key} style={[s.row, idx > 0 && s.rowDivider]} testID={`order-${o.key}`}>
                    <View style={s.rowLeft}>
                      <Text style={s.rowName}>{o.label}</Text>
                      <Text style={s.rowSpec}>For: {o.usedFor.join(", ")}</Text>
                    </View>
                    <View style={s.rowRight}>
                      <Text style={s.rowQty}>
                        {o.qty}
                        <Text style={s.rowUnit}> {o.unit}</Text>
                      </Text>
                      {showLines && o.cost > 0 && (
                        <Text style={s.rowCost}>
                          {money(o.cost)}
                          {quote === "supplier" && <Text style={s.rowUnit}> @ {money(o.cost / o.qty)}</Text>}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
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
                  <View style={s.rowRight}>
                    <Text style={s.rowQty} testID={`material-${it.key}-qty`}>
                      {it.qty}
                      <Text style={s.rowUnit}> {it.unit}</Text>
                    </Text>
                    {showLines && !!priceOf(prices, it) && (
                      <Text style={s.rowCost} testID={`material-${it.key}-cost`}>
                        {money(priceOf(prices, it)! * it.qty)}
                        <Text style={s.rowUnit}> @ {money(priceOf(prices, it)!)}</Text>
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
            ))
            )}
            </>
          )}
          {cost && (
            <View style={s.totalCard} testID="materials-total">
              <Segmented
                label="QUOTE TYPE"
                testID="quote-toggle"
                options={[
                  { label: "Dealer", value: "dealer" },
                  { label: "Customer", value: "customer" },
                  { label: "Supplier", value: "supplier" },
                ]}
                value={quote}
                onChange={setQuote}
              />
              <Text style={s.totalNote} testID="quote-note">
                {quote === "dealer"
                  ? "Line prices and total, for the office."
                  : quote === "customer"
                    ? "Total only. Export PDF to give the customer a quote without line prices."
                    : "Like boards combined into one line each, at cost with no markup. Export PDF to send to your supplier."}
              </Text>
              {quote === "dealer" && markupPct > 0 && (
                <>
                  <View style={s.totalLine}>
                    <Text style={s.totalNote}>Material cost</Text>
                    <Text style={s.totalNote} testID="materials-subtotal">{money(cost.total)}</Text>
                  </View>
                  <View style={s.totalLine}>
                    <Text style={s.totalNote}>Markup {markupPct}%</Text>
                    <Text style={s.totalNote} testID="materials-markup">{money(quoteTotal - cost.total)}</Text>
                  </View>
                </>
              )}
              <Text style={s.totalLabel}>{quote === "dealer" ? (markupPct > 0 ? "Dealer total" : "Estimated material cost") : quote === "supplier" ? "Supplier total" : "Estimated total"}</Text>
              <Text style={s.totalValue} testID="materials-total-value">{money(quoteTotal)}</Text>
              {cost.priced < cost.lines && (
                <Text style={[s.totalNote, quote === "customer" && s.totalWarn]} testID="materials-unpriced-note">
                  {quote !== "customer"
                    ? `${cost.lines - cost.priced} of ${cost.lines} items have no price yet`
                    : `Heads up: ${cost.lines - cost.priced} of ${cost.lines} items have no price, so this total is low. Add them in Pricing before sending.`}
                </Text>
              )}
            </View>
          )}
          <Text style={s.disclaimer}>Estimates only. Spans assume #2 pressure-treated pine, 40 psf live load. Verify with local building codes before purchase.</Text>
        </ScrollView>
      )}

      {(toast || (plan && !guest)) && (
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          {toast && (
            <View style={s.toast} testID="save-toast">
              <Text style={s.toastText}>{toast}</Text>
            </View>
          )}
          {plan && !guest && (
            // Same blue Save as the planner: updates an existing build in place, or asks for a name first.
            <BigButton testID="results-save-button" label={saving ? "Saving…" : buildId ? "Save changes" : "Save build"} variant="info" onPress={() => (buildId && customer ? onSave(customer, false) : setSheetOpen(true))} />
          )}
        </View>
      )}
      <SaveBuildSheet key={`${sheetOpen}-${customer}`} visible={sheetOpen} initialName={customer} canUpdate={!!buildId} onClose={() => setSheetOpen(false)} onSave={onSave} saving={saving} />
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
  backPressed: { opacity: 0.6 },
  kicker: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2, paddingHorizontal: 4 },
  scroll: { paddingBottom: 32 },
  summary: { flexDirection: "row", gap: 8, marginHorizontal: 16, marginBottom: 12 },
  stat: { flex: 1, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  statLabel: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  statValue: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 20, color: c.onSurface, marginTop: 4 },
  warnBox: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: c.warningSoft, gap: 6 },
  warnText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19 },
  group: { marginTop: 16, marginHorizontal: 16, borderRadius: 20, overflow: "hidden", backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  viewToggle: { marginTop: 16, marginHorizontal: 16 },
  groupHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  groupTitle: { fontFamily: fonts.display, fontSize: 17, color: c.onSurface },
  groupCount: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  rowLeft: { flex: 1 },
  rowName: { fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  rowSpec: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 2 },
  rowQty: { fontFamily: fonts.mono, fontSize: 20, color: c.brand },
  rowRight: { alignItems: "flex-end" },
  rowCost: { fontFamily: fonts.mono, fontSize: 13, color: c.onSurface, marginTop: 2 },
  totalCard: { marginTop: 16, marginHorizontal: 16, padding: 16, borderRadius: 20, backgroundColor: c.brandTertiary, gap: 4 },
  totalLabel: { fontFamily: fonts.textBold, fontSize: 14, color: c.onBrandTertiary },
  totalValue: { fontFamily: fonts.mono, fontSize: 28, color: c.onBrandTertiary },
  totalLine: { flexDirection: "row", justifyContent: "space-between" },
  totalWarn: { fontFamily: fonts.textBold, color: c.error },
  totalNote: { fontFamily: fonts.text, fontSize: 12, color: c.onBrandTertiary },
  rowUnit: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  disclaimer: { fontFamily: fonts.text, fontSize: 12, color: c.muted, padding: 20, lineHeight: 18 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyText: { fontFamily: fonts.text, fontSize: 16, color: c.muted },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surface },
  locked: { marginTop: 16, marginHorizontal: 16, padding: 16, borderRadius: 20, backgroundColor: c.brandTertiary, gap: 6 },
  lockedTitle: { fontFamily: fonts.display, fontSize: 17, color: c.onBrandTertiary },
  lockedText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19 },
  flex1: { flex: 1 },
  toast: { alignSelf: "center", backgroundColor: c.surfaceInverse, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999 },
  toastText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurfaceInverse },
}));
