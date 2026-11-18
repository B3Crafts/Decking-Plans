import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, Segmented } from "@/src/components/ui";
import { PromoPanel } from "@/src/components/PromoPanel";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Req = { username: string; name: string; email: string; business: string; created_at: string; level?: string };
type ManagedUser = Req & { tier: string; access_request: string; team?: string };
type Tab = "requests" | "users" | "promos";

// Admin page: pending full-access requests (approve / deny) and all accounts (grant / remove full access).
export default function NotificationsScreen() {
  const { status, user } = useSession();
  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (user?.role !== "admin") return <Redirect href="/" />;
  return <AdminScreen />;
}

function AdminScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { authFetch } = useSession();
  const [tab, setTab] = useState<Tab>("requests");
  const [requests, setRequests] = useState<Req[] | null>(null);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, u] = await Promise.all([authFetch("/api/admin/requests"), authFetch("/api/admin/users")]);
      if (!r.ok || !u.ok) throw new Error();
      setRequests(await r.json());
      setUsers(await u.json());
      setError(null);
    } catch {
      setError("COULD NOT LOAD. PULL TO RETRY.");
      setRequests((cur) => cur ?? []);
      setUsers((cur) => cur ?? []);
    }
  }, [authFetch]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const act = async (path: string, username: string, message: string, method = "POST") => {
    if (busy) return;
    setBusy(username);
    try {
      const res = await authFetch(path, { method });
      if (!res.ok && res.status !== 404) throw new Error();
      setDone(message);
      await load();
    } catch {
      setError("ACTION FAILED. TRY AGAIN.");
    } finally {
      setBusy(null);
    }
  };

  const decide = (username: string, decision: "approve" | "deny") =>
    act(`/api/admin/requests/${encodeURIComponent(username)}/${decision}`, username, `@${username} · ${decision === "approve" ? "approved for full access" : "denied"}`);

  const setAccess = (username: string, action: "grant" | "revoke") =>
    act(`/api/admin/users/${encodeURIComponent(username)}/${action}`, username, `@${username} · ${action === "grant" ? "full access granted" : "full access removed"}`);

  const removeUser = (username: string) => {
    setConfirmDelete(null);
    return act(`/api/admin/users/${encodeURIComponent(username)}`, username, `@${username} · account deleted`, "DELETE");
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const data: (Req | ManagedUser)[] | null = tab === "requests" ? requests : users;

  const statusLabel = (u: ManagedUser) =>
    u.tier === "full" ? "FULL ACCESS" : u.access_request === "pending" ? "PENDING" : u.access_request === "revoked" ? "REMOVED" : u.access_request === "denied" ? "DENIED" : "GUEST";

  const renderRequest = (item: Req) => (
    <View style={s.card} testID={`request-${item.username}`}>
      <Text style={s.name}>{item.name}</Text>
      <Text style={s.meta}>@{item.username}</Text>
      <Text style={s.meta}>{item.email}</Text>
      {!!item.business && <Text style={s.meta}>{item.business}</Text>}
      <Text style={s.date}>{item.level === "member" ? "MEMBER" : "LEADER"} REQUEST · {new Date(item.created_at).toLocaleDateString()}</Text>
      <View style={s.actions}>
        <Pressable testID={`deny-${item.username}`} disabled={!!busy} onPress={() => decide(item.username, "deny")} style={({ pressed }) => [s.btn, s.denyBtn, pressed && s.pressed]}>
          <Text style={s.denyText}>DENY</Text>
        </Pressable>
        <Pressable testID={`approve-${item.username}`} disabled={!!busy} onPress={() => decide(item.username, "approve")} style={({ pressed }) => [s.btn, s.approveBtn, pressed && s.pressed]}>
          <Text style={s.approveText}>{busy === item.username ? "..." : "APPROVE"}</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderUser = (item: ManagedUser) => {
    const full = item.tier === "full";
    return (
      <View style={s.card} testID={`user-${item.username}`}>
        <View style={s.userHead}>
          <Text style={[s.name, s.flex1]} numberOfLines={1}>{item.name || item.username}</Text>
          <View style={[s.badge, full && s.badgeFull]}>
            <Text style={[s.badgeText, full && s.badgeTextFull]} testID={`user-status-${item.username}`}>{statusLabel(item)}</Text>
          </View>
        </View>
        <Text style={s.meta}>@{item.username}{item.level ? ` · ${item.level === "member" ? "Member" : "Leader"}` : ""}{item.team ? ` · team @${item.team}` : ""}</Text>
        {!!item.email && <Text style={s.meta}>{item.email}</Text>}
        {!!item.business && <Text style={s.meta}>{item.business}</Text>}
        <View style={s.actions}>
          {full ? (
            <Pressable testID={`revoke-${item.username}`} disabled={!!busy} onPress={() => setAccess(item.username, "revoke")} style={({ pressed }) => [s.btn, s.denyBtn, pressed && s.pressed]}>
              <Text style={s.denyText}>{busy === item.username ? "..." : "REMOVE FULL ACCESS"}</Text>
            </Pressable>
          ) : (
            <Pressable testID={`grant-${item.username}`} disabled={!!busy} onPress={() => setAccess(item.username, "grant")} style={({ pressed }) => [s.btn, s.approveBtn, pressed && s.pressed]}>
              <Text style={s.approveText}>{busy === item.username ? "..." : "GIVE FULL ACCESS"}</Text>
            </Pressable>
          )}
        </View>
        {confirmDelete === item.username ? (
          <View style={s.confirmBox} testID={`confirm-delete-box-${item.username}`}>
            <Text style={s.confirmText}>DELETE THIS ACCOUNT? THEY WILL BE SIGNED OUT AND WON&apos;T BE ABLE TO LOG IN.</Text>
            <View style={s.actions}>
              <Pressable testID={`cancel-delete-user-${item.username}`} onPress={() => setConfirmDelete(null)} style={({ pressed }) => [s.btn, s.denyBtn, pressed && s.pressed]}>
                <Text style={s.denyText}>KEEP</Text>
              </Pressable>
              <Pressable testID={`confirm-delete-user-${item.username}`} disabled={!!busy} onPress={() => removeUser(item.username)} style={({ pressed }) => [s.btn, s.deleteBtn, pressed && s.pressed]}>
                <Text style={s.deleteText}>{busy === item.username ? "..." : "DELETE"}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable testID={`delete-user-${item.username}`} disabled={!!busy} onPress={() => setConfirmDelete(item.username)} style={({ pressed }) => [s.deleteLink, pressed && s.pressed]} hitSlop={4}>
            <MaterialDesignIcons name="trash-can-outline" size={18} color={colors.error} />
            <Text style={s.deleteLinkText}>DELETE ACCOUNT</Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Text style={s.kicker}>ADMIN</Text>
        <Text style={s.title} testID="notifications-title">NOTIFICATIONS</Text>
      </View>
      <Segmented
        testID="admin-tabs"
        label="VIEW"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setDone(null);
        }}
        options={[
          { label: `REQUESTS${requests?.length ? ` (${requests.length})` : ""}`, value: "requests" as Tab },
          { label: "USERS", value: "users" as Tab },
          { label: "PROMOS", value: "promos" as Tab },
        ]}
      />
      {tab === "promos" && <PromoPanel />}
      {done && tab !== "promos" && (
        <View style={s.banner} testID="notifications-done">
          <Text style={s.bannerText}>{done}</Text>
        </View>
      )}
      {error && tab !== "promos" && (
        <View style={s.errorBox} testID="notifications-error">
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}
      {tab === "promos" ? null : data === null ? (
        <ActivityIndicator style={s.loader} color={colors.brand} testID="notifications-loading" />
      ) : (
        <FlatList<Req | ManagedUser>
          data={data}
          keyExtractor={(r) => r.username}
          contentContainerStyle={s.list}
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
            <View style={s.empty} testID={tab === "requests" ? "notifications-empty" : "users-empty"}>
              <Text style={s.emptyTitle}>{tab === "requests" ? "NO PENDING REQUESTS." : "NO ACCOUNTS YET."}</Text>
              <Text style={s.emptyText}>{tab === "requests" ? "New accounts that ask for full access show up here." : "Accounts created through sign up show up here."}</Text>
            </View>
          }
          renderItem={({ item }) => (tab === "requests" ? renderRequest(item) : renderUser(item as ManagedUser))}
        />
      )}
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        <BigButton testID="notifications-back-button" label="BACK" variant="dark" onPress={back} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  kicker: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, letterSpacing: 1.5 },
  title: { fontFamily: fonts.display, fontSize: 36, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  banner: { margin: 16, marginBottom: 0, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  bannerText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse },
  errorBox: { margin: 16, marginBottom: 0, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error },
  loader: { marginTop: 48 },
  list: { padding: 16, gap: 12, flexGrow: 1 },
  card: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, padding: 12, gap: 2 },
  userHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex1: { flex: 1 },
  badge: { borderWidth: 2, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 2 },
  badgeFull: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  badgeText: { fontFamily: fonts.mono, fontSize: 11, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  badgeTextFull: { color: c.onBrandPrimary },
  name: { fontFamily: fonts.display, fontSize: 20, fontWeight: "900", color: c.onSurface },
  meta: { fontFamily: fonts.mono, fontSize: 13, color: c.muted },
  date: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, marginTop: 6 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  btn: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border },
  denyBtn: { backgroundColor: c.surface },
  approveBtn: { backgroundColor: c.brandPrimary },
  pressed: { opacity: 0.7 },
  denyText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  approveText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onBrandPrimary, letterSpacing: 1 },
  deleteBtn: { backgroundColor: c.error, borderColor: c.error },
  deleteText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onError, letterSpacing: 1 },
  deleteLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, marginTop: 8 },
  deleteLinkText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.error, letterSpacing: 1 },
  confirmBox: { marginTop: 12, padding: 12, borderWidth: 2, borderColor: c.error, backgroundColor: c.surface },
  confirmText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.error, lineHeight: 18 },
  empty: { flex: 1, justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: fonts.display, fontSize: 22, fontWeight: "900", color: c.onSurface },
  emptyText: { fontFamily: fonts.mono, fontSize: 13, color: c.muted },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surface },
}));
