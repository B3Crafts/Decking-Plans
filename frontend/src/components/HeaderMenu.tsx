import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export type MenuItem = { key: string; label: string; icon: string; testID: string; onPress: () => void; accent?: boolean };

// Single MENU button that opens a dropdown anchored under the header's right edge.
export function HeaderMenu({ items, badge }: { items: MenuItem[]; badge?: number }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable testID="menu-button" onPress={() => setOpen(true)} style={({ pressed }) => [s.btn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Open menu">
        <MaterialDesignIcons name="menu" size={20} color={colors.onSurface} />
        <Text style={s.btnText}>MENU</Text>
        {!!badge && (
          <View style={s.badge} testID="menu-badge">
            <Text style={s.badgeText}>{badge}</Text>
          </View>
        )}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} testID="menu-backdrop">
          <View style={[s.sheet, { marginTop: insets.top + 64 }]} testID="menu-dropdown">
            {items.map((it, i) => (
              <Pressable
                key={it.key}
                testID={it.testID}
                onPress={() => {
                  setOpen(false);
                  it.onPress();
                }}
                style={({ pressed }) => [s.item, i > 0 && s.itemBorder, pressed && s.pressed]}
              >
                <MaterialDesignIcons name={it.icon as never} size={20} color={it.accent ? colors.brand : colors.onSurface} />
                <Text style={[s.itemText, it.accent && s.itemAccent]}>{it.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  btn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 44 },
  btnText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  pressed: { backgroundColor: c.surfaceTertiary },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: c.brandPrimary },
  badgeText: { fontFamily: fonts.mono, fontSize: 11, fontWeight: "700", color: c.onBrandPrimary },
  backdrop: { flex: 1, alignItems: "flex-end", paddingHorizontal: 16, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { minWidth: 220, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 52 },
  itemBorder: { borderTopWidth: 2, borderColor: c.border },
  itemText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  itemAccent: { color: c.brand },
}));
