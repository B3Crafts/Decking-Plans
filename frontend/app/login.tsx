import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Login screen UI only. Sign-in, sign-up and guest actions are wired up once requirements are provided.
export default function LoginScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { setGuest } = useSession();

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Pressable testID="login-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
          <Text style={s.backText}>BACK</Text>
        </Pressable>
        <Text style={s.title} testID="login-title">LOGIN</Text>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>USERNAME</Text>
        <TextInput
          testID="login-username-input"
          value={username}
          onChangeText={setUsername}
          placeholder="Enter username"
          placeholderTextColor={colors.muted}
          style={s.input}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
        />
        <Text style={s.label}>PASSWORD</Text>
        <TextInput
          testID="login-password-input"
          value={password}
          onChangeText={setPassword}
          placeholder="Enter password"
          placeholderTextColor={colors.muted}
          style={s.input}
          secureTextEntry
          autoCapitalize="none"
          returnKeyType="done"
        />

        <View style={s.actions}>
          <BigButton testID="login-submit-button" label="LOGIN" onPress={() => {}} />
          <BigButton testID="create-account-button" label="CREATE ACCOUNT" variant="dark" onPress={() => {}} />
          <View style={s.divider}>
            <View style={s.rule} />
            <Text style={s.or}>OR</Text>
            <View style={s.rule} />
          </View>
          <BigButton
            testID="guest-login-button"
            label="CONTINUE AS GUEST"
            variant="dark"
            onPress={() => {
              setGuest(true);
              back();
            }}
          />
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  backBtn: { alignSelf: "flex-start", borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 36, justifyContent: "center" },
  backPressed: { backgroundColor: c.surfaceTertiary },
  backText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { padding: 16 },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  actions: { gap: 12, marginTop: 32 },
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 8 },
  rule: { flex: 1, height: 2, backgroundColor: c.border },
  or: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 2 },
}));
