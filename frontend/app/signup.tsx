import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenTitle } from "@/src/components/ScreenTitle";
import { WaveBackground } from "@/src/components/WaveBackground";
import { BackButton } from "@/src/components/BackButton";
import { PasswordInput } from "@/src/components/PasswordInput";
import { BigButton, Segmented } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Create-account form: Leaders/Members get full access once they subscribe (free with a promo code).
export default function SignupScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { register } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [business, setBusiness] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [access, setAccess] = useState<"guest" | "leader" | "member">("leader");
  const [promo, setPromo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/login"));

  const submit = async () => {
    if (busy) return;
    if (!name.trim() || !email.trim() || !username.trim() || !password) return setError("FILL IN NAME, EMAIL, USERNAME AND PASSWORD.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError("ENTER A VALID EMAIL ADDRESS.");
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username.trim())) return setError("USERNAME: 3+ LETTERS, NUMBERS, DOT, DASH OR UNDERSCORE.");
    if (password.length < 6) return setError("PASSWORD MUST BE AT LEAST 6 CHARACTERS.");
    if (password !== confirm) return setError("PASSWORDS DO NOT MATCH.");
    setBusy(true);
    setError(null);
    try {
      await register({ name: name.trim(), email: email.trim(), business: business.trim(), username: username.trim(), password, access, promo: access === "guest" ? "" : promo.trim() });
      if (router.canDismiss()) router.dismissAll();
      router.replace({ pathname: "/planner", params: { welcome: "1" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "COULD NOT CREATE ACCOUNT. TRY AGAIN.");
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, testID: string, extra: Partial<React.ComponentProps<typeof TextInput>> = {}) => (
    <>
      <Text style={s.label}>{label}</Text>
      <TextInput testID={testID} value={value} onChangeText={onChange} placeholderTextColor={colors.muted} style={s.input} {...extra} />
    </>
  );

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <WaveBackground variant="banner" />
        <BackButton testID="signup-back-button" onPress={back} light />
        <ScreenTitle testID="signup-title" light>
          CREATE ACCOUNT
        </ScreenTitle>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        {field("NAME", name, setName, "signup-name-input", { placeholder: "Full name", autoCapitalize: "words", returnKeyType: "next" })}
        {field("EMAIL", email, setEmail, "signup-email-input", { placeholder: "you@example.com", keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, returnKeyType: "next" })}
        {field("BUSINESS (OPTIONAL)", business, setBusiness, "signup-business-input", { placeholder: "Business name", autoCapitalize: "words", returnKeyType: "next" })}
        {field("USERNAME", username, setUsername, "signup-username-input", { placeholder: "Choose a username", autoCapitalize: "none", autoCorrect: false, returnKeyType: "next" })}
        <Text style={s.label}>PASSWORD</Text>
        <PasswordInput testID="signup-password-input" value={password} onChangeText={setPassword} placeholder="Choose a password" returnKeyType="next" />
        <Text style={s.label}>CONFIRM PASSWORD</Text>
        <PasswordInput testID="signup-confirm-password-input" value={confirm} onChangeText={setConfirm} placeholder="Type the password again" returnKeyType="done" />

        <View style={s.segWrap}>
          <Segmented
            testID="signup-access-type"
            label="ACCOUNT TYPE"
            value={access}
            onChange={setAccess}
            options={[
              { label: "Guest", value: "guest" },
              { label: "Leader", value: "leader" },
              { label: "Member", value: "member" },
            ]}
          />
        </View>
        <Text style={s.hint} testID="signup-access-hint">
          {access === "guest"
            ? "Guest: rectangle decks only. No material list, saving or PDF export."
            : access === "leader"
              ? `Leader: full access, and you can invite Members to your team to view and edit your saved designs.${promo.trim() ? "" : " Subscribe after sign-up to unlock it."}`
              : `Member: full access, and a Leader can invite you to their team to see and edit their designs.${promo.trim() ? "" : " Subscribe after sign-up to unlock it."}`}
        </Text>
        {access !== "guest" && (
          <>
            {field("PROMO CODE (OPTIONAL)", promo, setPromo, "signup-promo-input", { placeholder: "Enter promo code", autoCapitalize: "none", autoCorrect: false, returnKeyType: "done" })}
            <Text style={s.hint} testID="signup-promo-hint">
              {promo.trim() ? "A valid promo code gives full access right away, free of the monthly fee." : "Leaders and Members subscribe monthly right after creating the account. Have a promo code? Enter it to get full access right away, free."}
            </Text>
          </>
        )}
        {error && (
          <View style={s.errorBox} testID="signup-error" accessibilityRole="alert">
            <MaterialDesignIcons name="alert-circle" size={28} color={colors.onError} />
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.actions}>
          <BigButton testID="signup-submit-button" label={busy ? "CREATING..." : "CREATE ACCOUNT"} onPress={submit} />
        </View>
        <Text style={s.legal}>
          By creating an account you agree to the{" "}
          <Text testID="signup-terms-link" style={s.legalLink} onPress={() => router.push({ pathname: "/legal", params: { doc: "terms" } })}>Terms of Use</Text>
          {" "}and{" "}
          <Text testID="signup-privacy-link" style={s.legalLink} onPress={() => router.push({ pathname: "/legal", params: { doc: "privacy" } })}>Privacy Policy</Text>.
        </Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 56, marginBottom: 8 },
  backPressed: { backgroundColor: c.surfaceTertiary },
  scroll: { padding: 16 },
  legal: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, lineHeight: 18, marginTop: 16, textAlign: "center" },
  legalLink: { color: c.brand, fontWeight: "700", textDecorationLine: "underline" },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.muted, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  segWrap: { marginTop: 24, marginHorizontal: -16, borderBottomWidth: 2, borderColor: c.border },
  hint: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
  actions: { marginTop: 32 },
  errorBox: { marginTop: 16, padding: 16, backgroundColor: c.error, flexDirection: "row", alignItems: "center", gap: 12 },
  errorText: { flex: 1, fontFamily: fonts.mono, fontSize: 16, lineHeight: 22, fontWeight: "800", color: c.onError },
}));
