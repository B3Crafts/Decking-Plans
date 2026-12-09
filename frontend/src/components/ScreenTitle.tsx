import { Image, Text, View } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Screen title with the Deck-It logo beside it, used at the top of every screen.
export function ScreenTitle({ children, testID, light }: { children: React.ReactNode; testID: string; light?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.row}>
      {light ? <LogoBadge testID={`${testID}-logo`} /> : <View style={[s.logo, s.logoTile]} testID={`${testID}-logo`} accessibilityLabel="Deck-It logo"><Image source={require("../../assets/images/logo-d.png")} style={s.logoD} tintColor="#FFFFFF" /></View>}
      <Text style={[s.title, light && s.titleLight]} testID={testID} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
        {children}
      </Text>
    </View>
  );
}

// Green D on a white rounded square, for titles sitting on the deep green wave.
// In-app logos use logo-d.png: store builds replace icon.png / adaptive-icon.png with the uploaded app icon.
// Brand mark: white and deep green stay the same in light and dark mode so the D never disappears.
const BADGE_BG = "#FFFFFF";
const BADGE_D = "#0B4F2E";
export function LogoBadge({ testID, size = 44 }: { testID: string; size?: number }) {
  const s = useStyles();
  return (
    <View style={[s.badge, { width: size, height: size, borderRadius: size * 0.26 }]} testID={testID} accessibilityLabel="Deck-It logo">
      <Image source={require("../../assets/images/logo-d.png")} style={{ width: size * 1.9, height: size * 1.9 }} tintColor={BADGE_D} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  badge: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: BADGE_BG, shadowColor: c.shadow, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  logo: { width: 40, height: 40, borderRadius: 10 },
  logoTile: { backgroundColor: "#0B4F2E", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  logoD: { width: 76, height: 76 },
  titleLight: { color: c.onWave },
  title: { flexShrink: 1, fontFamily: fonts.display, fontSize: 36, fontWeight: "900", color: c.onSurface, letterSpacing: -1 },
}));
