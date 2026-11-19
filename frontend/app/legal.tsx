import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/src/fonts";
import { LEGAL, LEGAL_UPDATED, LegalDoc } from "@/src/legal";
import { makeStyles } from "@/src/theme";

// Terms of Use / Privacy Policy reader: /legal?doc=terms | /legal?doc=privacy
export default function LegalScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { doc: raw } = useLocalSearchParams<{ doc?: string }>();
  const doc: LegalDoc = raw === "privacy" ? "privacy" : "terms";
  const d = LEGAL[doc];
  const other: LegalDoc = doc === "terms" ? "privacy" : "terms";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <Pressable testID="legal-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.pressed]} hitSlop={8}>
          <Text style={s.backText}>BACK</Text>
        </Pressable>
        <Text style={s.title} testID="legal-title">{d.title}</Text>
        <Text style={s.updated}>Last updated {LEGAL_UPDATED}</Text>
      </View>
      <ScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]} testID={`legal-${doc}`}>
        <Text style={s.p}>{d.intro}</Text>
        {d.sections.map((sec) => (
          <View key={sec.h} style={s.section}>
            <Text style={s.h}>{sec.h}</Text>
            {sec.p.map((p, i) => (
              <Text key={i} style={s.p}>{p}</Text>
            ))}
          </View>
        ))}
        <Pressable testID={`legal-open-${other}`} onPress={() => router.setParams({ doc: other })} style={({ pressed }) => [s.link, pressed && s.pressed]} hitSlop={8}>
          <Text style={s.linkText}>Read the {LEGAL[other].title}</Text>
        </Pressable>
      </ScrollView>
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
  updated: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, marginTop: 2 },
  scroll: { padding: 16, gap: 12 },
  section: { gap: 8, marginTop: 8 },
  h: { fontFamily: fonts.textBold, fontSize: 16, color: c.onSurface },
  p: { fontFamily: fonts.text, fontSize: 14, lineHeight: 21, color: c.onSurface },
  link: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 8 },
  linkText: { fontFamily: fonts.textBold, fontSize: 14, color: c.brand },
}));
