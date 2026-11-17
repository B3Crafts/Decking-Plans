import * as Haptics from "expo-haptics";
import { Platform, Pressable, Text, TextInput, View } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export function SectionLabel({ index, title }: { index: string; title: string }) {
  const s = useStyles();
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionIndex}>{index}</Text>
      <Text style={s.sectionTitle}>{title}</Text>
    </View>
  );
}

type DimProps = {
  label: string;
  feet: string;
  inches: string;
  onFeet: (v: string) => void;
  onInches: (v: string) => void;
  testID: string;
  error?: boolean;
};

export function DimInput({ label, feet, inches, onFeet, onInches, testID, error }: DimProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const clean = (v: string) => v.replace(/[^0-9]/g, "").slice(0, 3);
  return (
    <View style={[s.dimBlock, error && s.dimError]} testID={testID}>
      <Text style={s.dimLabel}>{label}</Text>
      <View style={s.dimRow}>
        <View style={s.dimCell}>
          <TextInput
            testID={`${testID}-feet`}
            value={feet}
            onChangeText={(v) => onFeet(clean(v))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={s.dimValue}
            maxLength={3}
          />
          <Text style={s.dimUnit}>FT</Text>
        </View>
        <View style={[s.dimCell, s.dimCellRight]}>
          <TextInput
            testID={`${testID}-inches`}
            value={inches}
            onChangeText={(v) => {
              const c = clean(v);
              onInches(c && Number(c) > 11 ? "11" : c);
            }}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={s.dimValue}
            maxLength={2}
          />
          <Text style={s.dimUnit}>IN</Text>
        </View>
      </View>
    </View>
  );
}

type SegProps<T> = {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
  columns?: number; // wrap into rows of N when there are many options
};

export function Segmented<T extends string | number | boolean>({ label, options, value, onChange, testID, columns }: SegProps<T>) {
  const s = useStyles();
  return (
    <View style={s.segBlock} testID={testID}>
      <Text style={s.dimLabel}>{label}</Text>
      <View style={[s.segRow, !!columns && s.segWrap]}>
        {options.map((o, i) => {
          const active = o.value === value;
          if (columns) {
            return (
              <Pressable
                key={String(o.value)}
                testID={`${testID}-${String(o.value)}`}
                onPress={() => {
                  if (Platform.OS !== "web") Haptics.selectionAsync();
                  onChange(o.value);
                }}
                style={[s.segItem, s.segCell, { flexBasis: `${100 / columns}%` }, i % columns > 0 && s.segItemBorder, i >= columns && s.segCellTop, active && s.segActive]}
              >
                <Text style={[s.segText, s.segTextSmall, active && s.segTextActive]} numberOfLines={1} adjustsFontSizeToFit>{o.label}</Text>
              </Pressable>
            );
          }
          return (
            <Pressable
              key={String(o.value)}
              testID={`${testID}-${String(o.value)}`}
              onPress={() => {
                if (Platform.OS !== "web") Haptics.selectionAsync();
                onChange(o.value);
              }}
              style={[s.segItem, i > 0 && s.segItemBorder, active && s.segActive]}
            >
              <Text style={[s.segText, active && s.segTextActive]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function BigButton({ label, onPress, testID, variant = "primary" }: { label: string; onPress: () => void; testID: string; variant?: "primary" | "dark" }) {
  const s = useStyles();
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        onPress();
      }}
      style={({ pressed }) => [s.btn, variant === "dark" ? s.btnDark : s.btnPrimary, pressed && s.btnPressed]}
    >
      {({ pressed }) => <Text style={[s.btnText, variant === "dark" && !pressed && s.btnTextDark]}>{label}</Text>}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 },
  sectionIndex: { fontFamily: fonts.mono, fontSize: 12, color: c.onBrandPrimary, backgroundColor: c.brandPrimary, paddingHorizontal: 6, paddingVertical: 2 },
  sectionTitle: { fontFamily: fonts.display, fontSize: 14, fontWeight: "800", letterSpacing: 1.5, color: c.onSurface },
  dimBlock: { borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  dimError: { backgroundColor: c.brandTertiary },
  dimLabel: { fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1, paddingHorizontal: 16, paddingTop: 12 },
  dimRow: { flexDirection: "row" },
  dimCell: { flex: 1, flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 16, paddingBottom: 8 },
  dimCellRight: { borderLeftWidth: 2, borderColor: c.border },
  dimValue: { flex: 1, fontFamily: fonts.mono, fontSize: 40, fontWeight: "700", color: c.onSurface, paddingVertical: 4, minHeight: 56 },
  dimUnit: { fontFamily: fonts.display, fontSize: 16, fontWeight: "800", color: c.brand, paddingBottom: 12 },
  segBlock: { borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  segRow: { flexDirection: "row", marginTop: 8, borderTopWidth: 2, borderColor: c.border },
  segItem: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  segItemBorder: { borderLeftWidth: 2, borderColor: c.border },
  segWrap: { flexWrap: "wrap" },
  segCell: { flexGrow: 0, flexShrink: 0, paddingHorizontal: 4 },
  segCellTop: { borderTopWidth: 2, borderColor: c.border },
  segTextSmall: { fontSize: 12 },
  segActive: { backgroundColor: c.surfaceInverse },
  segText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", color: c.onSurface },
  segTextActive: { color: c.brand },
  btn: { minHeight: 60, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border },
  btnPrimary: { backgroundColor: c.brandPrimary },
  btnDark: { backgroundColor: c.surfaceInverse },
  btnPressed: { backgroundColor: c.surfaceSecondary },
  btnText: { fontFamily: fonts.display, fontSize: 18, fontWeight: "900", letterSpacing: 2, color: c.onBrandPrimary },
  btnTextDark: { color: c.onSurfaceInverse },
}));
