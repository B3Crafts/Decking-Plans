import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, Segmented } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

// Create-account form (UI only). Submission is wired up once the next requirements arrive.
export default function SignupScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [business, setBusiness] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [access, setAccess] = useState<"guest" | "full">("full");

  const back = () => (router.canGoBack() ? router.back() : router.replace("/login"));

  const field = (label: string, value: string, onChange: (v: string) => void, testID: string, extra: Partial<React.ComponentProps<typeof TextInput>> = {}) => (
    <>
      <Text style={s.label}>{label}</Text>
      <TextInput testID={testID} value={value} onChangeText={onChange} placeholderTextColor={colors.muted} style={s.input} {...extra} />
    </>
  );

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Pressable testID="signup-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
          <Text style={s.backText}>BACK</Text>
        </Pressable>
        <Text style={s.title} testID="signup-title">CREATE ACCOUNT</Text>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        {field("NAME", name, setName, "signup-name-input", { placeholder: "Full name", autoCapitalize: "words", returnKeyType: "next" })}
        {field("EMAIL", email, setEmail, "signup-email-input", { placeholder: "you@example.com", keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, returnKeyType: "next" })}
        {field("BUSINESS (OPTIONAL)", business, setBusiness, "signup-business-input", { placeholder: "Business name", autoCapitalize: "words", returnKeyType: "next" })}
        {field("USERNAME", username, setUsername, "signup-username-input", { placeholder: "Choose a username", autoCapitalize: "none", autoCorrect: false, returnKeyType: "next" })}
        {field("PASSWORD", password, setPassword, "signup-password-input", { placeholder: "Choose a password", secureTextEntry: true, autoCapitalize: "none", autoCorrect: false, returnKeyType: "done" })}

        <View style={s.segWrap}>
          <Segmented
            testID="signup-access-type"
            label="ACCOUNT TYPE"
            value={access}
            onChange={setAccess}
            options={[
              { label: "GUEST", value: "guest" },
              { label: "FULL ACCESS", value: "full" },
            ]}
          />
        </View>
        <Text style={s.hint} testID="signup-access-hint">
          {access === "guest" ? "Guest: rectangle decks only. No material list, saving or PDF export." : "Full access: L-shapes, material lists, saved builds and PDF export."}
        </Text>

        <View style={s.actions}>
          <BigButton testID="signup-submit-button" label="CREATE ACCOUNT" onPress={() => {}} />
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
  title: { fontFamily: fonts.display, fontSize: 36, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { padding: 16 },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  segWrap: { marginTop: 24, marginHorizontal: -16, borderBottomWidth: 2, borderColor: c.border },
  hint: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
  actions: { marginTop: 32 },
}));
