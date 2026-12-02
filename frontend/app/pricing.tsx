import { Redirect, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { BackButton } from "@/src/components/BackButton";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BigButton } from "@/src/components/ui";
import { listBuilds } from "@/src/builds";
import { planFromParams } from "@/src/deck-params";
import { fonts } from "@/src/fonts";
import { fallbackPrice, legacyPriceKey, product, useTeamPrices } from "@/src/pricing";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Row = { key: string; name: string; spec: string; unit: string; legacy: string[] };

// Common decks so every usual item and stock length can be priced, even before the team has saved builds:
// every joist size across deck widths/depths of 6'-20', both board types, railings, stairs and several heights.
const BASE = { spos: "center", sw: "48", at: "1", sh: "rect" };
const FEET = [6, 8, 10, 12, 14, 16, 18, 20];
const SAMPLES = ["2x8", "2x10", "2x12"].flatMap((js, j) =>
  FEET.flatMap((wf, a) =>
    FEET.map((df, b) => ({
      ...BASE,
      js,
      w: String(wf * 12),
      d: String(df * 12),
      h: String([24, 36, 60, 96, 120][(a + b + j) % 5]),
      sp: ["12", "16", "24"][(a + j) % 3],
      bt: (a + b) % 2 ? "composite" : "wood",
      dl: ["enhance", "select", "transcend", "lineage", "signature", "tt-terrain", "tt-premier", "tt-prime", "tt-reserve", "tt-harvest"][(a + b + j) % 10],
      rx: (a + b + j) % 4 === 0 ? "1" : "",
      rl: ["none", "wood", "aluminum"][(a + b + j) % 3],
      ft: b % 2 ? "diamond" : "concrete",
      ss: ["none", "front", "left"][(a + 2 * b) % 3],
    })),
  ),
);

