import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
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
        <MaterialDesignIcons name="dots-horizontal" size={20} color={colors.onSurface} />
        <Text style={s.btnText}>Menu</Text>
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
  btn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: c.surfaceSecondary, paddingHorizontal: 12, minHeight: 40, shadowColor: c.shadow, shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  btnText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface },
  pressed: { opacity: 0.7 },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.error },
  badgeText: { fontFamily: fonts.textBold, fontSize: 11, color: c.onError },
  backdrop: { flex: 1, alignItems: "flex-end", paddingHorizontal: 16, backgroundColor: "rgba(0,0,0,0.15)" },
  sheet: { minWidth: 220, borderRadius: 14, overflow: "hidden", backgroundColor: c.surfaceSecondary, shadowColor: c.shadow, shadowOpacity: 0.15, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 48 },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  itemText: { fontFamily: fonts.text, fontSize: 15, color: c.onSurface },
  itemAccent: { color: c.brand },
}));
