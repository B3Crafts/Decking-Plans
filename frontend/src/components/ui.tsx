import * as Haptics from "expo-haptics";
import { ComponentRef, ReactNode, Ref } from "react";
import { Platform, Pressable, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from "react-native";

import { fonts } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

export function SectionLabel({ title }: { index?: string; title: string }) {
  const s = useStyles();
  return <Text style={s.sectionTitle}>{title}</Text>;
}

// Inset-grouped white card. Fields inside draw a hairline on top; the first one is clipped away.
export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const s = useStyles();
  return (
    <View style={[s.card, style]} testID={testID}>
      <View style={s.cardInner}>{children}</View>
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
  feetRef?: Ref<ComponentRef<typeof TextInput>>; // lets a parent focus the feet box (e.g. tapping a side in the custom sketch)
};

export function DimInput({ label, feet, inches, onFeet, onInches, testID, error, feetRef }: DimProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const clean = (v: string) => v.replace(/[^0-9]/g, "").slice(0, 3);
  return (
    <View style={s.field} testID={testID}>
      <Text style={[s.label, error && s.labelError]}>{label}</Text>
      <View style={s.dimRow}>
        <View style={[s.dimCell, error && s.dimCellError]}>
          <TextInput
            ref={feetRef}
            testID={`${testID}-feet`}
            value={feet}
            onChangeText={(v) => onFeet(clean(v))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={s.dimValue}
            maxLength={3}
          />
          <Text style={s.dimUnit}>ft</Text>
        </View>
        <View style={[s.dimCell, error && s.dimCellError]}>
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
          <Text style={s.dimUnit}>in</Text>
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

// iOS-style segmented control: grey track, white raised thumb on the active option.
export function Segmented<T extends string | number | boolean>({ label, options, value, onChange, testID, columns }: SegProps<T>) {
  const s = useStyles();
  return (
    <View style={s.field} testID={testID}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.segTrack, !!columns && s.segWrap]}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              testID={`${testID}-${String(o.value)}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              aria-checked={active}
              onPress={() => {
                if (Platform.OS !== "web") Haptics.selectionAsync();
                onChange(o.value);
              }}
              style={[s.segItem, !!columns && { flexBasis: `${100 / columns - 1}%`, flexGrow: 0 }, active && s.segActive]}
            >
              <Text style={[s.segText, active && s.segTextActive]} numberOfLines={1} adjustsFontSizeToFit>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function BigButton({ label, onPress, testID, variant = "primary" }: { label: string; onPress: () => void; testID: string; variant?: "primary" | "dark" | "info" }) {
  const s = useStyles();
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      style={({ pressed }) => [s.btn, variant === "dark" ? s.btnDark : variant === "info" ? s.btnInfo : s.btnPrimary, pressed && s.btnPressed]}
    >
      <Text style={[s.btnText, variant === "dark" && s.btnTextDark, variant === "info" && s.btnTextInfo]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  sectionTitle: { fontFamily: fonts.textBold, fontSize: 13, color: c.muted, paddingHorizontal: 32, paddingTop: 24, paddingBottom: 8 },
  card: {
    marginHorizontal: 16,
    borderRadius: 20,
    backgroundColor: c.surfaceSecondary,
    overflow: "hidden",
    shadowColor: c.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardInner: { marginTop: -StyleSheet.hairlineWidth },
  field: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  label: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface, marginBottom: 8 },
  labelError: { color: c.error },
  dimRow: { flexDirection: "row", gap: 8 },
  dimCell: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 12, backgroundColor: c.surfaceTertiary, paddingHorizontal: 14 },
  dimCellError: { backgroundColor: c.errorSoft },
  dimValue: { flex: 1, minWidth: 0, fontFamily: fonts.mono, fontSize: 22, color: c.onSurface, minHeight: 48, paddingVertical: 0 },
  dimUnit: { fontFamily: fonts.text, fontSize: 14, color: c.muted },
  segTrack: { flexDirection: "row", padding: 2, borderRadius: 9, backgroundColor: c.surfaceTertiary, gap: 2 },
  segWrap: { flexWrap: "wrap" },
  segItem: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 7, paddingHorizontal: 6 },
  segActive: {
    backgroundColor: c.surfaceSecondary,
    shadowColor: c.shadow,
    shadowOpacity: 0.1,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segText: { fontFamily: fonts.text, fontSize: 13, color: c.muted },
  segTextActive: { fontFamily: fonts.textBold, color: c.onSurface },
  btn: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  btnPrimary: { backgroundColor: c.brandPrimary },
  btnDark: { backgroundColor: c.surfaceTertiary },
  btnInfo: { backgroundColor: c.waveMid },
  btnPressed: { opacity: 0.8 },
  btnText: { fontFamily: fonts.textBold, fontSize: 16, color: c.onBrandPrimary, textAlign: "center" }, // a wrapped label (e.g. the → on narrow phones) stays centered
  btnTextDark: { color: c.onSurface },
  btnTextInfo: { color: c.onWave },
}));