// Leader-only price list: one price per material item, shown with costs on the team's blueprints and PDFs.
export default function PricingScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status, user, full, authFetch } = useSession();
  const { prices, setPrices, markups, setMarkups, canEdit, loaded } = useTeamPrices();
  const [markupDraft, setMarkupDraft] = useState({ dealer: "", customer: "" });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [builds, setBuilds] = useState<Record<string, string>[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [unpricedOnly, setUnpricedOnly] = useState(false);

  useEffect(() => {
    if (status !== "user" || !full) return;
    listBuilds(authFetch)
      .then((list) => setBuilds(list.map((b) => b.params)))
      .catch(() => {});
  }, [status, full, authFetch]);

  useEffect(() => {
    setMarkupDraft({ dealer: markups.dealer ? String(markups.dealer) : "", customer: markups.customer ? String(markups.customer) : "" });
  }, [markups]);

  // One row per real product (the same board or box is priced once), grouped where it is first used,
  // with the material-list lines it covers, e.g. "2x8 x 16' lumber — Used for: Rim joists, Ledger board".
  const groups = useMemo(() => {
    const out = new Map<string, Map<string, Row & { uses: Set<string> }>>();
    const where = new Map<string, string>(); // product key -> group title
    for (const p of [...builds, ...SAMPLES]) {
      const plan = planFromParams(p, false);
      plan?.groups.forEach((g) => {
        g.items.forEach((it) => {
          const { key, label } = product(it);
          const title = where.get(key) ?? g.title;
          where.set(key, title);
          const rows = out.get(title) ?? new Map();
          const row = rows.get(key) ?? { key, name: label, spec: "", unit: it.unit === "pcs" ? "each" : `per ${it.unit}`, legacy: [], uses: new Set<string>() };
          row.uses.add(it.name.replace(/^(Top|Middle|Bottom) landing /, "Landing "));
          const old = legacyPriceKey(it);
          if (old !== key && !row.legacy.includes(old)) row.legacy.push(old);
          rows.set(key, row);
          out.set(title, rows);
        });
      });
    }
    return [...out.entries()].map(([title, rows]) => ({
      title,
      rows: [...rows.values()]
        .map(({ uses, ...r }) => ({ ...r, spec: `Used for: ${[...uses].join(", ")}` }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    }));
  }, [builds]);

  // Prices saved before products were merged: carry them over, and flag rows whose old lines had different prices.
  const { start, conflicts } = useMemo(() => {
    const start: Record<string, number> = {};
    const conflicts = new Set<string>();
    const merged = new Set<string>();
    for (const g of groups)
      for (const r of g.rows) {
        r.legacy.forEach((k) => merged.add(k));
        if (prices[r.key]) {
          start[r.key] = prices[r.key];
          continue;
        }
        const olds = [...new Set(r.legacy.map((k) => prices[k]).filter((v) => v > 0))];
        if (olds.length) start[r.key] = Math.max(...olds);
        else {
          const fb = fallbackPrice(prices, r.key); // e.g. a composite board priced before Trex lines
          if (fb) start[r.key] = fb;
        }
        if (olds.length > 1) conflicts.add(r.key);
      }
    // Keep any other saved prices (e.g. items only in deleted builds) untouched.
    for (const [k, v] of Object.entries(prices)) if (!merged.has(k) && !(k in start)) start[k] = v;
    return { start, conflicts };
  }, [groups, prices]);

  useEffect(() => {
    setDrafts(Object.fromEntries(Object.entries(start).map(([k, v]) => [k, v.toFixed(2)])));
  }, [start]);

  // Search: every typed word must appear in the item name, size/spec or group (e.g. "2x10 12" or "screws").
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length && !unpricedOnly) return groups;
    // "Unpriced only" uses the saved prices, so a row stays put while you type its price and drops off after saving.
    return groups
      .map((g) => ({
        ...g,
        rows: g.rows.filter((r) => (!unpricedOnly || !start[r.key]) && words.every((w) => `${r.name} ${r.spec} ${g.title}`.toLowerCase().includes(w))),
      }))
      .filter((g) => g.rows.length);
  }, [groups, query, unpricedOnly, start]);
  const unpricedCount = useMemo(() => groups.reduce((n, g) => n + g.rows.filter((r) => !start[r.key]).length, 0), [groups, start]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(t);
  }, [msg]);

  if (status === "loading") return <View style={s.root} />;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (user?.level !== "leader" || !full) return <Redirect href="/" />;

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const priced = Object.values(drafts).filter((v) => Number(v) > 0).length;

  const pct = (v: string) => Math.min(1000, Math.max(0, Math.round((Number(v) || 0) * 100) / 100));

  const save = async () => {
    if (saving) return;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(drafts)) {
      const n = Number(v.replace(/[$,\s]/g, ""));
      if (n > 0) out[k] = Math.round(n * 100) / 100;
    }
    setSaving(true);
    try {
      const r = await authFetch("/api/team/prices", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prices: out, dealer_markup: pct(markupDraft.dealer), customer_markup: pct(markupDraft.customer) }) });
      if (!r.ok) throw new Error();
      const d = await r.json();
      setPrices(d.prices ?? {});
      setMarkups({ dealer: Number(d.dealer_markup) || 0, customer: Number(d.customer_markup) || 0 });
      setMsg("Prices saved");
    } catch {
      setMsg("Could not save prices. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          <BackButton testID="pricing-back-button" onPress={back} />
        </TopBar>
        <ScreenTitle testID="pricing-title">PRICING</ScreenTitle>
        <Text style={s.sub}>Set a price per item. Your team sees costs on blueprints and PDFs. Leave blank to skip an item.</Text>
        <View style={s.search}>
          <MaterialDesignIcons name="magnify" size={22} color={colors.muted} />
          <TextInput
            testID="pricing-search-input"
            value={query}
            onChangeText={setQuery}
            placeholder="Search items, e.g. 2x10 12 or screws"
            placeholderTextColor={colors.muted}
            style={s.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="never"
          />
          {!!query && (
            <Pressable testID="pricing-search-clear" onPress={() => setQuery("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
              <MaterialDesignIcons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <View style={s.filterRow}>
          <Text style={s.filterText}>Show unpriced only{loaded ? ` (${unpricedCount})` : ""}</Text>
          <Switch
            testID="pricing-unpriced-switch"
            value={unpricedOnly}
            onValueChange={setUnpricedOnly}
            trackColor={{ true: colors.brand, false: colors.surfaceTertiary }}
            thumbColor={colors.surface}
            accessibilityLabel="Show unpriced items only"
          />
        </View>
      </View>
      {!loaded || !canEdit ? (
        <ActivityIndicator style={s.loading} color={colors.brand} />
      ) : (
        <KeyboardAwareScrollView contentContainerStyle={{ paddingBottom: 24 }} bottomOffset={24} keyboardShouldPersistTaps="handled">
          <View style={s.group} testID="pricing-markups">
            <Text style={s.groupTitle}>Markup</Text>
            {(["dealer", "customer"] as const).map((k, i) => (
              <View key={k} style={[s.row, i > 0 && s.rowDivider]}>
                <View style={s.rowLeft}>
                  <Text style={s.rowName}>{k === "dealer" ? "Dealer markup" : "Customer markup"}</Text>
                  <Text style={s.rowSpec}>{k === "dealer" ? "Added to the Dealer quote total" : "Added to the Customer quote total"}</Text>
                </View>
                <View style={s.priceBox}>
                  <TextInput
                    testID={`markup-input-${k}`}
                    value={markupDraft[k]}
                    onChangeText={(v) => setMarkupDraft((d) => ({ ...d, [k]: v.replace(/[^0-9.]/g, "") }))}
                    placeholder="0"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    style={s.priceInput}
                    maxLength={6}
                  />
                  <Text style={s.dollar}>%</Text>
                </View>
                <Text style={s.unit}>of cost</Text>
              </View>
            ))}
          </View>
          {shown.length === 0 && (
            <Text style={s.empty} testID="pricing-search-empty">
              {unpricedOnly && !query.trim() ? "Every item has a price. Nice work!" : `No ${unpricedOnly ? "unpriced " : ""}items match “${query.trim()}”.`}
            </Text>
          )}
          {shown.map((g) => (
            <View key={g.title} style={s.group} testID={`pricing-group-${g.title.toLowerCase()}`}>
              <Text style={s.groupTitle}>{g.title.charAt(0) + g.title.slice(1).toLowerCase()}</Text>
              {g.rows.map((r, i) => (
                <View key={r.key} style={[s.row, i > 0 && s.rowDivider]}>
                  <View style={s.rowLeft}>
                    <Text style={s.rowName}>{r.name}</Text>
                    <Text style={s.rowSpec}>{r.spec}</Text>
                    {conflicts.has(r.key) && (
                      <Text style={s.check} testID={`price-check-${r.key}`}>Check price: these lines had different prices</Text>
                    )}
                  </View>
                  <View style={s.priceBox}>
                    <Text style={s.dollar}>$</Text>
                    <TextInput
                      testID={`price-input-${r.key}`}
                      value={drafts[r.key] ?? ""}
                      onChangeText={(v) => setDrafts((d) => ({ ...d, [r.key]: v.replace(/[^0-9.]/g, "") }))}
                      placeholder="0.00"
                      placeholderTextColor={colors.muted}
                      keyboardType="decimal-pad"
                      style={s.priceInput}
                      maxLength={9}
                    />
                  </View>
                  <Text style={s.unit}>{r.unit}</Text>
                </View>
              ))}
            </View>
          ))}
        </KeyboardAwareScrollView>
      )}
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        {!!msg && <Text style={s.msg} testID="pricing-message">{msg}</Text>}
        <BigButton testID="pricing-save-button" label={saving ? "Saving…" : `Save prices${priced ? ` (${priced})` : ""}`} variant="info" onPress={save} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  sub: { fontFamily: fonts.text, fontSize: 14, lineHeight: 19, color: c.muted, marginTop: 4 },
  loading: { marginTop: 48 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, minHeight: 48, borderRadius: 14, borderWidth: 2, borderColor: c.muted, backgroundColor: c.surfaceSecondary, paddingHorizontal: 12 },
  searchInput: { flex: 1, fontFamily: fonts.text, fontSize: 16, color: c.onSurface, paddingVertical: 10 },
  filterRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, marginTop: 4 },
  filterText: { fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  empty: { fontFamily: fonts.text, fontSize: 15, color: c.muted, textAlign: "center", marginTop: 32, paddingHorizontal: 24 },
  group: { marginTop: 16, marginHorizontal: 16, borderRadius: 20, backgroundColor: c.surfaceSecondary, paddingTop: 12, overflow: "hidden" },
  groupTitle: { fontFamily: fonts.display, fontSize: 17, color: c.onSurface, paddingHorizontal: 16, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  rowLeft: { flex: 1 },
  rowName: { fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  rowSpec: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 2 },
  check: { fontFamily: fonts.textBold, fontSize: 12, color: c.error, marginTop: 4 },
  priceBox: { flexDirection: "row", alignItems: "center", width: 104, minHeight: 44, borderRadius: 12, borderWidth: 2, borderColor: c.muted, backgroundColor: c.surface, paddingHorizontal: 8 },
  dollar: { fontFamily: fonts.mono, fontSize: 16, color: c.muted },
  priceInput: { flex: 1, minWidth: 0, fontFamily: fonts.mono, fontSize: 16, color: c.onSurface, paddingVertical: 8, paddingLeft: 2 },
  unit: { width: 52, fontFamily: fonts.text, fontSize: 12, color: c.muted },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surface },
  msg: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface, textAlign: "center" },
}));
