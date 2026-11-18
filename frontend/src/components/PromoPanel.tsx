import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";

import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Promo = { code: string; active: boolean; uses: number; created_at: string; max_uses?: number | null; recent: string[] };

// "" = no limit (null); invalid = false.
const parseLimit = (v: string): number | null | false => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return /^\d+$/.test(t) && n >= 1 && n <= 100000 ? n : false;
};

// Admin: create promo codes, turn them on/off, and see how many sign-ups used each one.
export function PromoPanel() {
  const s = useStyles();
  const { colors } = useTheme();
  const { authFetch } = useSession();
  const [promos, setPromos] = useState<Promo[] | null>(null);
  const [code, setCode] = useState("");
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/admin/promos");
      if (!res.ok) throw new Error();
      setPromos(await res.json());
    } catch {
      setError("COULD NOT LOAD PROMO CODES. PULL TO RETRY.");
      setPromos((p) => p ?? []);
    }
  }, [authFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const call = async (key: string, path: string, message: string, body?: object, method = "POST") => {
    if (busy) return false;
    setBusy(key);
    setError(null);
    setDone(null);
    try {
      const res = await authFetch(path, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      if (!res.ok) {
        const detail = await res.json().then((d) => d?.detail).catch(() => null);
        throw new Error(typeof detail === "string" ? detail.toUpperCase() : "ACTION FAILED. TRY AGAIN.");
      }
      setDone(message);
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "ACTION FAILED. TRY AGAIN.");
      await load(); // e.g. code changed in another session
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    const c = code.trim();
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(c)) return setError("CODE: 3-40 LETTERS, NUMBERS, DASH OR UNDERSCORE.");
    const max = parseLimit(limit);
    if (max === false) return setError("LIMIT: A WHOLE NUMBER FROM 1 TO 100000, OR LEAVE BLANK FOR NO LIMIT.");
    if (await call("add", "/api/admin/promos", `${c} · created and active`, { code: c, max_uses: max })) {
      setCode("");
      setLimit("");
    }
  };

  const saveLimit = (p: Promo, value: string) => {
    const max = parseLimit(value);
    if (max === false) {
      setError("LIMIT: A WHOLE NUMBER FROM 1 TO 100000, OR LEAVE BLANK FOR NO LIMIT.");
      return Promise.resolve(false);
    }
    return call(`limit-${p.code}`, `/api/admin/promos/${encodeURIComponent(p.code)}`, `${p.code} · ${max ? `limit set to ${max}` : "no limit"}`, { max_uses: max }, "PUT");
  };

  return (
    <ScrollView
      style={s.flex1}
      contentContainerStyle={s.list}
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
    >
      <View style={s.card}>
        <Text style={s.name}>NEW PROMO CODE</Text>
        <Text style={s.meta}>Anyone who signs up with an active code gets full access without approval. Codes ignore capital letters.</Text>
        <TextInput
          testID="promo-new-input"
          value={code}
          onChangeText={(v) => {
            setCode(v);
            setError(null);
          }}
          placeholder="e.g. SPRING26"
          placeholderTextColor={colors.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={add}
          style={s.input}
        />
        <Text style={s.meta}>Max sign-ups (optional). Leave blank for no limit.</Text>
        <TextInput
          testID="promo-new-limit-input"
          value={limit}
          onChangeText={(v) => {
            setLimit(v);
            setError(null);
          }}
          placeholder="No limit"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={add}
          style={s.input}
        />
        <BigButton testID="promo-add-button" label={busy === "add" ? "ADDING..." : "ADD CODE"} onPress={add} />
      </View>

      {done && (
        <View style={s.banner} testID="promo-done">
          <Text style={s.bannerText}>{done}</Text>
        </View>
      )}
      {error && (
        <View style={s.errorBox} testID="promo-error">
          <Text style={s.errorText}>{error}</Text>
        </View>
      )}

      {promos === null ? (
        <ActivityIndicator style={s.loader} color={colors.brand} testID="promo-loading" />
      ) : promos.length === 0 ? (
        <Text style={s.meta} testID="promo-empty">No promo codes yet.</Text>
      ) : (
        promos.map((p) => (
          <PromoCard
            key={p.code}
            p={p}
            busy={busy}
            onToggle={() => call(p.code, `/api/admin/promos/${encodeURIComponent(p.code)}/${p.active ? "off" : "on"}`, `${p.code} · ${p.active ? "turned off" : "turned on"}`)}
            onLimit={(v) => saveLimit(p, v)}
            onDelete={() => call(`del-${p.code}`, `/api/admin/promos/${encodeURIComponent(p.code)}`, `${p.code} · removed`, undefined, "DELETE")}
          />
        ))
      )}
    </ScrollView>
  );
}

function PromoCard({ p, busy, onToggle, onLimit, onDelete }: { p: Promo; busy: string | null; onToggle: () => void; onLimit: (v: string) => Promise<boolean>; onDelete: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [value, setValue] = useState("");
  const id = p.code.toLowerCase();
  const usedUp = !!p.max_uses && p.uses >= p.max_uses;
  const save = async () => {
    if (await onLimit(value)) setEditing(false);
  };
  return (
    <View style={s.card} testID={`promo-${id}`}>
      <View style={s.head}>
        <Text style={[s.name, s.flex1]} numberOfLines={1}>{p.code}</Text>
        <View style={[s.badge, p.active && !usedUp && s.badgeOn]}>
          <Text style={[s.badgeText, p.active && !usedUp && s.badgeTextOn]} testID={`promo-status-${id}`}>{!p.active ? "OFF" : usedUp ? "USED UP" : "ACTIVE"}</Text>
        </View>
      </View>
      <Text style={s.uses} testID={`promo-uses-${id}`}>
        {p.max_uses ? `${p.uses} / ${p.max_uses} SIGN-UPS · ${Math.max(p.max_uses - p.uses, 0)} LEFT` : `${p.uses} ${p.uses === 1 ? "SIGN-UP" : "SIGN-UPS"} · NO LIMIT`}
      </Text>
      {p.recent.length > 0 && <Text style={s.meta} numberOfLines={2}>Latest: {p.recent.map((u) => `@${u}`).join(", ")}</Text>}
      {editing ? (
        <>
          <TextInput testID={`promo-limit-input-${id}`} value={value} onChangeText={setValue} placeholder="Blank = no limit" placeholderTextColor={colors.muted} keyboardType="number-pad" returnKeyType="done" onSubmitEditing={save} style={s.input} autoFocus />
          <View style={s.row}>
            <Pressable testID={`promo-limit-cancel-${id}`} onPress={() => setEditing(false)} style={({ pressed }) => [s.btn, s.offBtn, s.flex1, pressed && s.pressed]}>
              <Text style={s.offText}>CANCEL</Text>
            </Pressable>
            <Pressable testID={`promo-limit-save-${id}`} disabled={!!busy} onPress={save} style={({ pressed }) => [s.btn, s.onBtn, s.flex1, pressed && s.pressed]}>
              <Text style={s.onText}>{busy === `limit-${p.code}` ? "..." : "SAVE LIMIT"}</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={s.row}>
          <Pressable
            testID={`promo-limit-${id}`}
            onPress={() => {
              setValue(p.max_uses ? String(p.max_uses) : "");
              setEditing(true);
            }}
            style={({ pressed }) => [s.btn, s.offBtn, s.flex1, pressed && s.pressed]}
          >
            <Text style={s.offText}>{p.max_uses ? "CHANGE LIMIT" : "SET LIMIT"}</Text>
          </Pressable>
          <Pressable testID={`promo-toggle-${id}`} disabled={!!busy} onPress={onToggle} style={({ pressed }) => [s.btn, s.flex1, p.active ? s.offBtn : s.onBtn, pressed && s.pressed]}>
            <Text style={p.active ? s.offText : s.onText}>{busy === p.code ? "..." : p.active ? "TURN OFF" : "TURN ON"}</Text>
          </Pressable>
        </View>
      )}
      {!editing &&
        (confirming ? (
          <>
            <Text style={s.meta} testID={`promo-delete-warning-${id}`}>Remove {p.code}? It stops working right away. Accounts that already used it keep their access.</Text>
            <View style={s.row}>
              <Pressable testID={`promo-delete-cancel-${id}`} onPress={() => setConfirming(false)} style={({ pressed }) => [s.btn, s.offBtn, s.flex1, pressed && s.pressed]}>
                <Text style={s.offText}>KEEP</Text>
              </Pressable>
              <Pressable testID={`promo-delete-confirm-${id}`} disabled={!!busy} onPress={onDelete} style={({ pressed }) => [s.btn, s.delBtn, s.flex1, pressed && s.pressed]}>
                <Text style={s.delText}>{busy === `del-${p.code}` ? "..." : "REMOVE"}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Pressable testID={`promo-delete-${id}`} disabled={!!busy} onPress={() => setConfirming(true)} style={({ pressed }) => [s.linkBtn, pressed && s.pressed]} hitSlop={8}>
            <Text style={s.linkText}>REMOVE CODE</Text>
          </Pressable>
        ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex1: { flex: 1 },
  list: { padding: 16, gap: 12 },
  card: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, padding: 12, gap: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  name: { fontFamily: fonts.display, fontSize: 20, fontWeight: "900", color: c.onSurface },
  meta: { fontFamily: fonts.mono, fontSize: 13, color: c.muted },
  uses: { fontFamily: fonts.mono, fontSize: 14, color: c.brand },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surface, color: c.onSurface, fontFamily: fonts.mono, fontSize: 16, paddingHorizontal: 12, minHeight: 48, marginVertical: 6 },
  badge: { borderWidth: 2, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 2 },
  badgeOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  badgeText: { fontFamily: fonts.mono, fontSize: 11, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  badgeTextOn: { color: c.onBrandPrimary },
  btn: { minHeight: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border, marginTop: 6 },
  offBtn: { backgroundColor: c.surface },
  onBtn: { backgroundColor: c.brandPrimary },
  offText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  onText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onBrandPrimary, letterSpacing: 1 },
  pressed: { opacity: 0.7 },
  delBtn: { backgroundColor: c.error, borderColor: c.error },
  delText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onError, letterSpacing: 1 },
  linkBtn: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  linkText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error, letterSpacing: 1 },
  loader: { marginTop: 32 },
  banner: { padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  bannerText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse },
  errorBox: { padding: 12, backgroundColor: c.errorSoft, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error },
}));
