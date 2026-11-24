import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type Props = Omit<React.ComponentProps<typeof TextInput>, "secureTextEntry"> & { testID: string };

// Password field with an eye button that shows/hides the typed password.
export function PasswordInput({ testID, style, ...rest }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [show, setShow] = useState(false);
  return (
    <View style={s.row}>
      <TextInput
        testID={testID}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        {...rest}
        secureTextEntry={!show}
        style={[s.input, style]}
      />
      <Pressable
        testID={`${testID}-toggle`}
        onPress={() => setShow((v) => !v)}
        style={({ pressed }) => [s.eye, pressed && s.pressed]}
        accessibilityRole="button"
        accessibilityLabel={show ? "Hide password" : "Show password"}
        hitSlop={8}
      >
        <MaterialDesignIcons name={show ? "eye-off-outline" : "eye-outline"} size={24} color={colors.onSurface} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "stretch" },
  input: { flex: 1, borderWidth: 2, borderRightWidth: 0, borderColor: c.border, backgroundColor: c.surfaceSecondary, color: c.onSurface, fontFamily: fonts.mono, fontSize: 18, paddingHorizontal: 12, minHeight: 56 },
  eye: { width: 56, minHeight: 56, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  pressed: { backgroundColor: c.surfaceTertiary },
}));
