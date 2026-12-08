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
import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Forgot password: step 1 emails a 6-digit code, step 2 sets a new password and signs in.
export default function ForgotScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { requestReset, resetPassword } = useSession();
  const [step, setStep] = useState<"request" | "reset">("request");
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/login"));

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "SOMETHING WENT WRONG. TRY AGAIN.");
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      if (!username.trim()) throw new Error("ENTER YOUR USERNAME.");
      setInfo(await requestReset(username));
      setStep("reset");
    });

  const submitReset = () =>
    run(async () => {
      if (!/^\d{6}$/.test(code.trim())) throw new Error("ENTER THE 6-DIGIT CODE FROM THE EMAIL.");
      if (password.length < 6) throw new Error("PASSWORD MUST BE AT LEAST 6 CHARACTERS.");
      if (password !== confirm) throw new Error("PASSWORDS DO NOT MATCH.");
      await resetPassword(username, code.trim(), password);
      if (router.canDismiss()) router.dismissAll();
      router.replace("/");
    });

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <WaveBackground variant="banner" />
        <BackButton testID="forgot-back-button" onPress={back} light />
        <ScreenTitle testID="forgot-title" light>
          RESET PASSWORD
        </ScreenTitle>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>USERNAME</Text>
        <TextInput
          testID="forgot-username-input"
          value={username}
          onChangeText={(v) => {
            setUsername(v);
            setError(null);
          }}
          editable={step === "request"}
          placeholder="Enter username"
          placeholderTextColor={colors.muted}
          style={[s.input, step === "reset" && s.inputLocked]}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="send"
          onSubmitEditing={step === "request" ? sendCode : undefined}
        />

        {step === "request" ? (
          <Text style={s.hint}>We&apos;ll email a 6-digit code to the address on your account.</Text>
        ) : (
          <>
            {info && (
              <View style={s.infoBox} testID="forgot-info">
                <Text style={s.infoText}>{info}</Text>
              </View>
            )}
            <Text style={s.label}>6-DIGIT CODE</Text>
            <TextInput
              testID="forgot-code-input"
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              placeholder="000000"
              placeholderTextColor={colors.muted}
              style={[s.input, s.codeInput]}
              keyboardType="number-pad"
              returnKeyType="next"
            />
            <Text style={s.label}>NEW PASSWORD</Text>
            <PasswordInput
              testID="forgot-password-input"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setError(null);
              }}
              placeholder="At least 6 characters"
              returnKeyType="next"
            />
            <Text style={s.label}>CONFIRM NEW PASSWORD</Text>
            <PasswordInput
              testID="forgot-confirm-password-input"
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                setError(null);
              }}
              placeholder="Type the password again"
              returnKeyType="done"
              onSubmitEditing={submitReset}
            />
          </>
        )}

        {error && (
          <View style={s.errorBox} testID="forgot-error" accessibilityRole="alert">
            <MaterialDesignIcons name="alert-circle" size={28} color={colors.onError} />
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.actions}>
          {step === "request" ? (
            <BigButton testID="forgot-send-button" label={busy ? "SENDING..." : "EMAIL ME A CODE"} onPress={sendCode} />
          ) : (
            <>
              <BigButton testID="forgot-reset-button" label={busy ? "SAVING..." : "SET NEW PASSWORD"} onPress={submitReset} />
              <BigButton testID="forgot-resend-button" label="SEND A NEW CODE" variant="dark" onPress={sendCode} />
            </>
          )}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 56, marginBottom: 8 },
  backPressed: { backgroundColor: c.surfaceTertiary },
  scroll: { padding: 16 },
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.muted, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  inputLocked: { opacity: 0.6 },
  codeInput: { fontSize: 28, letterSpacing: 8 },
  hint: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
  infoBox: { marginTop: 16, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  infoText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse, lineHeight: 18 },
  actions: { gap: 12, marginTop: 32 },
  errorBox: { marginTop: 16, padding: 16, backgroundColor: c.error, flexDirection: "row", alignItems: "center", gap: 12 },
  errorText: { flex: 1, fontFamily: fonts.mono, fontSize: 16, lineHeight: 22, fontWeight: "800", color: c.onError },
}));
