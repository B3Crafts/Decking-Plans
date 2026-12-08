import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { WaveBackground } from "@/src/components/WaveBackground";
import { StatusBar } from "expo-status-bar";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Tile = { key: string; label: string; icon: string; testID: string; locked: boolean; badge?: boolean; onPress: () => void };

// Home: big 2x2 grid to the main functions, with Log out centred at the bottom.
export default function HomeScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { guest, needsPayment, needsFirstPayment, paymentChecking, status, user, logout, refresh, authFetch } = useSession();
  const [hiddenNotice, setHiddenNotice] = useState("");
  const [hiddenReplies, setHiddenReplies] = useState(false);
  const [teamName, setTeamName] = useState("");

  useFocusEffect(
    useCallback(() => {
      if (status === "user") refresh();
      // Team name (set by the Leader) so crews always see which team they're on.
      if (status === "user" && !guest)
        authFetch("/api/team")
          .then((r) => (r.ok ? r.json() : null))
          .then((t) => setTeamName(t?.team_name ?? ""))
          .catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, guest]),
  );

  if (status === "loading") return <View style={s.root} testID="session-loading" />;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (needsFirstPayment) return <Redirect href="/subscribe" />;

  // Locked tiles lead to the right way to unlock: sign up (no account), subscribe, or request full access.
  // While the subscription is still being confirmed, a paying user mustn't see locks or be sent to upgrade.
  const unlock = () => router.push(!user ? "/signup" : needsPayment ? "/subscribe" : "/upgrade");
  const locked = guest && !paymentChecking;
  const gated = (path: "/saved" | "/team" | "/pricing") => () => (paymentChecking ? undefined : guest ? unlock() : router.push(path));
  const tiles: Tile[] = [
    { key: "new", label: "Create new deck", icon: "plus-box-outline", testID: "home-new-deck-button", locked: false, onPress: () => router.push("/planner") },
    { key: "saved", label: "Saved builds", icon: "folder-outline", testID: "home-saved-builds-button", locked, onPress: gated("/saved") },
    { key: "team", label: "Teams", icon: "account-group-outline", testID: "home-team-button", locked, badge: !!user?.invite && !guest, onPress: gated("/team") },
    // Pricing fills the 4th spot for team Leaders (the only ones who can set prices).
    ...(!guest && user?.level === "leader"
      ? [{ key: "pricing", label: "Pricing", icon: "currency-usd", testID: "home-pricing-button", locked: false, onPress: gated("/pricing") }]
      : []),
    { key: "calc", label: "Quick calculators", icon: "calculator-variant-outline", testID: "home-calculators-button", locked: false, onPress: () => router.push("/calculators") },
  ];

  // One-time notice after the team's Leader handed the team to someone else.
  const dismissTeamNotice = async () => {
    setHiddenNotice(user?.team_notice ?? "");
    await authFetch("/api/auth/team-notice/ack", { method: "POST" }).catch(() => {});
    refresh();
  };

  // Leader: who accepted or declined their invites since they last checked.
  const replies = hiddenReplies ? [] : (user?.invite_replies ?? []);
  const joined = replies.filter((r) => r.decision === "accept").map((r) => `@${r.username}`);
  const declined = replies.filter((r) => r.decision === "decline").map((r) => `@${r.username}`);
  const replyText = [joined.length ? `${joined.join(", ")} joined your team.` : "", declined.length ? `${declined.join(", ")} declined your invite.` : ""]
    .filter(Boolean)
    .join(" ");
  const dismissReplies = async () => {
    setHiddenReplies(true);
    await authFetch("/api/auth/invite-replies/ack", { method: "POST" }).catch(() => {});
    await refresh();
    setHiddenReplies(false);
  };

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <WaveBackground variant="home" />
      <ScrollView contentContainerStyle={[s.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
        <TopBar wave={false} />
        <ScreenTitle testID="home-title" light>
          DECK-IT
        </ScreenTitle>
        <Text style={s.userTag} numberOfLines={1} testID="home-username">
          {user ? `@${user.username}${user.level ? ` · ${user.level === "member" ? "Member" : "Leader"}` : ""}` : "Guest"}
          {guest && user ? " · Guest features" : ""}
        </Text>
        {!!teamName && !guest && (
          <View style={s.teamRow} testID="home-team-name">
            <MaterialDesignIcons name="account-group" size={18} color={colors.onWave} />
            <Text style={s.teamName} numberOfLines={1}>
              {teamName}
            </Text>
          </View>
        )}

        {/* Stays until the Member accepts or declines the invite on the Teams screen. */}
        {!!user?.invite && !guest && (
          <View style={s.notice} testID="team-invite-notice">
            <MaterialDesignIcons name="account-plus-outline" size={28} color={colors.onBrandTertiary} />
            <View style={s.noticeBody}>
              <Text style={s.noticeTitle}>Team invite</Text>
              <Text style={s.noticeText}>@{user.invite} invited you to join their team.</Text>
            </View>
            <Pressable testID="team-invite-view" onPress={() => router.push("/team")} style={({ pressed }) => [s.noticeBtn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button">
              <Text style={s.noticeBtnText}>View</Text>
            </Pressable>
          </View>
        )}

        {!!replyText && (
          <View style={s.notice} testID="invite-replies-notice">
            <MaterialDesignIcons name={joined.length ? "account-check-outline" : "account-remove-outline"} size={28} color={colors.onBrandTertiary} />
            <View style={s.noticeBody}>
              <Text style={s.noticeTitle}>Invite update</Text>
              <Text style={s.noticeText} testID="invite-replies-text">{replyText}</Text>
            </View>
            <Pressable testID="invite-replies-dismiss" onPress={dismissReplies} style={({ pressed }) => [s.noticeBtn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button">
              <Text style={s.noticeBtnText}>Got it</Text>
            </Pressable>
          </View>
        )}

        {!!user?.team_notice && user.team_notice !== hiddenNotice && (
          <View style={s.notice} testID="team-notice">
            <MaterialDesignIcons name="account-switch-outline" size={28} color={colors.onBrandTertiary} />
            <View style={s.noticeBody}>
              <Text style={s.noticeTitle}>New team Leader</Text>
              <Text style={s.noticeText}>@{user.team_notice} now leads your team. Your saved builds are still shared.</Text>
            </View>
            <Pressable testID="team-notice-dismiss" onPress={dismissTeamNotice} style={({ pressed }) => [s.noticeBtn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button">
              <Text style={s.noticeBtnText}>Got it</Text>
            </Pressable>
          </View>
        )}

        <View style={s.grid} testID="home-grid">
          {tiles.map((t) => (
            <Pressable
              key={t.key}
              testID={t.testID}
              onPress={t.onPress}
              style={({ pressed }) => [s.tile, t.locked && s.tileLocked, pressed && s.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t.locked ? `${t.label}, locked. Tap to get full access` : t.badge ? `${t.label}, 1 pending invite` : t.label}
            >
              {t.badge && (
                <View style={s.badge} testID={`${t.testID}-badge`}>
                  <Text style={s.badgeText}>1</Text>
                </View>
              )}
              <MaterialDesignIcons name={t.icon as never} size={52} color={t.locked ? colors.muted : colors.waveDeep} />
              <Text style={[s.tileText, t.locked && s.tileTextLocked]}>{t.label}</Text>
              {t.locked && (
                <View style={s.lockRow} testID={`${t.testID}-locked`}>
                  <MaterialDesignIcons name="lock-outline" size={14} color={colors.muted} />
                  <Text style={s.lockText}>Get full access</Text>
                </View>
              )}
            </Pressable>
          ))}
          {/* Empty 4th cell keeps the 2x2 grid even when there are only 3 buttons. */}
          {tiles.length % 2 === 1 && <View style={[s.tile, s.tileEmpty]} />}
        </View>

        <View style={s.flex1} />
        {user ? (
          <Pressable testID="home-logout-button" onPress={signOut} style={({ pressed }) => [s.logout, pressed && s.pressed]} accessibilityRole="button">
            <MaterialDesignIcons name="logout" size={24} color={colors.onWave} />
            <Text style={s.logoutText}>LOG OUT</Text>
          </Pressable>
        ) : (
          <Pressable testID="home-login-button" onPress={() => router.push("/login")} style={({ pressed }) => [s.logout, s.login, pressed && s.pressed]} accessibilityRole="button">
            <MaterialDesignIcons name="login" size={22} color={colors.onBrand} />
            <Text style={s.loginText}>LOG IN</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  scroll: { flexGrow: 1, paddingHorizontal: 20 },
  userTag: { fontFamily: fonts.text, fontSize: 17, color: c.onWave, marginTop: 4, opacity: 0.95 },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  teamName: { flexShrink: 1, fontFamily: fonts.textBold, fontSize: 17, color: c.onWave },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18, marginTop: 72 },
  tile: {
    width: "47.5%",
    aspectRatio: 1,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: c.tileBorder,
    backgroundColor: c.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 12,
    shadowColor: c.waveDeep,
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  tileLocked: { opacity: 0.75 },
  badge: { position: "absolute", top: 12, right: 12, minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 7, alignItems: "center", justifyContent: "center", backgroundColor: c.error },
  badgeText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onError },
  tileEmpty: { backgroundColor: "transparent", borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  tileText: { fontFamily: fonts.textBold, fontSize: 19, color: c.onSurface, textAlign: "center" },
  tileTextLocked: { color: c.muted },
  lockRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  lockText: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  pressed: { opacity: 0.7 },
  notice: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20, borderWidth: 1, borderColor: c.tileBorder, padding: 14, borderRadius: 16, backgroundColor: c.brandTertiary },
  noticeBody: { flex: 1, gap: 2 },
  noticeTitle: { fontFamily: fonts.textBold, fontSize: 16, color: c.onBrandTertiary },
  noticeText: { fontFamily: fonts.text, fontSize: 14, lineHeight: 19, color: c.onBrandTertiary },
  noticeBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: c.brand },
  noticeBtnText: { fontFamily: fonts.textBold, fontSize: 14, color: c.onBrand },
  flex1: { flex: 1, minHeight: 32 },
  logout: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 60,
    minWidth: "72%",
    paddingHorizontal: 32,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: c.waveMist,
    backgroundColor: c.waveMid,
    shadowColor: c.waveDeep,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  logoutText: { fontFamily: fonts.textBold, fontSize: 18, color: c.onWave, letterSpacing: 1.5 },
  login: { backgroundColor: c.brand },
  loginText: { fontFamily: fonts.textBold, fontSize: 16, color: c.onBrand, letterSpacing: 1 },
}));
