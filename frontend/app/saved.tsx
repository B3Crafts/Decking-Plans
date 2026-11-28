import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BackButton } from "@/src/components/BackButton";
import { deleteBuild, listBuilds, SavedBuild, saveBuild } from "@/src/builds";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";

export default function SavedScreen() {
  const { status, full } = useSession();
  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (!full) return <Redirect href="/" />;
  return <SavedList />;
}

type SortKey = "newest" | "oldest" | "name";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Newest" },
  { key: "oldest", label: "Oldest" },
  { key: "name", label: "Name A–Z" },
];

const PREFS_KEY = "saved_builds_prefs";

function SavedList() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { authFetch, user } = useSession();
  const [builds, setBuilds] = useState<SavedBuild[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [mineOnly, setMineOnly] = useState(false);
  const onTeam = user?.level === "leader" || !!user?.team;

  // Remember the sort order and "My builds only" choice between visits (per device).
  useEffect(() => {
    storage.getItem(PREFS_KEY, "{}").then((raw) => {
      try {
        const p = JSON.parse(String(raw));
        if (SORTS.some((o) => o.key === p.sort)) setSort(p.sort);
        if (typeof p.mineOnly === "boolean") setMineOnly(p.mineOnly);
      } catch {}
    });
  }, []);
  const savePrefs = (next: { sort: SortKey; mineOnly: boolean }) => storage.setItem(PREFS_KEY, JSON.stringify(next));
  const pickSort = (k: SortKey) => {
    setSort(k);
    savePrefs({ sort: k, mineOnly });
  };
  const toggleMine = (v: boolean) => {
    setMineOnly(v);
    savePrefs({ sort, mineOnly: v });
  };
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBuilds(await listBuilds(authFetch));
      setError(null);
    } catch {
      setError("Couldn't load saved builds. Pull down to try again.");
      setBuilds((b) => b ?? []);
    }
  }, [authFetch]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (builds ?? [])
      .filter((b) => !mineOnly || b.owner === user?.username)
      .filter((b) => !q || [b.customer, b.summary, b.owner].some((t) => t.toLowerCase().includes(q)));
    const byName = (a: SavedBuild, b: SavedBuild) => a.customer.localeCompare(b.customer, undefined, { sensitivity: "base", numeric: true });
    return [...list].sort((a, b) =>
      sort === "name" ? byName(a, b) : sort === "oldest" ? a.savedAt.localeCompare(b.savedAt) : b.savedAt.localeCompare(a.savedAt),
    );
  }, [builds, query, sort, mineOnly, user?.username]);

  const edit = (b: SavedBuild) => router.dismissTo({ pathname: "/planner", params: { ...b.params, bid: b.id, cn: b.customer } });

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      await load();
    } catch {
      setError(msg);
    }
  };

  const duplicate = (b: SavedBuild) => run(() => saveBuild(authFetch, { customer: `${b.customer} (copy)`, summary: b.summary, params: b.params }), "Couldn't duplicate. Try again.");

  const remove = (id: string) => {
    setConfirmId(null);
    return run(() => deleteBuild(authFetch, id), "Couldn't delete. Try again.");
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          <BackButton testID="saved-back-button" onPress={back} />
        </TopBar>
        <ScreenTitle testID="saved-title">SAVED BUILDS</ScreenTitle>
        <Text style={s.kicker}>{user?.level === "member" && !user?.team ? "Join a team to see your teammates' builds" : "Shared with everyone on your team"}</Text>
        <View style={s.search}>
          <MaterialDesignIcons name="magnify" size={20} color={colors.muted} />
          <TextInput testID="saved-search-input" value={query} onChangeText={setQuery} placeholder="Search name, notes or teammate" placeholderTextColor={colors.muted} style={s.searchInput} />
          {!!query && (
            <Pressable testID="saved-search-clear" onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search">
              <MaterialDesignIcons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <View style={s.sortRow} testID="saved-sort">
          <Text style={s.sortLabel}>Sort</Text>
          {SORTS.map((o) => (
            <Pressable
              key={o.key}
              testID={`saved-sort-${o.key}`}
              onPress={() => pickSort(o.key)}
              style={({ pressed }) => [s.chip, sort === o.key && s.chipOn, pressed && s.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === o.key }}
            >
              <Text style={[s.chipText, sort === o.key && s.chipTextOn]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
        {onTeam && (
          <View style={s.toggleRow}>
            <Text style={s.toggleText}>{mineOnly ? "Showing only my builds" : "Showing all team builds"}</Text>
            <Switch
              testID="saved-mine-toggle"
              value={mineOnly}
              onValueChange={toggleMine}
              trackColor={{ false: colors.border, true: colors.brand }}
              thumbColor={colors.surface}
              accessibilityLabel="Show only my builds"
            />
          </View>
        )}
      </View>

      {error && (
        <View style={s.errorBox} testID="saved-error">
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}

      {builds === null ? (
        <ActivityIndicator style={s.loader} color={colors.brand} testID="saved-loading" />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(b) => b.id}
          contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.brand}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
          ListEmptyComponent={
            <View style={s.empty} testID="saved-empty">
              <Text style={s.emptyTitle}>{builds.length ? "No matches" : "No saved builds yet"}</Text>
              <Text style={s.emptyText}>Generate a blueprint and choose Save build from the menu to store it under a customer name.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={s.card} testID={`saved-build-${item.id}`}>
              <Pressable style={({ pressed }) => [s.rowMain, pressed && s.rowPressed]} testID={`open-build-${item.id}`} onPress={() => router.push({ pathname: "/results", params: { ...item.params, bid: item.id, cn: item.customer } })}>
                <View style={s.rowHead}>
                  <Text style={s.customer} numberOfLines={1}>{item.customer}</Text>
                  {item.shared && (
                    <View style={s.sharedTag} testID={`shared-tag-${item.id}`}>
                      <Text style={s.sharedText}>@{item.owner}</Text>
                    </View>
                  )}
                </View>
                <Text style={s.summary} numberOfLines={2}>{item.summary}</Text>
                <Text style={s.date} testID={`build-activity-${item.id}`}>
                  Last saved by {item.editedBy === user?.username ? "you" : `@${item.editedBy}`} · {new Date(item.savedAt).toLocaleDateString()}
                </Text>
              </Pressable>
              {confirmId === item.id ? (
                <View style={s.actions}>
                  <Pressable testID={`cancel-delete-${item.id}`} style={({ pressed }) => [s.action, pressed && s.rowPressed]} onPress={() => setConfirmId(null)}>
                    <Text style={s.actionText}>Keep</Text>
                  </Pressable>
                  <Pressable testID={`confirm-delete-${item.id}`} style={({ pressed }) => [s.action, s.actionBorder, pressed && s.rowPressed]} onPress={() => remove(item.id)}>
                    <Text style={[s.actionText, s.danger]}>Delete for everyone</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={s.actions}>
                  <Pressable testID={`edit-build-${item.id}`} style={({ pressed }) => [s.action, pressed && s.rowPressed]} onPress={() => edit(item)}>
                    <MaterialDesignIcons name="pencil-outline" size={18} color={colors.brand} />
                    <Text style={s.actionText}>Edit</Text>
                  </Pressable>
                  <Pressable testID={`duplicate-build-${item.id}`} style={({ pressed }) => [s.action, s.actionBorder, pressed && s.rowPressed]} onPress={() => duplicate(item)}>
                    <MaterialDesignIcons name="content-copy" size={18} color={colors.brand} />
                    <Text style={s.actionText}>Duplicate</Text>
                  </Pressable>
                  {!item.shared && (
                    <Pressable testID={`delete-build-${item.id}`} style={({ pressed }) => [s.action, s.actionBorder, pressed && s.rowPressed]} onPress={() => setConfirmId(item.id)} accessibilityLabel="Delete">
                      <MaterialDesignIcons name="trash-can-outline" size={18} color={colors.error} />
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12 },
  pressed: { opacity: 0.6 },
  kicker: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2, paddingHorizontal: 4 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, borderRadius: 12, backgroundColor: c.surfaceTertiary, paddingHorizontal: 12 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: c.onSurface, fontFamily: fonts.text, fontSize: 15 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 10, minHeight: 44, paddingHorizontal: 4 },
  toggleText: { flex: 1, fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface },
  sortRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 10 },
  sortLabel: { fontFamily: fonts.textBold, fontSize: 13, color: c.muted, marginRight: 2 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: c.surfaceTertiary },
  chipOn: { backgroundColor: c.brand },
  chipText: { fontFamily: fonts.textBold, fontSize: 13, color: c.onSurface },
  chipTextOn: { color: c.onBrand },
  errorBox: { marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, backgroundColor: c.errorSoft },
  errorText: { fontFamily: fonts.textBold, fontSize: 13, color: c.error },
  loader: { marginTop: 48 },
  list: { paddingHorizontal: 16, paddingTop: 4, gap: 12, flexGrow: 1 },
  card: { borderRadius: 20, overflow: "hidden", backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  rowMain: { padding: 16 },
  rowPressed: { backgroundColor: c.surfaceTertiary },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  customer: { flexShrink: 1, fontFamily: fonts.display, fontSize: 17, color: c.onSurface },
  sharedTag: { borderRadius: 999, backgroundColor: c.brandTertiary, paddingHorizontal: 8, paddingVertical: 2 },
  sharedText: { fontFamily: fonts.textBold, fontSize: 12, color: c.onBrandTertiary },
  summary: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 4, lineHeight: 18 },
  date: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 6 },
  actions: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  action: { flex: 1, flexDirection: "row", gap: 6, minHeight: 44, alignItems: "center", justifyContent: "center" },
  actionBorder: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  actionText: { fontFamily: fonts.textBold, fontSize: 14, color: c.brand },
  danger: { color: c.error },
  empty: { flex: 1, justifyContent: "center", gap: 8, paddingHorizontal: 8 },
  emptyTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  emptyText: { fontFamily: fonts.text, fontSize: 14, color: c.muted, lineHeight: 20 },
}));
