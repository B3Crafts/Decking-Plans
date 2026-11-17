import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { deleteBuild, listBuilds, SavedBuild, saveBuild } from "@/src/builds";
import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function SavedScreen() {
  const { status, full } = useSession();
  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (!full) return <Redirect href="/" />;
  return <SavedList />;
}

function SavedList() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [builds, setBuilds] = useState<SavedBuild[] | null>(null);
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      listBuilds().then(setBuilds);
    }, []),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (builds ?? []).filter((b) => !q || b.customer.toLowerCase().includes(q));
  }, [builds, query]);

  const edit = (b: SavedBuild) => router.dismissTo({ pathname: "/", params: { ...b.params, bid: b.id, cn: b.customer } });

  const duplicate = async (b: SavedBuild) => {
    await saveBuild({ customer: `${b.customer} (copy)`, summary: b.summary, params: b.params });
    setBuilds(await listBuilds());
  };

  const remove = async (id: string) => {
    await deleteBuild(id);
    setConfirmId(null);
    setBuilds(await listBuilds());
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Text style={s.kicker}>STORED ON THIS DEVICE</Text>
        <Text style={s.title} testID="saved-title">SAVED BUILDS</Text>
        <TextInput
          testID="saved-search-input"
          value={query}
          onChangeText={setQuery}
          placeholder="SEARCH CUSTOMER"
          placeholderTextColor={colors.muted}
          style={s.search}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(b) => b.id}
        contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          builds ? (
            <View style={s.empty} testID="saved-empty">
              <Text style={s.emptyTitle}>{builds.length ? "NO MATCHES." : "NO SAVED BUILDS YET."}</Text>
              <Text style={s.emptyText}>Generate a blueprint and tap SAVE to store it under a customer name.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={s.card} testID={`saved-build-${item.id}`}>
          <View style={s.row}>
            <Pressable
              style={({ pressed }) => [s.rowMain, pressed && s.rowPressed]}
              testID={`open-build-${item.id}`}
              onPress={() => router.push({ pathname: "/results", params: { ...item.params, bid: item.id, cn: item.customer } })}
            >
              <Text style={s.customer} numberOfLines={1}>{item.customer}</Text>
              <Text style={s.summary} numberOfLines={2}>{item.summary}</Text>
              <Text style={s.date}>{new Date(item.savedAt).toLocaleDateString()}</Text>
            </Pressable>
            {confirmId === item.id ? (
              <View style={s.confirm}>
                <Pressable testID={`confirm-delete-${item.id}`} style={s.delBtn} onPress={() => remove(item.id)}>
                  <Text style={s.delText}>DELETE</Text>
                </Pressable>
                <Pressable testID={`cancel-delete-${item.id}`} style={s.cancelBtn} onPress={() => setConfirmId(null)}>
                  <Text style={s.cancelText}>KEEP</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable testID={`delete-build-${item.id}`} style={s.trash} onPress={() => setConfirmId(item.id)}>
                <MaterialDesignIcons name="trash-can-outline" size={22} color={colors.onSurface} />
              </Pressable>
            )}
          </View>
          <View style={s.actions}>
            <Pressable testID={`edit-build-${item.id}`} style={({ pressed }) => [s.action, pressed && s.rowPressed]} onPress={() => edit(item)}>
              <MaterialDesignIcons name="pencil-outline" size={18} color={colors.onSurface} />
              <Text style={s.actionText}>EDIT</Text>
            </Pressable>
            <Pressable testID={`duplicate-build-${item.id}`} style={({ pressed }) => [s.action, s.actionBorder, pressed && s.rowPressed]} onPress={() => duplicate(item)}>
              <MaterialDesignIcons name="content-copy" size={18} color={colors.onSurface} />
              <Text style={s.actionText}>DUPLICATE</Text>
            </Pressable>
          </View>
          </View>
        )}
      />

      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <BigButton testID="saved-back-button" label="BACK TO ENTRY" variant="dark" onPress={back} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  kicker: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, letterSpacing: 1.5 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  search: { marginTop: 12, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 14, paddingHorizontal: 12, minHeight: 48 },
  list: { paddingVertical: 16, paddingHorizontal: 16, gap: 12, flexGrow: 1 },
  card: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  row: { flexDirection: "row" },
  actions: { flexDirection: "row", borderTopWidth: 2, borderColor: c.border },
  action: { flex: 1, flexDirection: "row", gap: 6, minHeight: 44, alignItems: "center", justifyContent: "center" },
  actionBorder: { borderLeftWidth: 2, borderColor: c.border },
  actionText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  rowMain: { flex: 1, padding: 12 },
  rowPressed: { backgroundColor: c.surfaceTertiary },
  customer: { fontFamily: fonts.display, fontSize: 20, fontWeight: "900", color: c.onSurface },
  summary: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 4 },
  date: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, marginTop: 6 },
  trash: { width: 52, alignItems: "center", justifyContent: "center", borderLeftWidth: 2, borderColor: c.border },
  confirm: { borderLeftWidth: 2, borderColor: c.border },
  delBtn: { flex: 1, paddingHorizontal: 12, justifyContent: "center", backgroundColor: c.brandPrimary },
  delText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onBrandPrimary },
  cancelBtn: { flex: 1, paddingHorizontal: 12, justifyContent: "center", borderTopWidth: 2, borderColor: c.border },
  cancelText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface },
  empty: { flex: 1, alignItems: "flex-start", justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: fonts.display, fontSize: 22, fontWeight: "900", color: c.onSurface },
  emptyText: { fontFamily: fonts.mono, fontSize: 13, color: c.muted },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surface },
}));
