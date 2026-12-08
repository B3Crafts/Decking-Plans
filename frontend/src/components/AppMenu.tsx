import { useFocusEffect, useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { HeaderMenu, MenuItem } from "@/src/components/HeaderMenu";
import { WaveBackground } from "@/src/components/WaveBackground";
import { useSession } from "@/src/session";
import { makeStyles } from "@/src/theme";

// Screens that change the pending-request list (Notifications) push the new count to every Menu badge.
const badgeListeners = new Set<(n: number) => void>();
export const setPendingBadge = (n: number) => badgeListeners.forEach((l) => l(n));

// The standard Menu dropdown shown at the top-right of every screen except Home.
// `extra` items (e.g. Save / Export PDF on the blueprint) go right after "Home page".
export function AppMenu({ extra = [] }: { extra?: MenuItem[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const { doc } = useGlobalSearchParams<{ doc?: string }>();
  const path = pathname === "/legal" && doc ? `/legal?doc=${doc}` : pathname;
  const { guest, needsPayment, status, user, logout, authFetch } = useSession();
  const [pending, setPending] = useState(0);
  const isAdmin = user?.role === "admin";
  const canUpgrade = guest && !!user && (user.access_request === "none" || user.access_request === "denied");

  useEffect(() => {
    badgeListeners.add(setPending);
    return () => {
      badgeListeners.delete(setPending);
    };
  }, []);

  // Admin: keep the pending-request count fresh for the badge.
  useFocusEffect(
    useCallback(() => {
      if (status !== "user" || !isAdmin) return;
      authFetch("/api/admin/requests")
        .then((r) => (r.ok ? r.json() : []))
        .then((list: unknown[]) => setPending(list.length))
        .catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, isAdmin]),
  );

  if (status === "loading" || status === "signedOut") return null;

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  const items: (MenuItem & { path?: string })[] = [
    { key: "home", label: "Home page", icon: "home-outline", testID: "menu-home-button", path: "/", onPress: () => router.dismissTo("/") },
    ...extra,
    ...(isAdmin ? [{ key: "alerts", label: `Notifications${pending ? ` (${pending})` : ""}`, icon: "bell-outline", testID: "open-notifications-button", path: "/notifications", onPress: () => router.push("/notifications") }] : []),
    ...(needsPayment || (!guest && !isAdmin && !user?.fee_exempt) ? [{ key: "subscribe", label: needsPayment ? "Subscribe" : "Subscription", icon: "credit-card-outline", testID: "menu-subscribe-button", path: "/subscribe", onPress: () => router.push("/subscribe") }] : []),
    ...(canUpgrade ? [{ key: "upgrade", label: "Get full access", icon: "lock-open-variant-outline", testID: "menu-upgrade-button", path: "/upgrade", onPress: () => router.push("/upgrade") }] : []),
    ...(!guest && user?.level === "leader" ? [{ key: "pricing", label: "Pricing", icon: "currency-usd", testID: "menu-pricing-button", path: "/pricing", onPress: () => router.push("/pricing") }] : []),
    ...(!guest ? [{ key: "team", label: "Team", icon: "account-group-outline", testID: "open-team-button", path: "/team", onPress: () => router.push("/team") }] : []),
    ...(!guest ? [{ key: "saved", label: "Saved builds", icon: "folder-outline", testID: "open-saved-builds-button", path: "/saved", onPress: () => router.push("/saved") }] : []),
    { key: "calc", label: "Quick calculators", icon: "calculator-variant-outline", testID: "menu-calculators-button", path: "/calculators", onPress: () => router.push("/calculators") },
    { key: "terms", label: "Terms of Use", icon: "file-document-outline", testID: "menu-terms-button", path: "/legal?doc=terms", onPress: () => router.push({ pathname: "/legal", params: { doc: "terms" } }) },
    { key: "privacy", label: "Privacy Policy", icon: "shield-account-outline", testID: "menu-privacy-button", path: "/legal?doc=privacy", onPress: () => router.push({ pathname: "/legal", params: { doc: "privacy" } }) },
    ...(user && !isAdmin ? [{ key: "delete", label: "Delete account", icon: "account-remove-outline", testID: "menu-delete-account-button", path: "/delete-account", onPress: () => router.push("/delete-account") }] : []),
    user
      ? { key: "auth", label: "Log out", icon: "logout", testID: "login-button", onPress: signOut, accent: true }
      : { key: "auth", label: "Log in", icon: "login", testID: "login-button", onPress: () => router.push("/login"), accent: true },
  ];

  // Leave out the screen you're already on.
  return <HeaderMenu badge={isAdmin ? pending : 0} items={items.filter((it) => it.path !== path)} />;
}

// Top bar of a screen: Back (or another control) on the left, Menu on the right.
export function TopBar({ children, extra, wave = true }: { children?: React.ReactNode; extra?: MenuItem[]; wave?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.bar}>
      {wave && <WaveBackground variant="header" />}
      <View style={s.left}>{children}</View>
      <AppMenu extra={extra} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  left: { flexShrink: 1 },
}));
