import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Pressable, Text } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

// The one Back button used at the top-left of every screen header.
export function BackButton({ onPress, testID, light }: { onPress: () => void; testID: string; light?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.btn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
      <MaterialDesignIcons name="chevron-left" size={26} color={light ? colors.onWave : colors.brand} />
      <Text style={[s.text, light && s.textLight]}>Back</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  btn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", minHeight: 44, paddingRight: 8, marginLeft: -6 },
  text: { fontFamily: fonts.textBold, fontSize: 16, color: c.brand },
  textLight: { color: c.onWave },
  pressed: { opacity: 0.6 },
}));
