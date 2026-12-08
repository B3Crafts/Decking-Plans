import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

import { useTheme } from "@/src/theme";

// Decorative green waves. "home": deep green header wave plus soft waves along the bottom (fills its parent).
// "header": a light mint wave behind the top bar of the other screens.
export function WaveBackground({ variant }: { variant: "home" | "header" | "banner" }) {
  const { colors: c } = useTheme();
  // Unique gradient ids: on web every screen in the stack shares one document, and a hidden screen's gradient would be picked up.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const g = (name: string) => `${name}${uid}`;
  // "banner": deep green header block with a wavy bottom edge, filling its parent (login / sign-up headers).
  if (variant === "banner")
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 200" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={g("ban")} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c.waveDeep} />
              <Stop offset="1" stopColor={c.waveMid} />
            </LinearGradient>
            <LinearGradient id={g("banb")} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={c.waveMid} />
              <Stop offset="1" stopColor={c.waveBright} />
            </LinearGradient>
          </Defs>
          <Path d="M0 0 H400 V140 C330 165 250 190 150 182 C90 177 40 182 0 196 Z" fill={`url(#${g("ban")})`} />
          <Path d="M0 196 C40 182 90 177 150 182 C250 190 330 165 400 140 V152 C330 180 250 200 150 192 C90 187 40 192 0 200 Z" fill={`url(#${g("banb")})`} opacity={0.85} />
        </Svg>
      </View>
    );
  if (variant === "header")
    return (
      <View pointerEvents="none" style={s.header}>
        <Svg width="100%" height="100%" viewBox="0 0 400 200" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={g("hdr")} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={c.waveMist} />
              <Stop offset="1" stopColor={c.waveMistSoft} />
            </LinearGradient>
          </Defs>
          <Path d="M0 0 H400 V150 C320 120 250 190 150 175 C90 166 40 150 0 165 Z" fill={`url(#${g("hdr")})`} />
          <Path d="M0 165 C40 150 90 166 150 175 C250 190 320 120 400 150 V158 C320 130 250 198 150 183 C90 174 40 158 0 172 Z" fill={c.waveBright} opacity={0.35} />
        </Svg>
      </View>
    );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 400 900" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={g("top")} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.waveDeep} />
            <Stop offset="1" stopColor={c.waveMid} />
          </LinearGradient>
          <LinearGradient id={g("bright")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={c.waveMid} />
            <Stop offset="1" stopColor={c.waveBright} />
          </LinearGradient>
          <LinearGradient id={g("bottom")} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.waveDeep} />
            <Stop offset="0.6" stopColor={c.waveMid} />
            <Stop offset="1" stopColor={c.waveBright} />
          </LinearGradient>
        </Defs>
        {/* Header */}
        <Path d="M0 0 H400 V170 C330 210 250 250 150 240 C90 234 40 245 0 270 Z" fill={`url(#${g("top")})`} />
        <Path d="M0 270 C40 245 90 234 150 240 C250 250 330 210 400 170 V190 C330 235 250 268 150 258 C90 252 40 262 0 285 Z" fill={`url(#${g("bright")})`} opacity={0.85} />
        {/* Bottom waves */}
        <Path d="M0 640 C80 700 170 760 260 770 C320 776 370 760 400 745 V900 H0 Z" fill={c.waveMist} opacity={0.7} />
        <Path d="M0 700 C70 760 150 800 240 810 C310 818 360 800 400 790 V900 H0 Z" fill={`url(#${g("bottom")})`} opacity={0.9} />
        <Path d="M0 790 C90 830 200 850 300 840 C350 835 380 828 400 820 V900 H0 Z" fill={c.waveDeep} />
      </Svg>
    </View>
  );
}

const s = StyleSheet.create({
  // Bleeds past the screen padding and up under the status bar; content after it draws on top.
  header: { position: "absolute", top: -200, left: -40, right: -40, height: 270 },
});
