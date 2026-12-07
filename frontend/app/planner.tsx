import { Redirect, useFocusEffect, useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardAwareScrollViewRef, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BackButton } from "@/src/components/BackButton";
import { TopBar } from "@/src/components/AppMenu";
import { UnsavedDialog } from "@/src/components/UnsavedDialog";
import { defaultLandings, fromLandings, LandingFields, landingError, LandingsForm, toLandings } from "@/src/components/LandingFields";
import { BigButton, Card, DimInput, SectionLabel, Segmented } from "@/src/components/ui";
import { CustomShapeEditor, fromCustom, toCustom, type EditSide } from "@/src/components/CustomShapeEditor";
import { customError, DEFAULT_CUSTOM, encodeCustom, parseCustom } from "@/src/custom-shape";
import { deckShape, encodeCorners, encodeLandings, ftIn, parseCorners, NO_LANDINGS, parseLandings } from "@/src/deck";
import type { JoistSize, Pattern, Railing, Shape, StairSide, WingPos } from "@/src/deck";
import { fonts } from "@/src/fonts";
import { useSubscription } from "@/src/revenuecat";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";
import { saveBuild, takeSave } from "@/src/builds";
import { buildSummary, planFromParams, saveParams } from "@/src/deck-params";

const toIn = (ft: string, inch: string) => (Number(ft) || 0) * 12 + (Number(inch) || 0);
const deckEdges = (i: Parameters<typeof deckShape>[0]) => deckShape(i).edges;

// Starting values for a fresh build (also used by NEW BUILD while editing).
const DEFAULTS = {
  width: { ft: "16", in: "0" },
  depth: { ft: "12", in: "0" },
  height: { ft: "3", in: "0" },
  spacing: 16 as 12 | 16 | 24,
  boardType: "wood" as "composite" | "wood",
  pattern: "straight" as Pattern,
  joistSize: "2x10" as JoistSize,
  railing: "none" as Railing,
  footing: "concrete" as "concrete" | "diamond",
  stairSide: "none" as StairSide,
  stairPos: "center" as "start" | "center" | "end",
  stairWidth: 48 as 36 | 48 | 60,
  stairFrame: false,
  rainEscape: false,
  attached: true,
  shape: "rect" as Shape,
  wingPos: "front-left" as WingPos,
  wingW: { ft: "8", in: "0" },
  wingD: { ft: "8", in: "0" },
  wing2W: { ft: "6", in: "0" },
  wing2D: { ft: "8", in: "0" },
};

