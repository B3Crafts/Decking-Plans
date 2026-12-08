import { Image, Text, View } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

// Screen title with the Deck-It logo beside it, used at the top of every screen.
export function ScreenTitle({ children, testID, light }: { children: React.ReactNode; testID: string; light?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.row}>
      <Image source={require("../../assets/images/icon.png")} style={s.logo} testID={`${testID}-logo`} accessibilityLabel="Deck-It logo" />
      <Text style={[s.title, light && s.titleLight]} testID={testID} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
        {children}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  logo: { width: 40, height: 40, borderRadius: 10 },
  titleLight: { color: c.onWave },
  title: { flexShrink: 1, fontFamily: fonts.display, fontSize: 36, fontWeight: "900", color: c.onSurface, letterSpacing: -1 },
}));
