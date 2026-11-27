import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TopBar } from "@/src/components/AppMenu";
import { ScreenTitle } from "@/src/components/ScreenTitle";
import { BackButton } from "@/src/components/BackButton";
import { BigButton } from "@/src/components/ui";
import { fonts } from "@/src/fonts";
import { rcSimulated, useSubscription } from "@/src/revenuecat";
import { useSession } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

// The purchases SDK on web rejects with plain objects, not Error instances.
const errMsg = (e: unknown) => (e as { message?: string })?.message ?? String(e);

// Monthly fee for approved Leaders and Members (promo-code accounts and admin are free).
export default function SubscribeScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { needsPayment, needsFirstPayment, full, paymentsLinked: identityReady, purchaseIdentityError, user, authFetch, refresh, logout } = useSession();
  const { offerings, isLoading, purchase, restore, isPurchasing, isRestoring } = useSubscription();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const pkg = offerings?.current?.availablePackages.find((p) => p.identifier === "$rc_monthly") ?? offerings?.current?.availablePackages[0];
  const price = pkg?.product.priceString;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));

  // New Leader/Member who hasn't paid yet: backing out removes the account (or returns an upgraded guest to guest).
  const cancelSignup = async () => {
    if (cancelling) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await authFetch("/api/auth/cancel-signup", { method: "POST" });
      if (!res.ok) throw new Error("COULD NOT CANCEL. TRY AGAIN.");
      const body = await res.json();
      if (body.reverted) {
        await refresh();
        router.replace("/");
      } else {
        await logout();
        router.replace("/login");
      }
    } catch (e) {
      setError(errMsg(e));
      setCancelling(false);
    }
  };

  const buy = async () => {
    setConfirm(false);
    if (!pkg) return;
    setError(null);
    try {
      await purchase(pkg);
      if (user?.pending_payment) authFetch("/api/auth/paid", { method: "POST" }).then(() => refresh()).catch(() => {});
    } catch (e) {
      if ((e as { userCancelled?: boolean })?.userCancelled) return;
      const msg = errMsg(e);
      setError(msg === "identity_not_ready" ? "YOUR ACCOUNT ISN'T LINKED TO PAYMENTS YET. TRY AGAIN IN A MOMENT." : `PAYMENT FAILED: ${msg}`.toUpperCase());
    }
  };

  const doRestore = async () => {
    setError(null);
    setInfo(null);
    try {
      const res = await restore();
      setInfo(res.entitlements.active.pro ? "SUBSCRIPTION RESTORED." : "NO ACTIVE SUBSCRIPTION FOUND FOR THIS ACCOUNT.");
    } catch (e) {
      setError(`RESTORE FAILED: ${errMsg(e)}`.toUpperCase());
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <TopBar>
          {needsFirstPayment ? (
            <Pressable testID="subscribe-cancel-signup-button" disabled={cancelling} onPress={() => setConfirmCancel(true)} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
              <Text style={s.backText}>{cancelling ? "CANCELLING..." : "CANCEL SIGN-UP"}</Text>
            </Pressable>
          ) : full && !needsPayment ? (
            <Pressable testID="subscribe-back-button" onPress={() => router.replace("/")} style={({ pressed }) => [s.backBtn, pressed && s.backPressed]} hitSlop={8}>
              <Text style={s.backText}>START PLANNING</Text>
            </Pressable>
          ) : (
            <BackButton testID="subscribe-back-button" onPress={back} />
          )}
        </TopBar>
        <ScreenTitle testID="subscribe-title">SUBSCRIPTION</ScreenTitle>
        {needsFirstPayment && (
          <>
            <Text style={s.hint} testID="subscribe-required-note">Subscribe to finish creating your account. Cancel removes the new account, or log out to pay later.</Text>
            <Pressable testID="subscribe-logout-button" onPress={async () => { await logout(); router.replace("/login"); }} style={({ pressed }) => [s.linkBtn, pressed && s.backPressed]} hitSlop={8}>
              <Text style={s.linkText}>LOG OUT, PAY LATER</Text>
            </Pressable>
          </>
        )}
      </View>

      <ScrollView contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]}>
        {user?.role === "admin" || user?.fee_exempt ? (
          <View style={s.card} testID="subscribe-exempt">
            <Text style={s.cardTitle}>No fee for your account</Text>
            <Text style={s.hint}>{user?.role === "admin" ? "Admin accounts have full access for free." : "You joined with a promo code, so full access is free."}</Text>
          </View>
        ) : full && !needsPayment ? (
          <View style={s.card} testID="subscribe-active">
            <Text style={s.cardTitle}>{"You're subscribed"}</Text>
            <Text style={s.hint}>Full access is unlocked. Manage or cancel your subscription in your App Store or Google Play account settings.</Text>
          </View>
        ) : (
          <View style={s.card}>
            <Text style={s.cardTitle}>Deck-It Full Access</Text>
            {isLoading ? (
              <ActivityIndicator color={colors.brand} style={s.loader} testID="subscribe-loading" />
            ) : pkg ? (
              <Text style={s.price} testID="subscribe-price">{price} / month</Text>
            ) : (
              <Text style={s.hint} testID="subscribe-unavailable">Subscription options are unavailable right now. Please try again later.</Text>
            )}
            <Text style={s.hint}>L-shaped decks, material lists, saved builds, team sharing and PDF export. Renews monthly until you cancel.</Text>
          </View>
        )}

        {rcSimulated && (
          <Text style={s.sim} testID="subscribe-simulated">PREVIEW MODE: purchases here are simulated test purchases. No real money is charged.</Text>
        )}
        {!!purchaseIdentityError && (
          <View style={s.errorBox} testID="subscribe-identity-error">
            <Text style={s.errorText}>{`COULDN'T LINK YOUR ACCOUNT TO PAYMENTS: ${purchaseIdentityError}`}</Text>
          </View>
        )}
        {error && (
          <View style={s.errorBox} testID="subscribe-error">
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
        {info && (
          <View style={s.infoBox} testID="subscribe-info">
            <Text style={s.infoText}>{info}</Text>
          </View>
        )}

        {needsPayment && pkg && (
          <View style={s.actions}>
            <BigButton
              testID="subscribe-buy-button"
              label={isPurchasing ? "PROCESSING..." : !identityReady ? "LINKING ACCOUNT..." : `SUBSCRIBE · ${price}/MO`}
              onPress={() => identityReady && !isPurchasing && (rcSimulated ? setConfirm(true) : buy())}
            />
          </View>
        )}
        <Pressable testID="subscribe-restore-button" disabled={isRestoring} onPress={doRestore} style={({ pressed }) => [s.linkBtn, pressed && s.backPressed]} hitSlop={8}>
          <Text style={s.linkText}>{isRestoring ? "RESTORING..." : "RESTORE PURCHASES"}</Text>
        </Pressable>
        <Text style={s.hint} testID="subscribe-disclosure">
          {`${price ?? "The monthly price"} per month, billed to your App Store or Google Play account. Renews automatically each month unless cancelled at least 24 hours before the period ends. Manage or cancel anytime in your store account settings.`}
        </Text>
        <View style={s.legalRow}>
          <Pressable testID="subscribe-terms-link" onPress={() => router.push({ pathname: "/legal", params: { doc: "terms" } })} style={({ pressed }) => [s.linkBtn, pressed && s.backPressed]} hitSlop={8}>
            <Text style={s.linkText}>TERMS OF USE</Text>
          </Pressable>
          <Pressable testID="subscribe-privacy-link" onPress={() => router.push({ pathname: "/legal", params: { doc: "privacy" } })} style={({ pressed }) => [s.linkBtn, pressed && s.backPressed]} hitSlop={8}>
            <Text style={s.linkText}>PRIVACY POLICY</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal visible={confirmCancel} transparent animationType="fade" onRequestClose={() => setConfirmCancel(false)}>
        <View style={s.backdrop}>
          <View style={s.modal} testID="cancel-signup-modal">
            <Text style={s.cardTitle}>Cancel sign-up?</Text>
            <Text style={s.hint}>{"Your new account will be removed and you'll be signed out. If you upgraded from a guest account, it goes back to guest instead."}</Text>
            <View style={s.row}>
              <Pressable testID="cancel-signup-keep" onPress={() => setConfirmCancel(false)} style={({ pressed }) => [s.mBtn, pressed && s.backPressed]}>
                <Text style={s.backText}>KEEP GOING</Text>
              </Pressable>
              <Pressable testID="cancel-signup-confirm" onPress={() => { setConfirmCancel(false); cancelSignup(); }} style={({ pressed }) => [s.mBtn, s.mBtnPrimary, pressed && s.backPressed]}>
                <Text style={s.mBtnPrimaryText}>CANCEL SIGN-UP</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
        <View style={s.backdrop}>
          <View style={s.modal} testID="subscribe-confirm-modal">
            <Text style={s.cardTitle}>Confirm test purchase</Text>
            <Text style={s.hint}>This is a simulated {price}/month subscription in preview mode. No real money is charged.</Text>
            <View style={s.row}>
              <Pressable testID="subscribe-confirm-cancel" onPress={() => setConfirm(false)} style={({ pressed }) => [s.mBtn, pressed && s.backPressed]}>
                <Text style={s.backText}>CANCEL</Text>
              </Pressable>
              <Pressable testID="subscribe-confirm-buy" onPress={buy} style={({ pressed }) => [s.mBtn, s.mBtnPrimary, pressed && s.backPressed]}>
                <Text style={s.mBtnPrimaryText}>SUBSCRIBE</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 2, borderColor: c.border },
  backBtn: { alignSelf: "flex-start", borderWidth: 2, borderColor: c.border, paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
  backPressed: { opacity: 0.7 },
  backText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onSurface, letterSpacing: 1 },
  scroll: { padding: 16, gap: 12 },
  card: { borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceSecondary, padding: 16, gap: 8 },
  cardTitle: { fontFamily: fonts.display, fontSize: 22, fontWeight: "900", color: c.onSurface },
  price: { fontFamily: fonts.mono, fontSize: 28, color: c.brand },
  hint: { fontFamily: fonts.mono, fontSize: 13, color: c.muted, lineHeight: 19 },
  sim: { fontFamily: fonts.mono, fontSize: 12, color: c.onBrandTertiary, backgroundColor: c.brandTertiary, padding: 12, lineHeight: 18 },
  loader: { marginVertical: 12 },
  actions: { marginTop: 8 },
  linkBtn: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  linkText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.brand, letterSpacing: 1 },
  legalRow: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 8 },
  errorBox: { padding: 12, backgroundColor: c.errorSoft, borderLeftWidth: 8, borderColor: c.error },
  errorText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.error },
  infoBox: { padding: 12, backgroundColor: c.surfaceInverse, borderLeftWidth: 8, borderColor: c.brand },
  infoText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: "700", color: c.onSurfaceInverse },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  modal: { backgroundColor: c.surface, padding: 20, gap: 12, borderWidth: 2, borderColor: c.border },
  row: { flexDirection: "row", gap: 12, marginTop: 8 },
  mBtn: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border },
  mBtnPrimary: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  mBtnPrimaryText: { fontFamily: fonts.mono, fontSize: 12, fontWeight: "700", color: c.onBrandPrimary, letterSpacing: 1 },
}));
