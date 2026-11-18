import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BigButton, Card } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Person = { username: string; name: string };
type Team = { level: "leader" | "member"; members: Person[]; invites: Person[]; leader: Person | null; invite: Person | null };

// Team page. Leaders invite Members by username; Members accept or decline. Everyone on a team shares builds.
export default function TeamScreen() {
  const { status, full } = useSession();
  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (!full) return <Redirect href="/" />;
  return <TeamView />;
}

function TeamView() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { authFetch, refresh } = useSession();
  const [team, setTeam] = useState<Team | null>(null);
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/team");
      if (!res.ok) throw new Error();
      setTeam(await res.json());
    } catch {
      setError("Couldn't load your team. Pull down to try again.");
    }
  }, [authFetch]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const act = async (key: string, path: string, method: string, message: string, body?: object) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setDone(null);
    try {
      const res = await authFetch(path, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      if (!res.ok) {
        const detail = await res.json().then((d) => d?.detail).catch(() => null);
        throw new Error(typeof detail === "string" ? detail : "Something went wrong. Try again.");
      }
      setDone(message);
      await Promise.all([load(), refresh()]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const invite = async () => {
    const u = username.trim().toLowerCase();
    if (!u) return setError("Enter the Member's username.");
    if (await act("invite", "/api/team/invite", "POST", `Invite sent to @${u}`, { username: u })) setUsername("");
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const row = (p: Person, testID: string, action: string, actionTestID: string, onPress: () => void, sub?: string) => (
    <View style={s.row} key={p.username} testID={testID}>
      <View style={s.avatar}>
        <Text style={s.avatarText}>{(p.name || p.username).charAt(0).toUpperCase()}</Text>
      </View>
      <View style={s.flex1}>
        <Text style={s.name} numberOfLines={1}>{p.name || p.username}</Text>
        <Text style={s.meta} numberOfLines={1}>@{p.username}{sub ? ` · ${sub}` : ""}</Text>
      </View>
      <Pressable testID={actionTestID} disabled={!!busy} onPress={onPress} style={({ pressed }) => [s.rowBtn, pressed && s.pressed]} hitSlop={6}>
        <Text style={s.rowBtnText}>{busy === actionTestID ? "..." : action}</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <Pressable testID="team-back-button" onPress={back} style={({ pressed }) => [s.backBtn, pressed && s.pressed]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back">
          <MaterialDesignIcons name="chevron-left" size={26} color={colors.brand} />
          <Text style={s.backText}>Back</Text>
        </Pressable>
        <Text style={s.title} testID="team-title">Team</Text>
        <Text style={s.kicker}>{team?.level === "member" ? "You're a Member · builds are shared with everyone on your team" : "You're a Leader · builds are shared with everyone on your team"}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.brand}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {done && (
          <View style={s.okBox} testID="team-done">
            <Text style={s.okText}>{done}</Text>
          </View>
        )}
        {error && (
          <View style={s.errorBox} testID="team-error">
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        {!team ? (
          <ActivityIndicator style={s.loader} color={colors.brand} testID="team-loading" />
        ) : team.level === "leader" ? (
          <>
            <Text style={s.section}>Invite a Member</Text>
            <Card>
              <View style={s.field}>
                <Text style={s.hint}>Members sign up with a Member account and get approved first. Then add them here by username.</Text>
                <TextInput
                  testID="team-invite-input"
                  value={username}
                  onChangeText={(v) => {
                    setUsername(v);
                    setError(null);
                  }}
                  placeholder="Member's username"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="send"
                  onSubmitEditing={invite}
                  style={s.input}
                />
                <BigButton testID="team-invite-button" label={busy === "invite" ? "Sending..." : "Send invite"} onPress={invite} />
              </View>
            </Card>

            <Text style={s.section}>Members ({team.members.length})</Text>
            <Card>
              {team.members.length === 0 ? (
                <Text style={s.emptyText} testID="team-members-empty">No members yet.</Text>
              ) : (
                team.members.map((m) =>
                  row(m, `team-member-${m.username}`, "Remove", `team-remove-${m.username}`, () => act(`team-remove-${m.username}`, `/api/team/members/${encodeURIComponent(m.username)}`, "DELETE", `@${m.username} removed from your team`)),
                )
              )}
            </Card>

            {team.invites.length > 0 && (
              <>
                <Text style={s.section}>Waiting to accept ({team.invites.length})</Text>
                <Card>
                  {team.invites.map((m) =>
                    row(m, `team-invite-${m.username}`, "Cancel", `team-cancel-${m.username}`, () => act(`team-cancel-${m.username}`, `/api/team/invite/${encodeURIComponent(m.username)}`, "DELETE", `Invite to @${m.username} cancelled`), "invited"),
                  )}
                </Card>
              </>
            )}
          </>
        ) : (
          <>
            {team.invite && (
              <>
                <Text style={s.section}>Invite</Text>
                <View style={s.inviteCard} testID="team-pending-invite">
                  <Text style={s.inviteTitle}>@{team.invite.username} invited you to their team</Text>
                  <Text style={s.inviteText}>
                    {team.leader ? `Accepting moves you off @${team.leader.username}'s team. ` : ""}
                    {"Everyone on the team can see, edit and export each other's builds."}
                  </Text>
                  <View style={s.inviteActions}>
                    <View style={s.flex1}>
                      <BigButton testID="team-decline-button" label="Decline" variant="dark" onPress={() => act("decline", "/api/team/decline", "POST", "Invite declined")} />
                    </View>
                    <View style={s.flex1}>
                      <BigButton testID="team-accept-button" label={busy === "accept" ? "Joining..." : "Accept"} onPress={() => act("accept", "/api/team/accept", "POST", `You joined @${team.invite?.username}'s team`)} />
                    </View>
                  </View>
                </View>
              </>
            )}
            <Text style={s.section}>Your team</Text>
            <Card>
              {team.leader ? (
                row(team.leader, "team-leader", "Leave", "team-leave-button", () => act("team-leave-button", "/api/team/leave", "POST", "You left the team"), "Leader")
              ) : (
                <Text style={s.emptyText} testID="team-none">You&apos;re not on a team yet. Ask your Leader to invite your username.</Text>
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  backBtn: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", minHeight: 44, paddingRight: 8, marginLeft: -6 },
  backText: { fontFamily: fonts.textBold, fontSize: 16, color: c.brand },
  pressed: { opacity: 0.6 },
  title: { fontFamily: fonts.display, fontSize: 28, color: c.onSurface, letterSpacing: -0.5, paddingHorizontal: 4 },
  kicker: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2, paddingHorizontal: 4 },
  scroll: { paddingTop: 4 },
  loader: { marginTop: 48 },
  section: { fontFamily: fonts.textBold, fontSize: 13, color: c.muted, paddingHorizontal: 32, paddingTop: 20, paddingBottom: 8 },
  field: { padding: 16, gap: 12 },
  hint: { fontFamily: fonts.text, fontSize: 13, color: c.muted, lineHeight: 19 },
  input: { borderRadius: 12, backgroundColor: c.surfaceTertiary, color: c.onSurface, fontFamily: fonts.text, fontSize: 16, paddingHorizontal: 14, minHeight: 48 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.brandTertiary },
  avatarText: { fontFamily: fonts.textBold, fontSize: 15, color: c.onBrandTertiary },
  flex1: { flex: 1 },
  name: { fontFamily: fonts.textBold, fontSize: 15, color: c.onSurface },
  meta: { fontFamily: fonts.text, fontSize: 13, color: c.muted, marginTop: 2 },
  rowBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: c.surfaceTertiary },
  rowBtnText: { fontFamily: fonts.textBold, fontSize: 13, color: c.onSurface },
  emptyText: { fontFamily: fonts.text, fontSize: 14, color: c.muted, padding: 16, lineHeight: 20 },
  inviteCard: { marginHorizontal: 16, padding: 16, borderRadius: 20, backgroundColor: c.brandTertiary, gap: 8 },
  inviteTitle: { fontFamily: fonts.display, fontSize: 16, color: c.onBrandTertiary },
  inviteText: { fontFamily: fonts.text, fontSize: 13, color: c.onSurface, lineHeight: 19 },
  inviteActions: { flexDirection: "row", gap: 8, marginTop: 4 },
  okBox: { marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: c.brandTertiary },
  okText: { fontFamily: fonts.textBold, fontSize: 13, color: c.onBrandTertiary },
  errorBox: { marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: c.errorSoft },
  errorText: { fontFamily: fonts.textBold, fontSize: 13, color: c.error },
}));
