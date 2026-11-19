import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Users delete their own account (required for App Store review). Password confirms the action.
export default function DeleteAccountScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { status, user, authFetch, logout } = useSession();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isAdmin = user?.role === "admin";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const submit = async () => {
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/auth/delete-account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.detail === "string" ? body.detail : "Could not delete your account. Try again.");
      }
      await logout();
      router.replace("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete your account. Try again.");
      setBusy(false);
    }
  };

  if (status === "loading") return null;
  if (!user) return <Redirect href="/login" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Pressable testID="delete-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.pressed]} hitSlop={8}>
          <Text style={s.backText}>BACK</Text>
        </Pressable>
        <Text style={s.title} testID="delete-title">Delete account</Text>
      </View>
      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        {isAdmin ? (
          <Text style={s.p} testID="delete-admin-note">{"The admin account can't be deleted from the app."}</Text>
        ) : (
          <>
            <Text style={s.p}>
              This permanently deletes <Text style={s.bold}>@{user?.username}</Text>. {"You'll be signed out and can't undo it."}
            </Text>
            <View style={s.list}>
              <Text style={s.p}>• Your name, email, business name and password are erased.</Text>
              <Text style={s.p}>• Your saved builds and customer names are removed, including for your team.</Text>
              <Text style={s.p}>{"• You're removed from any team, and your Members are released."}</Text>
              <Text style={s.p}>• Your username becomes free for someone else to use.</Text>
            </View>
            <View style={s.warnBox} testID="delete-subscription-note">
              <Text style={s.warnText}>Deleting your account does not cancel a subscription. Cancel it in your App Store or Google Play account settings to stop being charged.</Text>
            </View>
            <Text style={s.label}>ENTER YOUR PASSWORD TO CONFIRM</Text>
            <TextInput testID="delete-password-input" value={password} onChangeText={(v) => { setPassword(v); setError(null); }} placeholder="Password" placeholderTextColor={colors.muted} secureTextEntry autoCapitalize="none" autoCorrect={false} style={s.input} returnKeyType="done" onSubmitEditing={submit} />
            {error && (
              <View style={s.errorBox} testID="delete-error">
                <Text style={s.errorText}>{error}</Text>
              </View>
            )}
            <Pressable testID="delete-confirm-button" disabled={busy || !password} onPress={submit} style={({ pressed }) => [s.deleteBtn, (busy || !password) && s.disabled, pressed && s.pressed]}>
              <Text style={s.deleteText}>{busy ? "DELETING..." : "DELETE MY ACCOUNT"}</Text>
            </Pressable>
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  backBtn: { alignSelf: "flex-start", borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.7 },
  backText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  title: { fontFamily: fonts.display, fontSize: 32, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { padding: 16, gap: 12 },
  p: { fontFamily: fonts.text, fontSize: 14, lineHeight: 21, color: c.onSurface },
  bold: { fontFamily: fonts.textBold },
  list: { gap: 4 },
  warnBox: { padding: 12, borderLeftWidth: 6, borderColor: c.warning, backgroundColor: c.surfaceSecondary },
  warnText: { fontFamily: fonts.text, fontSize: 13, lineHeight: 19, color: c.onSurface },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  errorBox: { padding: 12, backgroundColor: c.errorSoft, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurface },
  deleteBtn: { minHeight: 56, alignItems: "center", justifyContent: "center", backgroundColor: c.error, marginTop: 8 },
  disabled: { opacity: 0.5 },
  deleteText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onError, letterSpacing: 1 },
}));
