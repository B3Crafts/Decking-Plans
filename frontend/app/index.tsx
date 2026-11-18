import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardAwareScrollViewRef, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderMenu } from "@/src/components/HeaderMenu";
import { BigButton, DimInput, SectionLabel, Segmented } from "@/src/components/ui";
import { deckShape } from "@/src/deck";
import type { JoistSize, Railing, Shape, StairSide, WingPos } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles } from "@/src/theme";

const toIn = (ft: string, inch: string) => (Number(ft) || 0) * 12 + (Number(inch) || 0);
const deckEdges = (i: Parameters<typeof deckShape>[0]) => deckShape(i).edges;

export default function InputScreen() {
  const s = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState({ ft: "16", in: "0" });
  const [depth, setDepth] = useState({ ft: "12", in: "0" });
  const [height, setHeight] = useState({ ft: "3", in: "0" });
  const [spacing, setSpacing] = useState<12 | 16 | 24>(16);
  const [boardType, setBoardType] = useState<"composite" | "wood">("wood");
  const [joistSize, setJoistSize] = useState<JoistSize>("2x10");
  const [railing, setRailing] = useState<Railing>("none");
  const [footing, setFooting] = useState<"concrete" | "diamond">("concrete");
  const [stairSide, setStairSide] = useState<StairSide>("none");
  const [stairPos, setStairPos] = useState<"start" | "center" | "end">("center");
  const [stairWidth, setStairWidth] = useState<36 | 48 | 60>(48);
  const [attached, setAttached] = useState(true);
  const [shape, setShape] = useState<Shape>("rect");
  const { guest, status, user, logout, refresh, authFetch, ackNotice } = useSession();
  const [pending, setPending] = useState(0);
  const isAdmin = user?.role === "admin";

  // Re-check account on focus (picks up approvals) and load the admin's pending-request count.
  useFocusEffect(
    useCallback(() => {
      if (status !== "user") return;
      refresh();
      if (isAdmin) {
        authFetch("/api/admin/requests")
          .then((r) => (r.ok ? r.json() : []))
          .then((list: unknown[]) => setPending(list.length))
          .catch(() => {});
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, isAdmin]),
  );
  const [wingPos, setWingPos] = useState<WingPos>("front-left");
  const [wingW, setWingW] = useState({ ft: "8", in: "0" });
  const [wingD, setWingD] = useState({ ft: "8", in: "0" });
  const [showErrors, setShowErrors] = useState(false);
  const [editing, setEditing] = useState<{ id: string; customer: string } | null>(null);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);

  // A saved build opened with EDIT arrives here with its params: prefill every field.
  const ep = useLocalSearchParams<Record<string, string>>();
  useEffect(() => {
    if (!ep.bid) return;
    const split = (v: string | undefined) => {
      const n = Number(v) || 0;
      return { ft: String(Math.floor(n / 12)), in: String(Math.round((n % 12) * 100) / 100) };
    };
    setWidth(split(ep.w));
    setDepth(split(ep.d));
    setHeight(split(ep.h));
    if (["12", "16", "24"].includes(ep.sp)) setSpacing(Number(ep.sp) as 12 | 16 | 24);
    if (["2x8", "2x10", "2x12"].includes(ep.js)) setJoistSize(ep.js as JoistSize);
    setBoardType(ep.bt === "composite" ? "composite" : "wood");
    setRailing(ep.rl === "wood" || ep.rl === "aluminum" ? ep.rl : "none");
    setFooting(ep.ft === "diamond" ? "diamond" : "concrete");
    setStairSide((ep.ss || "none") as StairSide);
    setStairPos(ep.spos === "start" || ep.spos === "end" ? ep.spos : "center");
    if (["36", "48", "60"].includes(ep.sw)) setStairWidth(Number(ep.sw) as 36 | 48 | 60);
    setAttached(ep.at === "1");
    setShape(ep.sh === "l" ? "l" : "rect");
    if (["front-left", "front-right", "side-left", "side-right"].includes(ep.wp)) setWingPos(ep.wp as WingPos);
    if (ep.sh === "l") {
      setWingW(split(ep.ww));
      setWingD(split(ep.wd));
    }
    setEditing({ id: ep.bid, customer: ep.cn ?? "" });
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    router.setParams({ bid: undefined, cn: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ep.bid]);

  // Fresh sign-up lands here with ?welcome=1: show a one-time welcome card.
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const welcome = ep.welcome === "1" && !welcomeDismissed;
  const setWelcome = (show: boolean) => {
    if (show) return;
    setWelcomeDismissed(true);
    router.setParams({ welcome: undefined });
  };

  const signOut = async () => {
    setWelcome(false);
    await logout();
    router.replace("/login");
  };

  const w = toIn(width.ft, width.in);
  const d = toIn(depth.ft, depth.in);
  const h = toIn(height.ft, height.in);
  const ww = toIn(wingW.ft, wingW.in);
  const wd = toIn(wingD.ft, wingD.in);
  const isL = shape === "l" && !guest;
  const frontWing = wingPos.startsWith("front");

  // Stair locations follow the deck outline (house edges excluded).
  const stairEdges = deckEdges({ shape, wingPos, widthIn: Math.max(w, 1), depthIn: Math.max(d, 1), wingWidthIn: Math.max(ww, 1), wingDepthIn: Math.max(wd, 1), attached }).filter((e) => !e.house);
  const activeStair = stairEdges.find((e) => e.key === stairSide);
  const stairValue = activeStair ? stairSide : "none";

  const wingError = (): string | null => {
    if (!isL) return null;
    if (ww < 48 || wd < 48) return "WING WIDTH AND DEPTH MUST BE AT LEAST 4 FT.";
    if (frontWing && ww >= w) return "FRONT WING MUST BE NARROWER THAN THE MAIN WIDTH.";
    if (!frontWing && wd >= d) return "SIDE WING MUST BE SHALLOWER THAN THE MAIN DEPTH.";
    if (ww > 1200 || wd > 1200) return "MAX SIZE IS 100 FT PER SIDE.";
    return null;
  };

  const validate = (): string | null => {
    if (w < 48 || d < 48) return "WIDTH AND DEPTH MUST BE AT LEAST 4 FT.";
    if (w > 1200 || d > 1200) return "MAX SIZE IS 100 FT PER SIDE.";
    if (h < 6) return "HEIGHT MUST BE AT LEAST 6 IN.";
    return wingError();
  };
  const currentError = validate();
  const error = showErrors ? currentError : null;

  const generate = () => {
    if (currentError) return setShowErrors(true);
    setShowErrors(false);
    router.push({
      pathname: "/results",
      params: {
        w: String(w), d: String(d), h: String(h), sp: String(spacing), js: joistSize, bt: boardType, rl: railing, ft: footing,
        ss: stairValue, spos: stairPos, sw: String(stairWidth), at: attached ? "1" : "0",
        sh: isL ? "l" : "rect", wp: wingPos, ww: String(ww), wd: String(wd),
        ...(editing ? { bid: editing.id, cn: editing.customer } : {}),
      },
    });
  };

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <View style={s.headerRow}>
          {guest ? (
            <View style={s.guestBadge} testID="guest-mode-badge">
              <Text style={s.guestBadgeText}>{user?.access_request === "pending" ? "APPROVAL PENDING" : "GUEST MODE"}</Text>
            </View>
          ) : (
            <Text style={s.userTag} numberOfLines={1} testID="header-username">@{user?.username}</Text>
          )}
          <HeaderMenu
            badge={isAdmin ? pending : 0}
            items={[
              ...(isAdmin ? [{ key: "alerts", label: `NOTIFICATIONS${pending ? ` (${pending})` : ""}`, icon: "bell-outline", testID: "open-notifications-button", onPress: () => router.push("/notifications") }] : []),
              ...(!guest ? [{ key: "saved", label: "SAVED BUILDS", icon: "folder-outline", testID: "open-saved-builds-button", onPress: () => router.push("/saved") }] : []),
              user
                ? { key: "auth", label: "LOG OUT", icon: "logout", testID: "login-button", onPress: signOut, accent: true }
                : { key: "auth", label: "LOGIN", icon: "login", testID: "login-button", onPress: () => router.push("/login"), accent: true },
            ]}
          />
        </View>
        <Text style={s.title} testID="app-title">DECK PLANNER</Text>
      </View>
      {user?.notice === "granted" && !guest && !welcome && (
        <View style={s.welcome} testID="access-granted-banner">
          <View style={s.flex1}>
            <Text style={s.welcomeTitle}>YOU NOW HAVE FULL ACCESS</Text>
            <Text style={s.welcomeText}>L-shaped decks, material lists, saving builds and PDF export are unlocked.</Text>
          </View>
          <Pressable testID="access-granted-dismiss-button" onPress={ackNotice} style={({ pressed }) => [s.editStop, pressed && s.savedBtnPressed]} hitSlop={8}>
            <Text style={s.editStopText}>GOT IT</Text>
          </Pressable>
        </View>
      )}
      {welcome && user && (
        <View style={s.welcome} testID="welcome-card">
          <View style={s.flex1}>
            <Text style={s.welcomeTitle} testID="welcome-title">WELCOME, @{user.username}</Text>
            <Text style={s.welcomeText} testID="welcome-text">
              {user.access_request === "pending"
                ? "Your account is ready. Your full access request is waiting for admin approval. You can design rectangle decks now; L-shapes, material lists, saving and PDF export unlock once you're approved."
                : !guest
                  ? "Your account is ready with full access. Start designing."
                  : "Your account is ready. You can design rectangle decks and view the blueprint."}
            </Text>
          </View>
          <Pressable testID="welcome-dismiss-button" onPress={() => setWelcome(false)} style={({ pressed }) => [s.editStop, pressed && s.savedBtnPressed]} hitSlop={8}>
            <Text style={s.editStopText}>GOT IT</Text>
          </Pressable>
        </View>
      )}
      {editing && !guest && (
        <View style={s.editBar} testID="editing-banner">
          <Text style={s.editText} numberOfLines={1}>EDITING · {editing.customer.toUpperCase()}</Text>
          <Pressable testID="stop-editing-button" onPress={() => setEditing(null)} style={({ pressed }) => [s.editStop, pressed && s.savedBtnPressed]} hitSlop={8}>
            <Text style={s.editStopText}>NEW BUILD</Text>
          </Pressable>
        </View>
      )}

      <KeyboardAwareScrollView ref={scrollRef} contentContainerStyle={s.scroll} bottomOffset={96} keyboardShouldPersistTaps="handled">
        <SectionLabel index="01" title="DIMENSIONS" />
        {guest ? (
          <View style={s.guestNote} testID="guest-restrictions-note">
            <Text style={s.guestNoteText}>
              {user?.access_request === "pending"
                ? "FULL ACCESS REQUEST PENDING APPROVAL. UNTIL THEN: RECTANGLE DECKS ONLY, NO MATERIAL LISTS, SAVING OR PDF EXPORT."
                : user?.access_request === "denied"
                  ? "FULL ACCESS REQUEST WAS DENIED. RECTANGLE DECKS ONLY, NO MATERIAL LISTS, SAVING OR PDF EXPORT."
                  : user?.access_request === "revoked"
                    ? "FULL ACCESS WAS REMOVED BY THE ADMIN. RECTANGLE DECKS ONLY, NO MATERIAL LISTS, SAVING OR PDF EXPORT."
                    : user
                    ? "GUEST ACCOUNT: RECTANGLE DECKS ONLY, NO MATERIAL LISTS, SAVING OR PDF EXPORT."
                    : "GUEST: RECTANGLE DECKS ONLY. LOG IN FOR L-SHAPES, MATERIAL LISTS, SAVING AND PDF EXPORT."}
            </Text>
          </View>
        ) : (
          <Segmented testID="seg-shape" label="DECK SHAPE" value={shape} onChange={setShape} options={[{ label: "RECTANGLE", value: "rect" }, { label: "L-SHAPE", value: "l" }]} />
        )}
        <DimInput testID="input-width" label={isL ? "MAIN WIDTH · ALONG HOUSE" : "WIDTH · ALONG HOUSE"} feet={width.ft} inches={width.in} onFeet={(v) => setWidth({ ...width, ft: v })} onInches={(v) => setWidth({ ...width, in: v })} error={!!error && (w < 48 || w > 1200)} />
        <DimInput testID="input-depth" label={isL ? "MAIN DEPTH · PROJECTION" : "DEPTH · PROJECTION"} feet={depth.ft} inches={depth.in} onFeet={(v) => setDepth({ ...depth, ft: v })} onInches={(v) => setDepth({ ...depth, in: v })} error={!!error && (d < 48 || d > 1200)} />
        {isL && (
          <>
            <Segmented
              testID="seg-wing-pos"
              label="WING LOCATION"
              value={wingPos}
              onChange={setWingPos}
              columns={2}
              options={[
                { label: "FRONT · LEFT", value: "front-left" },
                { label: "FRONT · RIGHT", value: "front-right" },
                { label: "SIDE · LEFT", value: "side-left" },
                { label: "SIDE · RIGHT", value: "side-right" },
              ]}
            />
            <DimInput testID="input-wing-width" label={frontWing ? "WING WIDTH · LEFT TO RIGHT" : "WING WIDTH · OUT FROM MAIN"} feet={wingW.ft} inches={wingW.in} onFeet={(v) => setWingW({ ...wingW, ft: v })} onInches={(v) => setWingW({ ...wingW, in: v })} error={!!error && !!wingError()} />
            <DimInput testID="input-wing-depth" label={frontWing ? "WING DEPTH · BEYOND MAIN FRONT" : "WING DEPTH · FROM HOUSE"} feet={wingD.ft} inches={wingD.in} onFeet={(v) => setWingD({ ...wingD, ft: v })} onInches={(v) => setWingD({ ...wingD, in: v })} error={!!error && !!wingError()} />
          </>
        )}
        <DimInput testID="input-height" label="HEIGHT · ABOVE GRADE" feet={height.ft} inches={height.in} onFeet={(v) => setHeight({ ...height, ft: v })} onInches={(v) => setHeight({ ...height, in: v })} error={!!error && h < 6} />
        <View style={s.area}>
          <Text style={s.areaLabel}>AREA</Text>
          <Text style={s.areaValue} testID="area-value">{((w * d + (isL ? ww * wd : 0)) / 144).toFixed(1)} SQ FT</Text>
        </View>

        <SectionLabel index="02" title="STRUCTURE" />
        <Segmented testID="seg-attached" label="SUPPORT" value={attached} onChange={setAttached} options={[{ label: "LEDGER", value: true }, { label: "FREESTANDING", value: false }]} />
        <Segmented testID="seg-spacing" label="JOIST SPACING (ON CENTER)" value={spacing} onChange={setSpacing} options={[{ label: '12"', value: 12 }, { label: '16"', value: 16 }, { label: '24"', value: 24 }]} />
        <Segmented testID="seg-joist-size" label="BOARD WIDTH · JOISTS & FRAMING" value={joistSize} onChange={setJoistSize} options={[{ label: "2x8", value: "2x8" }, { label: "2x10", value: "2x10" }, { label: "2x12", value: "2x12" }]} />
        <Segmented testID="seg-footing" label="FOOTINGS" value={footing} onChange={setFooting} options={[{ label: "CONCRETE", value: "concrete" }, { label: "DIAMOND PIER", value: "diamond" }]} />

        <SectionLabel index="03" title="DECKING" />
        <Segmented testID="seg-board-type" label="DECK BOARD TYPE" value={boardType} onChange={setBoardType} options={[{ label: "5/4 WOOD", value: "wood" }, { label: "COMPOSITE", value: "composite" }]} />

        <SectionLabel index="04" title="RAILING" />
        <Segmented testID="seg-railing" label={h > 30 ? 'RAILING · REQUIRED OVER 30"' : "RAILING · EXPOSED SIDES"} value={railing} onChange={setRailing} options={[{ label: "NONE", value: "none" }, { label: "WOOD", value: "wood" }, { label: "ALUMINUM", value: "aluminum" }]} />

        <SectionLabel index="05" title="STAIRS" />
        <Segmented
          testID="seg-stair-side"
          label="LOCATION"
          value={stairValue}
          onChange={setStairSide}
          columns={3}
          options={[{ label: "NONE", value: "none" as StairSide }, ...stairEdges.map((e) => ({ label: e.label, value: e.key as StairSide }))]}
        />
        {activeStair && (
          <>
            <Segmented
              testID="seg-stair-pos"
              label="POSITION ON SIDE"
              value={stairPos}
              onChange={setStairPos}
              options={
                !activeStair.vertical
                  ? [{ label: "LEFT", value: "start" }, { label: "CENTER", value: "center" }, { label: "RIGHT", value: "end" }]
                  : [{ label: attached ? "HOUSE END" : "BACK", value: "start" }, { label: "CENTER", value: "center" }, { label: "FRONT", value: "end" }]
              }
            />
            <Segmented testID="seg-stair-width" label="STAIR WIDTH" value={stairWidth} onChange={setStairWidth} options={[{ label: "3'", value: 36 }, { label: "4'", value: 48 }, { label: "5'", value: 60 }]} />
          </>
        )}
        <View style={s.endRule} />
      </KeyboardAwareScrollView>

      <KeyboardStickyView>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          {error && (
            <View style={s.errorBox} testID="input-error">
              <Text style={s.errorText}>{error}</Text>
            </View>
          )}
          <BigButton testID="generate-blueprint-button" label="GENERATE BLUEPRINT" onPress={generate} />
        </View>
      </KeyboardStickyView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  kicker: { fontFamily: fonts.mono, fontSize: 12, color: c.brand, letterSpacing: 1.5 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  userTag: { flex: 1, marginRight: 12, fontFamily: fonts.mono, fontSize: 12, color: c.muted, letterSpacing: 1 },
  savedBtnPressed: { backgroundColor: c.surfaceTertiary },
  guestBadge: { backgroundColor: c.brandPrimary, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  guestBadgeText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onBrandPrimary, letterSpacing: 1 },
  guestNote: { borderTopWidth: 2, borderColor: c.border, backgroundColor: c.brandTertiary, padding: 12 },
  guestNoteText: { fontFamily: fonts.mono, fontSize: 12, color: c.onBrandTertiary, lineHeight: 18 },
  title: { fontFamily: fonts.display, fontSize: 40, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  scroll: { paddingBottom: 24 },
  area: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.surfaceInverse },
  areaLabel: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurfaceInverse, letterSpacing: 1 },
  areaValue: { fontFamily: fonts.mono, fontSize: 20, fontWeight: "700", color: c.brand },
  endRule: { borderTopWidth: 2, borderColor: c.border },
  flex1: { flex: 1 },
  welcome: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, paddingRight: 8, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  welcomeTitle: { fontFamily: fonts.display, fontSize: 18, fontWeight: "900", color: c.brand, letterSpacing: 0.5 },
  welcomeText: { fontFamily: fonts.mono, fontSize: 12, color: c.onSurfaceInverse, lineHeight: 18, marginTop: 4 },
  editBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 6, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  editText: { flex: 1, fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse, letterSpacing: 1 },
  editStop: { borderWidth: 2, borderColor: c.onSurfaceInverse, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  editStopText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurfaceInverse, letterSpacing: 1 },
  errorBox: { marginBottom: 12, padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 14, color: c.error },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 2, borderColor: c.border, backgroundColor: c.surface },
}));
