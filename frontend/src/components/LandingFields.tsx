import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";

import type { LandingIn, StairLandings, Turn } from "@/src/deck";
import { DimInput, Segmented } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { makeStyles } from "@/src/theme";

type Dim = { ft: string; in: string };
type LandingForm = { on: boolean; len: Dim; depth: Dim };
export type LandingsForm = { top: LandingForm & { turn: Turn }; mid: LandingForm & { turn: Turn }; bottom: LandingForm };
type Kind = keyof LandingsForm;

const FOUR_FT: Dim = { ft: "4", in: "0" };
const blank = (): LandingForm => ({ on: false, len: FOUR_FT, depth: FOUR_FT });
export const defaultLandings = (): LandingsForm => ({ top: { ...blank(), turn: "straight" }, mid: { ...blank(), turn: "straight" }, bottom: blank() });

const toIn = (v: Dim) => (Number(v.ft) || 0) * 12 + (Number(v.in) || 0);
const toDim = (n: number): Dim => ({ ft: String(Math.floor(n / 12)), in: String(Math.round(n % 12)) });
const KINDS: { key: Kind; label: string }[] = [
  { key: "top", label: "Top" },
  { key: "mid", label: "Middle" },
  { key: "bottom", label: "Bottom" },
];

export function toLandings(f: LandingsForm): StairLandings {
  const one = (l: LandingForm): LandingIn | null => (l.on ? { lenIn: toIn(l.len), depthIn: toIn(l.depth) } : null);
  const top = one(f.top);
  const mid = one(f.mid);
  return { top: top ? { ...top, turn: f.top.turn } : null, mid: mid ? { ...mid, turn: f.mid.turn } : null, bottom: one(f.bottom) };
}

export function fromLandings(l: StairLandings): LandingsForm {
  const one = (x: LandingIn | null): LandingForm => (x ? { on: true, len: toDim(x.lenIn), depth: toDim(x.depthIn) } : blank());
  return { top: { ...one(l.top), turn: l.top?.turn ?? "straight" }, mid: { ...one(l.mid), turn: l.mid?.turn ?? "straight" }, bottom: one(l.bottom) };
}

export function landingError(f: LandingsForm, stairWidth: number): string | null {
  for (const { key, label } of KINDS) {
    const l = f[key];
    if (!l.on) continue;
    if (toIn(l.len) < stairWidth) return `${label} landing must be at least as wide as the stairs (${stairWidth / 12}').`;
    const turned = (key === "mid" && f.mid.turn !== "straight") || (key === "top" && f.top.turn !== "straight");
    const minDepth = turned ? stairWidth : 36;
    if (toIn(l.depth) < minDepth) return `${label} landing must be at least ${minDepth / 12}' deep${minDepth > 36 ? " to turn" : ""}.`;
    if (toIn(l.len) > 480 || toIn(l.depth) > 480) return "Landings can be at most 40' per side.";
  }
  return null;
}

// Multi-select chips for top / middle / bottom landings, plus a size (and turn) for each one picked.
export function LandingFields({ value, onChange, error }: { value: LandingsForm; onChange: (v: LandingsForm) => void; error: boolean }) {
  const s = useStyles();
  const set = <K extends Kind>(k: K, patch: Partial<LandingsForm[K]>) => onChange({ ...value, [k]: { ...value[k], ...patch } });

  return (
    <>
      <View style={s.field} testID="landing-toggles">
        <Text style={s.label}>Landings</Text>
        <View style={s.chips}>
          {KINDS.map(({ key, label }) => {
            const on = value[key].on;
            return (
              <Pressable
                key={key}
                testID={`landing-toggle-${key}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                onPress={() => {
                  if (Platform.OS !== "web") Haptics.selectionAsync();
                  set(key, { on: !on });
                }}
                style={[s.chip, on && s.chipOn]}
              >
                <Text style={[s.chipText, on && s.chipTextOn]}>{on ? "✓ " : ""}{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={s.hint}>Pick any combination. Each landing is framed like the deck. Left and right are as seen walking down the stairs.</Text>
      </View>
      {KINDS.filter(({ key }) => value[key].on).map(({ key, label }) => (
        <View key={key}>
          {key === "top" && (
            <Segmented
              testID="seg-landing-top-turn"
              label="Top landing · stairs come off"
              value={value.top.turn}
              onChange={(t) => set("top", { turn: t })}
              options={[
                { label: "Front", value: "straight" as Turn },
                { label: "Left side", value: "left" as Turn },
                { label: "Right side", value: "right" as Turn },
              ]}
            />
          )}
          {key === "mid" && (
            <Segmented
              testID="seg-landing-mid-turn"
              label="Middle landing · stairs continue"
              value={value.mid.turn}
              onChange={(t) => set("mid", { turn: t })}
              options={[
                { label: "Straight", value: "straight" as Turn },
                { label: "Turn left", value: "left" as Turn },
                { label: "Turn right", value: "right" as Turn },
              ]}
            />
          )}
          <DimInput testID={`input-landing-${key}-len`} label={`${label} landing · width across stairs`} feet={value[key].len.ft} inches={value[key].len.in} onFeet={(v) => set(key, { len: { ...value[key].len, ft: v } })} onInches={(v) => set(key, { len: { ...value[key].len, in: v } })} error={error} />
          <DimInput testID={`input-landing-${key}-depth`} label={`${label} landing · depth`} feet={value[key].depth.ft} inches={value[key].depth.in} onFeet={(v) => set(key, { depth: { ...value[key].depth, ft: v } })} onInches={(v) => set(key, { depth: { ...value[key].depth, in: v } })} error={error} />
        </View>
      ))}
    </>
  );
}

const useStyles = makeStyles((c) => ({
  field: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  label: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface, marginBottom: 8 },
  chips: { flexDirection: "row", gap: 8 },
  chip: { flex: 1, minHeight: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceTertiary },
  chipOn: { backgroundColor: c.brandPrimary },
  chipText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface },
  chipTextOn: { color: c.onBrandPrimary },
  hint: { fontFamily: fonts.text, fontSize: 12, color: c.muted, marginTop: 8 },
}));
