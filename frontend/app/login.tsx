import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Login screen: sign in with username + password, or create an account.
export default function LoginScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const { login, status } = useSession();

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const toPlanner = () => {
    if (router.canDismiss()) router.dismissAll();
    router.replace("/");
  };

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) return setError("ENTER USERNAME AND PASSWORD.");
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      toPlanner();
    } catch (e) {
      setError(e instanceof Error ? e.message : "LOGIN FAILED. TRY AGAIN.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        {status === "guest" && (
          <Pressable testID="login-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
            <Text style={s.backText}>BACK</Text>
          </Pressable>
        )}
        <Image source={require("../assets/images/icon.png")} style={s.logo} testID="login-logo" accessibilityLabel="Deck-It logo" />
        <Text style={s.title} testID="login-title">DECK-IT</Text>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>USERNAME</Text>
        <TextInput
          testID="login-username-input"
          value={username}
          onChangeText={(v) => {
            setUsername(v);
            setError(null);
          }}
          placeholder="Enter username"
          placeholderTextColor={colors.muted}
          style={s.input}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
        />
        <Text style={s.label}>PASSWORD</Text>
        <View style={s.pwRow}>
          <TextInput
            testID="login-password-input"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setError(null);
            }}
            placeholder="Enter password"
            placeholderTextColor={colors.muted}
            style={[s.input, s.pwInput]}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <Pressable
            testID="login-toggle-password"
            onPress={() => setShowPw((v) => !v)}
            style={({ pressed }) => [s.eyeBtn, pressed && s.backPressed]}
            accessibilityRole="button"
            accessibilityLabel={showPw ? "Hide password" : "Show password"}
            hitSlop={8}
          >
            <MaterialDesignIcons name={showPw ? "eye-off-outline" : "eye-outline"} size={24} color={colors.onSurface} />
          </Pressable>
        </View>
        {error && (
          <View style={s.errorBox} testID="login-error">
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.actions}>
          <BigButton testID="login-submit-button" label={busy ? "LOGGING IN..." : "LOGIN"} onPress={submit} />
          <BigButton testID="create-account-button" label="CREATE ACCOUNT" variant="dark" onPress={() => router.push("/signup")} />
          <Pressable testID="forgot-password-link" onPress={() => router.push("/forgot")} style={({ pressed }) => [s.forgot, pressed && s.backPressed]} hitSlop={8}>
            <Text style={s.forgotText}>FORGOT PASSWORD?</Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  backBtn: { alignSelf: "flex-start", borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  backPressed: { backgroundColor: c.surfaceTertiary },
  backText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  logo: { width: 72, height: 72, borderRadius: 16, marginTop: 8, marginBottom: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { padding: 16 },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  pwRow: { flexDirection: "row", alignItems: "stretch" },
  pwInput: { flex: 1, borderRightWidth: 0 },
  eyeBtn: { width: 56, minHeight: 56, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  actions: { gap: 12, marginTop: 32 },
  errorBox: { marginTop: 16, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error },
  forgot: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  forgotText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.brand, letterSpacing: 1, textDecorationLine: "underline" },
}));