export default function InputScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(DEFAULTS.width);
  const [depth, setDepth] = useState(DEFAULTS.depth);
  const [height, setHeight] = useState(DEFAULTS.height);
  const [spacing, setSpacing] = useState(DEFAULTS.spacing);
  const [boardType, setBoardType] = useState(DEFAULTS.boardType);
  const [pattern, setPattern] = useState(DEFAULTS.pattern);
  const [joistSize, setJoistSize] = useState(DEFAULTS.joistSize);
  const [railing, setRailing] = useState(DEFAULTS.railing);
  const [footing, setFooting] = useState(DEFAULTS.footing);
  const [stairSide, setStairSide] = useState(DEFAULTS.stairSide);
  const [stairPos, setStairPos] = useState(DEFAULTS.stairPos);
  const [stairWidth, setStairWidth] = useState(DEFAULTS.stairWidth);
  const [stairFrame, setStairFrame] = useState(DEFAULTS.stairFrame);
  const [rainEscape, setRainEscape] = useState(DEFAULTS.rainEscape);
  const [landings, setLandings] = useState<LandingsForm>(defaultLandings);
  const [attached, setAttached] = useState(DEFAULTS.attached);
  const [shape, setShape] = useState(DEFAULTS.shape);
  const [corners, setCorners] = useState<Record<number, { ft: string; in: string }>>({}); // angled corner cuts
  const [customSides, setCustomSides] = useState<EditSide[]>(() => fromCustom(DEFAULT_CUSTOM));
  const { guest, needsPayment, needsFirstPayment, status, user, refresh, authFetch, ackNotice } = useSession();
  const monthly = useSubscription().offerings?.current?.monthly?.product.priceString;
  const fee = monthly ? `${monthly}/month` : "the monthly fee";
  const canUpgrade = guest && !!user && (user.access_request === "none" || user.access_request === "denied");

  // Re-check account on focus (picks up approvals).
  useFocusEffect(
    useCallback(() => {
      if (status === "user") refresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]),
  );
  const [wingPos, setWingPos] = useState(DEFAULTS.wingPos);
  const [wingW, setWingW] = useState(DEFAULTS.wingW);
  const [wingD, setWingD] = useState(DEFAULTS.wingD);
  const [wing2W, setWing2W] = useState(DEFAULTS.wing2W); // U / wrap: right wing
  const [wing2D, setWing2D] = useState(DEFAULTS.wing2D);
  const [showErrors, setShowErrors] = useState(false);
  const baselineRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const [allowLeave, setAllowLeave] = useState(false);
  const captureBaseline = useRef(false);
  const [editing, setEditing] = useState<{ id: string; customer: string } | null>(null);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);

  // Coming back from the results screen after it saved (renamed or "save as new"): follow that build.
  useFocusEffect(
    useCallback(() => {
      const saved = takeSave();
      if (saved) {
        setEditing((cur) => (cur && (saved.prevId === cur.id || saved.id === cur.id) ? { id: saved.id, customer: saved.customer } : cur));
        captureBaseline.current = true; // the blueprint just saved these same fields
      }
    }, []),
  );

  // A saved build opened with EDIT arrives here with its params: prefill every field.
  const ep = useLocalSearchParams<Record<string, string>>();
  const applyEdit = (ep: Record<string, string>) => {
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
    setPattern(ep.pat === "diagonal" || ep.pat === "herringbone" ? ep.pat : "straight");
    setRailing(ep.rl === "wood" || ep.rl === "aluminum" ? ep.rl : "none");
    setFooting(ep.ft === "diamond" ? "diamond" : "concrete");
    setStairSide((ep.ss || "none") as StairSide);
    setStairPos(ep.spos === "start" || ep.spos === "end" ? ep.spos : "center");
    if (["36", "48", "60"].includes(ep.sw)) setStairWidth(Number(ep.sw) as 36 | 48 | 60);
    setStairFrame(ep.stf === "1");
    setRainEscape(ep.rx === "1");
    setLandings(fromLandings(parseLandings(ep.lt, ep.lm, ep.lb)));
    setAttached(ep.at === "1");
    setShape(ep.sh === "l" || ep.sh === "u" || ep.sh === "wrap" || ep.sh === "corner" || ep.sh === "custom" ? ep.sh : "rect");
    setCustomSides(fromCustom(ep.sh === "custom" && parseCustom(ep.cs).length ? parseCustom(ep.cs) : DEFAULT_CUSTOM));
    if (["front-left", "front-right", "side-left", "side-right"].includes(ep.wp)) setWingPos(ep.wp as WingPos);
    if (ep.sh === "l" || ep.sh === "u" || ep.sh === "wrap" || ep.sh === "corner") {
      setWingW(split(ep.ww));
      setWingD(split(ep.wd));
    }
    if ((ep.sh === "u" || ep.sh === "wrap") && ep.w2w) {
      setWing2W(split(ep.w2w));
      setWing2D(split(ep.w2d));
    }
    setCorners(Object.fromEntries(Object.entries(parseCorners(ep.ch)).map(([k, v]) => [k, split(String(v))])));
    setEditing({ id: ep.bid, customer: ep.cn ?? "" });
    captureBaseline.current = true;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setAllowLeave(false); // guard is active again for the newly loaded build
    setNameError(false);
  };
  useEffect(() => {
    if (!ep.bid) return;
    const incoming = { ...ep };
    router.setParams({ bid: undefined, cn: undefined });
    // Opening another saved build while this one has unsaved edits: ask first.
    if (dirtyRef.current) setPendingLeave(() => () => applyEdit(incoming));
    else applyEdit(incoming);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ep.bid]);

  // NEW BUILD while editing: leave edit mode and put every field back to its starting value.
  const startNewBuild = () => {
    setWidth(DEFAULTS.width);
    setDepth(DEFAULTS.depth);
    setHeight(DEFAULTS.height);
    setSpacing(DEFAULTS.spacing);
    setBoardType(DEFAULTS.boardType);
    setPattern(DEFAULTS.pattern);
    setJoistSize(DEFAULTS.joistSize);
    setRailing(DEFAULTS.railing);
    setFooting(DEFAULTS.footing);
    setStairSide(DEFAULTS.stairSide);
    setStairPos(DEFAULTS.stairPos);
    setStairWidth(DEFAULTS.stairWidth);
    setStairFrame(DEFAULTS.stairFrame);
    setRainEscape(DEFAULTS.rainEscape);
    setLandings(defaultLandings());
    setAttached(DEFAULTS.attached);
    setShape(DEFAULTS.shape);
    setCorners({});
    setWingPos(DEFAULTS.wingPos);
    setWingW(DEFAULTS.wingW);
    setWingD(DEFAULTS.wingD);
    setWing2W(DEFAULTS.wing2W);
    setWing2D(DEFAULTS.wing2D);
    setShowErrors(false);
    setNameError(false);
    setEditing(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Fresh sign-up lands here with ?welcome=1: show a one-time welcome card.
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const welcome = ep.welcome === "1" && !welcomeDismissed;
  const setWelcome = (show: boolean) => {
    if (show) return;
    setWelcomeDismissed(true);
    router.setParams({ welcome: undefined });
  };

  const w = toIn(width.ft, width.in);
  const d = toIn(depth.ft, depth.in);
  const h = toIn(height.ft, height.in);
  const ww = toIn(wingW.ft, wingW.in);
  const wd = toIn(wingD.ft, wingD.in);
  const w2w = toIn(wing2W.ft, wing2W.in);
  const w2d = toIn(wing2D.ft, wing2D.in);
  const isL = shape === "l" && !guest;
  const twoWings = (shape === "u" || shape === "wrap") && !guest;
  const isCorner = shape === "corner" && !guest;
  const isCustom = shape === "custom" && !guest;
  const custom = toCustom(customSides);
  const customErr = isCustom ? customError(custom, attached) : null;
  const hasWing = isL || twoWings || isCorner || isCustom;
  const frontWing = shape === "u" || wingPos.startsWith("front");

  // Stair locations follow the deck outline (house edges excluded).
  const wing2 = { wing2WidthIn: Math.max(w2w, 1), wing2DepthIn: Math.max(w2d, 1) };
  // An unfinished custom outline falls back to a rectangle until it closes.
  const liveKind = guest || customErr ? "rect" : shape;
  const stairEdges = deckEdges({ custom, shape: liveKind, wingPos, widthIn: Math.max(w, 1), depthIn: Math.max(d, 1), wingWidthIn: Math.max(ww, 1), wingDepthIn: Math.max(wd, 1), ...wing2, attached }).filter((e) => !e.house && !e.key.startsWith("angle"));
  const cornerIn: Record<number, number> = Object.fromEntries(Object.entries(corners).map(([k, v]) => [k, toIn(v.ft, v.in)]));
  const liveShape = deckShape({ custom, shape: liveKind, wingPos, widthIn: Math.max(w, 1), depthIn: Math.max(d, 1), wingWidthIn: Math.max(ww, 1), wingDepthIn: Math.max(wd, 1), ...wing2, attached, corners: guest ? {} : cornerIn });
  const cornerOpts = liveShape.cornerOptions;
  const outlineArea = Math.abs(liveShape.outline.reduce((a, p, k) => { const q = liveShape.outline[(k + 1) % liveShape.outline.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2 / 144;
  const resetCorners = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setCorners({});
  };
  const toggleCorner = (k: number) =>
    setCorners((cur) => {
      const next = { ...cur };
      if (next[k]) delete next[k];
      else next[k] = { ft: "2", in: "0" };
      return next;
    });
  const activeStair = stairEdges.find((e) => e.key === stairSide);
  const stairValue = activeStair ? stairSide : "none";
  const stairEdgeLen = liveShape.edges.find((e) => e.key === stairValue)?.len ?? Infinity;

  const wingError = (): string | null => {
    if (twoWings) {
      if (ww < 48 || wd < 48 || w2w < 48 || w2d < 48) return "Each wing must be at least 4 ft wide and deep.";
      if (shape === "u" && ww + w2w > w - 24) return "The two front wings must leave at least 2 ft open between them.";
      if (shape === "wrap" && (wd >= d || w2d >= d)) return "Side wings must be shallower than the main depth.";
      if (ww > 1200 || wd > 1200 || w2w > 1200 || w2d > 1200) return "Max size is 100 ft per side.";
      return null;
    }
    if (isCorner) {
      if (ww < 48 || wd < 48) return "Side width and length along the house must be at least 4 ft.";
      if (ww > 1200 || wd > 1200) return "Max size is 100 ft per side.";
      return null;
    }
    if (!isL) return null;
    if (ww < 48 || wd < 48) return "Wing width and depth must be at least 4 ft.";
    if (frontWing && ww >= w) return "Front wing must be narrower than the main width.";
    if (!frontWing && wd >= d) return "Side wing must be shallower than the main depth.";
    if (ww > 1200 || wd > 1200) return "Max size is 100 ft per side.";
    return null;
  };

  const validate = (): string | null => {
    if (customErr) return customErr;
    if (!isCustom && (w < 48 || d < 48)) return "Width and depth must be at least 4 ft.";
    if (!isCustom && (w > 1200 || d > 1200)) return "Max size is 100 ft per side.";
    if (h < 6) return "Height must be at least 6 in.";
    if (activeStair) {
      const le = landingError(landings, stairWidth);
      if (le) return le;
    }
    return wingError();
  };
  const currentError = validate();
  const error = showErrors ? currentError : null;

  const currentParams = (): Record<string, string> => ({
    w: String(w), d: String(d), h: String(h), sp: String(spacing), js: joistSize, bt: boardType, pat: pattern, rl: railing, ft: footing,
    ss: stairValue, spos: stairPos, sw: String(stairWidth), stf: activeStair && stairFrame ? "1" : "0", rx: rainEscape ? "1" : "0", at: attached ? "1" : "0",
    sh: hasWing ? shape : "rect", wp: isCorner ? (wingPos === "side-left" ? "side-left" : "side-right") : wingPos, ww: String(ww), wd: String(wd), w2w: twoWings ? String(w2w) : "", w2d: twoWings ? String(w2d) : "", ch: guest || isCustom ? "" : encodeCorners(cornerIn),
    cs: isCustom ? encodeCustom(custom) : "",
    ...encodeLandings(activeStair ? toLandings(landings) : NO_LANDINGS),
    // Colours chosen on the colour page travel with a saved build being edited.
    ...(editing ? { dl: ep.dl ?? "", dc: ep.dc ?? "", fc: ep.fc ?? "" } : {}),
  });

  const generate = () => {
    if (currentError) return setShowErrors(true);
    setShowErrors(false);
    router.push({
      pathname: "/colors",
      params: { ...currentParams(), ...(editing ? { bid: editing.id, cn: editing.customer } : {}) },
    });
  };

  // SAVE while editing: update the saved build in place with the current fields and name.
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const saveEdit = async (): Promise<boolean> => {
    if (!editing || saving) return false;
    if (currentError) {
      setShowErrors(true);
      return false;
    }
    const name = editing.customer.trim();
    if (!name) {
      setNameError(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return false;
    }
    const params = currentParams();
    const plan = planFromParams(params, guest);
    if (!plan) {
      setShowErrors(true);
      return false;
    }
    setShowErrors(false);
    setSaving(true);
    try {
      const saved = await saveBuild(authFetch, { customer: name, summary: buildSummary(plan), params: saveParams(params, plan) }, editing.id);
      setEditing({ id: saved.id, customer: saved.customer });
      baselineRef.current = JSON.stringify({ p: params, n: saved.customer.trim() });
      setSaveMsg(`Saved · ${saved.customer}`);
      return true;
    } catch {
      setSaveMsg("Could not save. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Unsaved-changes guard: compare the current fields + name with what was last loaded or saved.
  const snapshot = editing && !guest ? JSON.stringify({ p: currentParams(), n: editing.customer.trim() }) : null;
  useEffect(() => {
    if (captureBaseline.current && snapshot) {
      baselineRef.current = snapshot;
      captureBaseline.current = false;
    }
  });
  const dirty = !!snapshot && baselineRef.current !== null && !captureBaseline.current && snapshot !== baselineRef.current;
  // Leaving the screen (Back, Menu → Home, swipe/hardware back) is held while there are unsaved edits.
  const leaveRef = useRef<(() => void) | null>(null);
  dirtyRef.current = dirty && !allowLeave;
  usePreventRemove(dirty && !allowLeave, ({ repeat }) => setPendingLeave(() => repeat));
  const leave = (go: () => void) => {
    leaveRef.current = go;
    setPendingLeave(null);
    setAllowLeave(true); // re-render without the guard first, then go
  };
  useEffect(() => {
    if (!allowLeave || !leaveRef.current) return;
    const go = leaveRef.current;
    leaveRef.current = null;
    go(); // stays unguarded: the screen is leaving, or a new build load re-arms the guard
  }, [allowLeave]);
  const onNewBuild = () => (dirty ? setPendingLeave(() => startNewBuild) : startNewBuild());

  useEffect(() => {
    if (!saveMsg) return;
    const t = setTimeout(() => setSaveMsg(null), 2500);
    return () => clearTimeout(t);
  }, [saveMsg]);

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (needsFirstPayment) return <Redirect href="/subscribe" />;

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          <BackButton testID="planner-back-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        </TopBar>
        <ScreenTitle testID="app-title">DECK-IT</ScreenTitle>
        {guest ? (
          <View style={s.guestBadge} testID="guest-mode-badge">
            <Text style={s.guestBadgeText}>{needsPayment ? "Subscription needed" : user?.access_request === "pending" ? "Approval pending" : "Guest mode"}</Text>
          </View>
        ) : (
          <Text style={s.userTag} numberOfLines={1} testID="header-username">@{user?.username}{user?.level ? ` · ${user.level === "member" ? "Member" : "Leader"}` : ""}</Text>
        )}
      </View>

      <KeyboardAwareScrollView ref={scrollRef} contentContainerStyle={s.scroll} bottomOffset={96} keyboardShouldPersistTaps="handled">
        {user?.notice === "granted" && !guest && !welcome && (
          <Banner testID="access-granted-banner" title="You now have full access" text="L-shaped decks, material lists, saving builds and PDF export are unlocked." action="Got it" actionTestID="access-granted-dismiss-button" onAction={ackNotice} />
        )}
        {welcome && user && (
          <Banner
            testID="welcome-card"
            titleTestID="welcome-title"
            textTestID="welcome-text"
            title={`Welcome, @${user.username}`}
            text={
              needsPayment
                ? `Your account is ready. Subscribe for ${fee} to unlock L-shapes, material lists, saving, team builds and PDF export. You can design rectangle decks now.`
                : user.access_request === "pending"
                ? "Your account is ready. Your full access request is waiting for admin approval. You can design rectangle decks now; L-shapes, material lists, saving and PDF export unlock once you're approved."
                : !guest
                  ? "Your account is ready with full access. Start designing."
                  : "Your account is ready. You can design rectangle decks and view the blueprint."
            }
            action={needsPayment ? "Subscribe" : "Got it"}
            actionTestID="welcome-dismiss-button"
            onAction={() => {
              setWelcome(false);
              if (needsPayment) router.push("/subscribe");
            }}
          />
        )}
        {!guest && !!user?.invite && !welcome && (
          <Banner testID="team-invite-banner" title={`@${user.invite} invited you to their team`} text="Join to see, edit and export your team's builds." action="View" actionTestID="team-invite-view-button" onAction={() => router.push("/team")} />
        )}
        {editing && !guest && (
          <View style={s.editCard} testID="editing-banner">
            <View style={s.editRow}>
              <Text style={s.editLabel}>EDITING SAVED BUILD</Text>
              <Pressable testID="stop-editing-button" onPress={onNewBuild} style={({ pressed }) => [s.bannerBtn, pressed && s.pressed]} hitSlop={8}>
                <Text style={s.bannerBtnText}>New build</Text>
              </Pressable>
            </View>
            <Text style={s.editFieldLabel}>Build name</Text>
            <TextInput
              testID="edit-build-name-input"
              value={editing.customer}
              onChangeText={(v) => {
                setEditing({ ...editing, customer: v });
                setNameError(false);
              }}
              placeholder="Customer or job name"
              placeholderTextColor={colors.muted}
              maxLength={60}
              style={[s.editInput, nameError && s.editInputError]}
              returnKeyType="done"
            />
            {nameError && (
              <Text style={s.editError} testID="edit-build-name-error">Enter a name for this build.</Text>
            )}
          </View>
        )}

        <SectionLabel title="Dimensions" />
        <Card>
          {guest ? (
            <View style={s.guestNote} testID="guest-restrictions-note">
              <Text style={s.guestNoteText}>
                {needsPayment
                  ? `Your full access is approved. Subscribe for ${fee} to unlock L-shapes, material lists, saving, team builds and PDF export. Until then: rectangle decks only.`
                  : user?.access_request === "pending"
                  ? "Full access request pending approval. Until then: rectangle decks only, no material lists, saving or PDF export."
                  : user?.access_request === "denied"
                    ? "Full access request was denied. Rectangle decks only, no material lists, saving or PDF export."
                    : user?.access_request === "revoked"
                      ? "Full access was removed by the admin. Rectangle decks only, no material lists, saving or PDF export."
                      : "Guest account: rectangle decks only, no material lists, saving or PDF export."}
              </Text>
              {needsPayment && (
                <Pressable testID="guest-subscribe-button" onPress={() => router.push("/subscribe")} style={({ pressed }) => [s.bannerBtn, s.upgradeBtn, pressed && s.pressed]} hitSlop={8}>
                  <Text style={s.bannerBtnText}>{monthly ? `Subscribe · ${monthly}/month` : "Subscribe"}</Text>
                </Pressable>
              )}
              {canUpgrade && (
                <Pressable testID="guest-upgrade-button" onPress={() => router.push("/upgrade")} style={({ pressed }) => [s.bannerBtn, s.upgradeBtn, pressed && s.pressed]} hitSlop={8}>
                  <Text style={s.bannerBtnText}>Get full access</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Segmented testID="seg-shape" label="Deck shape" value={shape}
              onChange={resetCorners(setShape)}
              columns={2}
              options={[{ label: "Rectangle", value: "rect" }, { label: "L-shape", value: "l" }, { label: "U-shape", value: "u" }, { label: "Double Wing", value: "wrap" }, { label: "Wraparound", value: "corner" }, { label: "Custom", value: "custom" }]}
            />
          )}
          {isCustom && <CustomShapeEditor sides={customSides} onChange={setCustomSides} error={error ? customErr : null} attached={attached} />}
          {!isCustom && (
            <>
          <DimInput testID="input-width" label={hasWing ? "Main width · along house" : "Width · along house"} feet={width.ft} inches={width.in} onFeet={(v) => setWidth({ ...width, ft: v })} onInches={(v) => setWidth({ ...width, in: v })} error={!!error && (w < 48 || w > 1200)} />
          <DimInput testID="input-depth" label={hasWing ? "Main depth · projection" : "Depth · projection"} feet={depth.ft} inches={depth.in} onFeet={(v) => setDepth({ ...depth, ft: v })} onInches={(v) => setDepth({ ...depth, in: v })} error={!!error && (d < 48 || d > 1200)} />
            </>
          )}
          <DimInput testID="input-height" label="Height · above grade" feet={height.ft} inches={height.in} onFeet={(v) => setHeight({ ...height, ft: v })} onInches={(v) => setHeight({ ...height, in: v })} error={!!error && h < 6} />
          {isL && (
            <>
              <Segmented
                testID="seg-wing-pos"
                label="Wing location"
                value={wingPos}
                onChange={resetCorners(setWingPos)}
                columns={2}
                options={[
                  { label: "Front · left", value: "front-left" },
                  { label: "Front · right", value: "front-right" },
                  { label: "Side · left", value: "side-left" },
                  { label: "Side · right", value: "side-right" },
                ]}
              />
              <DimInput testID="input-wing-width" label={frontWing ? "Wing width · left to right" : "Wing width · out from main"} feet={wingW.ft} inches={wingW.in} onFeet={(v) => setWingW({ ...wingW, ft: v })} onInches={(v) => setWingW({ ...wingW, in: v })} error={!!error && !!wingError()} />
              <DimInput testID="input-wing-depth" label={frontWing ? "Wing depth · beyond main front" : "Wing depth · from house"} feet={wingD.ft} inches={wingD.in} onFeet={(v) => setWingD({ ...wingD, ft: v })} onInches={(v) => setWingD({ ...wingD, in: v })} error={!!error && !!wingError()} />
            </>
          )}
          {isCorner && (
            <>
              <Text style={s.patternHint}>Wraps around an outside corner of the house: the main deck sits on the back wall, the side section runs along the side wall and past the corner.</Text>
              <Segmented
                testID="seg-corner-side"
                label="House corner"
                value={wingPos === "side-left" ? "side-left" : "side-right"}
                onChange={resetCorners(setWingPos)}
                columns={2}
                options={[
                  { label: "Left corner", value: "side-left" },
                  { label: "Right corner", value: "side-right" },
                ]}
              />
              <DimInput testID="input-wing-width" label="Side width · out from house side wall" feet={wingW.ft} inches={wingW.in} onFeet={(v) => setWingW({ ...wingW, ft: v })} onInches={(v) => setWingW({ ...wingW, in: v })} error={!!error && !!wingError()} />
              <DimInput testID="input-wing-depth" label="Side length · along house side wall" feet={wingD.ft} inches={wingD.in} onFeet={(v) => setWingD({ ...wingD, ft: v })} onInches={(v) => setWingD({ ...wingD, in: v })} error={!!error && !!wingError()} />
            </>
          )}
          {twoWings && (
            <>
              <Text style={s.patternHint}>{shape === "u" ? "Two front wings, one at each end of the main front edge." : "Two side wings along the house, one off each end of the main deck."}</Text>
              <DimInput testID="input-wing-width" label={shape === "u" ? "Left wing width · left to right" : "Left wing width · out from main"} feet={wingW.ft} inches={wingW.in} onFeet={(v) => setWingW({ ...wingW, ft: v })} onInches={(v) => setWingW({ ...wingW, in: v })} error={!!error && !!wingError()} />
              <DimInput testID="input-wing-depth" label={shape === "u" ? "Left wing depth · beyond main front" : "Left wing depth · from house"} feet={wingD.ft} inches={wingD.in} onFeet={(v) => setWingD({ ...wingD, ft: v })} onInches={(v) => setWingD({ ...wingD, in: v })} error={!!error && !!wingError()} />
              <DimInput testID="input-wing2-width" label={shape === "u" ? "Right wing width · left to right" : "Right wing width · out from main"} feet={wing2W.ft} inches={wing2W.in} onFeet={(v) => setWing2W({ ...wing2W, ft: v })} onInches={(v) => setWing2W({ ...wing2W, in: v })} error={!!error && !!wingError()} />
              <DimInput testID="input-wing2-depth" label={shape === "u" ? "Right wing depth · beyond main front" : "Right wing depth · from house"} feet={wing2D.ft} inches={wing2D.in} onFeet={(v) => setWing2D({ ...wing2D, ft: v })} onInches={(v) => setWing2D({ ...wing2D, in: v })} error={!!error && !!wingError()} />
            </>
          )}
          {!guest && cornerOpts.length > 0 && (
            <View style={s.cornerBlock} testID="angled-corners">
              <Text style={s.cornerTitle}>Angled corners · 45°</Text>
              <View style={s.chips}>
                {cornerOpts.map((o) => {
                  const on = !!corners[o.idx];
                  return (
                    <Pressable key={o.idx} testID={`corner-chip-${o.idx}`} onPress={() => toggleCorner(o.idx)} style={({ pressed }) => [s.chip, on && s.chipOn, pressed && s.pressed]} hitSlop={4}>
                      <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {!guest &&
            cornerOpts
              .filter((o) => corners[o.idx])
              .map((o) => (
                <DimInput
                  key={o.idx}
                  testID={`input-corner-${o.idx}`}
                  label={`${o.label} cut · along each side (max ${ftIn(o.maxIn)})`}
                  feet={corners[o.idx].ft}
                  inches={corners[o.idx].in}
                  onFeet={(v) => setCorners((cur) => ({ ...cur, [o.idx]: { ...cur[o.idx], ft: v } }))}
                  onInches={(v) => setCorners((cur) => ({ ...cur, [o.idx]: { ...cur[o.idx], in: v } }))}
                  error={toIn(corners[o.idx].ft, corners[o.idx].in) > o.maxIn}
                />
              ))}
          <View style={s.area}>
            <Text style={s.areaLabel}>Area</Text>
            <Text style={s.areaValue} testID="area-value">{outlineArea.toFixed(1)} sq ft</Text>
          </View>
        </Card>

        <SectionLabel title="Structure" />
        <Card>
          <Segmented testID="seg-attached" label="Support" value={attached} onChange={setAttached} options={[{ label: "Ledger", value: true }, { label: "Freestanding", value: false }]} />
          {pattern === "straight" ? (
            <Segmented testID="seg-spacing" label="Joist spacing (on center)" value={spacing} onChange={setSpacing} options={[{ label: '12"', value: 12 }, { label: '16"', value: 16 }, { label: '24"', value: 24 }]} />
          ) : (
            <Text style={s.patternHint} testID="spacing-pattern-hint">{`Joist spacing: 12" on center (required for ${pattern} decking)`}</Text>
          )}
          <Segmented testID="seg-joist-size" label="Joist & framing lumber" value={joistSize} onChange={setJoistSize} options={[{ label: "2x8", value: "2x8" }, { label: "2x10", value: "2x10" }, { label: "2x12", value: "2x12" }]} />
          <Segmented testID="seg-footing" label="Footings" value={footing} onChange={setFooting} options={[{ label: "Concrete", value: "concrete" }, { label: "Diamond pier", value: "diamond" }]} />
          <Segmented
            testID="seg-rainescape"
            label="Under-deck drainage"
            value={rainEscape}
            onChange={setRainEscape}
            options={[
              { label: "None", value: false },
              { label: "Trex RainEscape", value: true },
            ]}
          />
        </Card>

        <SectionLabel title="Decking & railing" />
        <Card>
          <Segmented testID="seg-board-type" label="Deck board type" value={boardType} onChange={setBoardType} options={[{ label: "5/4 wood", value: "wood" }, { label: "Composite", value: "composite" }]} />
          <Segmented testID="seg-pattern" label="Board pattern" value={pattern} onChange={setPattern} options={[{ label: "Straight", value: "straight" }, { label: "Diagonal", value: "diagonal" }, { label: "Herringbone", value: "herringbone" }]} />
          {pattern !== "straight" && <Text style={s.patternHint} testID="pattern-note">{`Joists switch to 12" on center. Boards include ${pattern === "diagonal" ? "15" : "20"}% extra for angled cuts.`}</Text>}
          <Segmented testID="seg-railing" label={h > 30 ? 'Railing · required over 30"' : "Railing · exposed sides"} value={railing} onChange={setRailing} options={[{ label: "None", value: "none" }, { label: "Wood", value: "wood" }, { label: "Aluminum", value: "aluminum" }]} />
        </Card>

        <SectionLabel title="Stairs" />
        <Card>
          <Segmented
            testID="seg-stair-side"
            label="Location"
            value={stairValue}
            onChange={setStairSide}
            columns={3}
            options={[{ label: "None", value: "none" as StairSide }, ...stairEdges.map((e) => ({ label: sentence(e.label), value: e.key as StairSide }))]}
          />
          {activeStair && (
            <>
              <Segmented
                testID="seg-stair-pos"
                label="Position on side"
                value={stairPos}
                onChange={setStairPos}
                options={
                  !activeStair.vertical
                    ? [{ label: "Left", value: "start" }, { label: "Center", value: "center" }, { label: "Right", value: "end" }]
                    : [{ label: attached ? "House end" : "Back", value: "start" }, { label: "Center", value: "center" }, { label: "Front", value: "end" }]
                }
              />
              <Segmented testID="seg-stair-width" label="Stair width" value={stairWidth} onChange={setStairWidth} options={[{ label: "3'", value: 36 }, { label: "4'", value: 48 }, { label: "5'", value: 60 }]} />
              <Segmented
                testID="seg-stair-frame"
                label="Tread style"
                value={stairFrame}
                onChange={setStairFrame}
                options={[
                  { label: "Plain", value: false },
                  { label: "Picture frame (3 sides)", value: true },
                ]}
              />
              {stairEdgeLen < stairWidth - 0.5 && (
                <Text style={s.stairWarn} testID="stair-width-warning">{`Angled corners leave only ${ftIn(stairEdgeLen)} of straight edge here, so the stairs will be narrowed to ${ftIn(stairEdgeLen)}. Make the cuts smaller or pick a narrower stair.`}</Text>
              )}
              <LandingFields value={landings} onChange={setLandings} error={!!error && !!landingError(landings, stairWidth)} />
            </>
          )}
        </Card>
      </KeyboardAwareScrollView>

      <KeyboardStickyView>
        <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
          {error && (
            <View style={s.errorBox} testID="input-error">
              <Text style={s.errorText}>{error}</Text>
            </View>
          )}
          {!!saveMsg && (
            <Text style={s.saveMsg} testID="edit-save-message">{saveMsg}</Text>
          )}
          {editing && !guest ? (
            <View style={s.btnRow}>
              <View style={s.flex1}>
                <BigButton testID="edit-save-button" label={saving ? "Saving…" : "Save"} variant="info" onPress={saveEdit} />
              </View>
              <View style={s.flexWide}>
                <BigButton testID="generate-blueprint-button" label="Color selection →" onPress={generate} />
              </View>
            </View>
          ) : (
            <BigButton testID="generate-blueprint-button" label="Color selection →" onPress={generate} />
          )}
        </View>
      </KeyboardStickyView>
      <UnsavedDialog
        visible={!!pendingLeave}
        saving={saving}
        onCancel={() => setPendingLeave(null)}
        onDiscard={() => pendingLeave && leave(pendingLeave)}
        onSave={async () => {
          const go = pendingLeave;
          if (go && (await saveEdit())) leave(go);
          else setPendingLeave(null);
        }}
      />
    </View>
  );
}

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();

function Banner(props: { testID: string; titleTestID?: string; textTestID?: string; title: string; text?: string; action: string; actionTestID: string; onAction: () => void }) {
  const s = useStyles();
  return (
    <View style={s.banner} testID={props.testID}>
      <View style={s.flex1}>
        <Text style={s.bannerTitle} testID={props.titleTestID} numberOfLines={props.text ? undefined : 1}>{props.title}</Text>
        {!!props.text && <Text style={s.bannerText} testID={props.textTestID}>{props.text}</Text>}
      </View>
      <Pressable testID={props.actionTestID} onPress={props.onAction} style={({ pressed }) => [s.bannerBtn, pressed && s.pressed]} hitSlop={8}>
        <Text style={s.bannerBtnText}>{props.action}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 36, fontWeight: "900", color: c.onSurface, letterSpacing: -1, marginTop: 4 },
  userTag: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2 },
  guestBadge: { alignSelf: "flex-start", backgroundColor: c.brandTertiary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 },
  guestBadgeText: { fontFamily: fonts.textBold, fontSize: 12, color: c.onBrandTertiary },
  guestNote: { padding: 16, backgroundColor: c.brandTertiary },
  guestNoteText: { fontFamily: fonts.text, fontSize: 13, color: c.onBrandTertiary, lineHeight: 19 },
  scroll: { paddingBottom: 32 },
  stairWarn: { fontFamily: fonts.text, fontSize: 13, lineHeight: 18, color: c.onSurface, backgroundColor: c.warningSoft, borderLeftWidth: 4, borderColor: c.warning, padding: 12, marginHorizontal: 16, marginVertical: 8 },
  cornerBlock: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  cornerTitle: { fontFamily: fonts.text, fontSize: 13, color: c.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurface },
  chipTextOn: { color: c.onBrandPrimary },
  area: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  areaLabel: { fontFamily: fonts.textBold, fontSize: 14, color: c.muted },
  areaValue: { fontFamily: fonts.mono, fontSize: 18, color: c.brand },
  flex1: { flex: 1 },
  flexWide: { flex: 1.6 }, // "Color selection →" needs more room than "Save"
  pressed: { opacity: 0.7 },
  banner: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: c.brandTertiary },
  bannerTitle: { fontFamily: fonts.textBold, fontSize: 15, color: c.onBrandTertiary },
  bannerText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19, marginTop: 4 },
  bannerBtn: { backgroundColor: c.brandPrimary, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: "center" },
  patternHint: { fontFamily: fonts.text, fontSize: 13, color: c.muted, paddingHorizontal: 16, paddingVertical: 12 },
  upgradeBtn: { alignSelf: "flex-start", marginTop: 12, minHeight: 44 },
  bannerBtnText: { fontFamily: fonts.textBold, fontSize: 13, color: c.onBrandPrimary },
  errorBox: { marginBottom: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: c.errorSoft },
  errorText: { fontFamily: fonts.textBold, fontSize: 13, color: c.error },
  editCard: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 16, backgroundColor: c.brandTertiary, gap: 8 },
  editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  editLabel: { fontFamily: fonts.textBold, fontSize: 13, letterSpacing: 1, color: c.onBrandTertiary },
  editFieldLabel: { fontFamily: fonts.textBold, fontSize: 13, color: c.onSurface },
  editInput: { minHeight: 48, borderRadius: 12, borderWidth: 2, borderColor: c.muted, backgroundColor: c.surfaceSecondary, paddingHorizontal: 12, fontFamily: fonts.textBold, fontSize: 17, color: c.onSurface },
  btnRow: { flexDirection: "row", gap: 12 },
  editInputError: { borderColor: c.error, backgroundColor: c.errorSoft },
  editError: { fontFamily: fonts.textBold, fontSize: 14, color: c.error },
  saveMsg: { fontFamily: fonts.textBold, fontSize: 14, color: c.onSurface, textAlign: "center", marginBottom: 8 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.surface },
}));
