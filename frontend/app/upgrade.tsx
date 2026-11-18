import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, Segmented } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// Guest account asks for full access as a Leader or Member; a valid promo code upgrades instantly.
export default function UpgradeScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { upgrade } = useSession();
  const [level, setLevel] = useState<"leader" | "member">("leader");
  const [promo, setPromo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const me = await upgrade(level, promo.trim());
      if (me.fee_exempt) back();
      else router.replace("/subscribe");
    } catch (e) {
      setError(e instanceof Error ? e.message : "COULD NOT SEND YOUR REQUEST. TRY AGAIN.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Pressable testID="upgrade-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
          <Text style={s.backText}>BACK</Text>
        </Pressable>
        <Text style={s.title} testID="upgrade-title">GET FULL ACCESS</Text>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <Text style={s.hint}>Unlock L-shaped decks, material lists, saving builds and PDF export. Your account and username stay the same.</Text>
        <View style={s.segWrap}>
          <Segmented
            testID="upgrade-level"
            label="ACCOUNT LEVEL"
            value={level}
            onChange={setLevel}
            options={[
              { label: "Leader", value: "leader" },
              { label: "Member", value: "member" },
            ]}
          />
        </View>
        <Text style={s.hint} testID="upgrade-level-hint">
          {level === "leader" ? "Leader: you can invite Members to your team to view and edit your saved designs." : "Member: a Leader can invite you to their team to see and edit their designs."}
        </Text>
        <Text style={s.label}>PROMO CODE (OPTIONAL)</Text>
        <TextInput testID="upgrade-promo-input" value={promo} onChangeText={setPromo} placeholder="Enter promo code" placeholderTextColor={colors.muted} style={s.input} autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={submit} />
        <Text style={s.hint} testID="upgrade-promo-hint">
          {promo.trim() ? "A valid promo code gives full access right away, free of the monthly fee." : "Without a code you'll subscribe monthly to unlock full access. You can keep using the guest planner until then."}
        </Text>
        {error && (
          <View style={s.errorBox} testID="upgrade-error">
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
        <View style={s.actions}>
          <BigButton testID="upgrade-submit-button" label={busy ? "SENDING..." : promo.trim() ? "UNLOCK FULL ACCESS" : "CONTINUE"} onPress={submit} />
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
  label: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, marginTop: 24, marginBottom: 8 },
  input: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  segWrap: { marginTop: 16, marginHorizontal: -16, borderBottomWidth: 2, borderColor: c.border },
  hint: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 12, lineHeight: 18 },
  actions: { marginTop: 32 },
  errorBox: { marginTop: 16, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error },
}));
