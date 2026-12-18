import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Purchases from "react-native-purchases";

import { queryClient } from "@/src/query-client";
import { rcEnabled, useSubscription } from "@/src/revenuecat";
import { storage } from "@/src/utils/storage";

// App session: users with full tier (or admin) get full access; guests and
// limited accounts get a restricted planner (rectangle only, no saving, export or material list).
const TOKEN_KEY = "auth_token";
const GUEST_KEY = "guest_mode";
const API = process.env.EXPO_PUBLIC_BACKEND_URL;
const DEVICE_KEY = "device_id";

// Random id for this app install, so wrong-password locks hit only this device, not others on the same Wi-Fi.
async function deviceId(): Promise<string> {
  const saved = await storage.getItem(DEVICE_KEY, "");
  if (saved) return saved;
  const id = Array.from({ length: 32 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  await storage.setItem(DEVICE_KEY, id);
  return id;
}

export type User = { username: string; role: string; tier: string; access_request: string; notice?: string; team_notice?: string; fee_exempt?: boolean; pending_payment?: boolean; level?: string; team?: string; invite?: string; invite_replies?: InviteReply[]; uid?: string; web_subscribed?: boolean; mobile_subscribed?: boolean };
export type InviteReply = { username: string; decision: "accept" | "decline" };
type Status = "loading" | "signedOut" | "guest" | "user";
export type RegisterInput = { name: string; email: string; business: string; username: string; password: string; access: "guest" | "leader" | "member"; promo?: string };
type Session = {
  status: Status;
  full: boolean; // full access to every feature
  guest: boolean; // restricted planner
  needsPayment: boolean; // approved Leader/Member without an active $9.99/month subscription (store or website)
  needsFirstPayment: boolean; // ...who has never subscribed: app is locked to the pay screen
  paymentChecking: boolean; // still confirming the subscription
  paymentsLinked: boolean; // RevenueCat identity bound to this account
  purchaseIdentityError: string | null;
  user: User | null;
  login: (username: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  requestReset: (username: string) => Promise<string>;
  resetPassword: (username: string, code: string, password: string) => Promise<void>;
  refresh: () => Promise<void>;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
  ackNotice: () => Promise<void>;
  upgrade: (level: "leader" | "member", promo: string) => Promise<User>;
};

const SessionContext = createContext<Session | null>(null);

const postJson = async (path: string, body: object) => {
  try {
    return await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("CAN'T REACH THE SERVER. CHECK YOUR CONNECTION.");
  }
};

const errorText = async (res: Response, fallback: string) => {
  try {
    const d = await res.json();
    return typeof d.detail === "string" ? d.detail.toUpperCase() : fallback;
  } catch {
    return fallback;
  }
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);
  const noticeAcked = useRef(false); // banner dismissed this session; ignore stale refreshes
  const sub = useSubscription();
  const rcIdentity = useRef<string | null>(null);
  const [rcBoundTo, setRcBoundTo] = useState<string | null>(null);
  const [purchaseIdentityError, setPurchaseIdentityError] = useState<string | null>(null);

  // Bind RevenueCat to the account's stable id (restore, sign-in, sign-up); log out on sign-out.
  // Usernames can be reused after an account is deleted, so the payments identity is the uid.
  const username = status === "user" && user?.uid ? `deckit_${user.uid}` : undefined;
  useEffect(() => {
    if (!rcEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        if (username && rcIdentity.current !== username) {
          const { customerInfo } = await Purchases.logIn(username);
          if (cancelled) return;
          rcIdentity.current = username;
          queryClient.setQueryData(["revenuecat", "customer-info"], customerInfo);
          setPurchaseIdentityError(null);
          setRcBoundTo(username);
        } else if (!username && rcIdentity.current) {
          rcIdentity.current = null;
          setRcBoundTo(null);
          await Purchases.logOut();
        }
      } catch (e) {
        if (!cancelled) setPurchaseIdentityError((e as { message?: string })?.message ?? String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  const fetchMe = useCallback(async (): Promise<User | null> => {
    const token = await storage.secureGet(TOKEN_KEY, "");
    if (!token) return null;
    const res = await fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) {
      await storage.secureRemove(TOKEN_KEY);
      return null;
    }
    if (!res.ok) throw new Error("server");
    return res.json();
  }, []);

  // Restore a saved session on launch.
  useEffect(() => {
    (async () => {
      try {
        const me = await fetchMe();
        if (me) {
          setUser(me);
          return setStatus("user");
        }
      } catch {
        // offline or server error: fall through to signed-out / guest
      }
      setStatus((await storage.getItem(GUEST_KEY, false)) ? "guest" : "signedOut");
    })();
  }, [fetchMe]);

  const startSession = useCallback(async (data: User & { access_token: string }) => {
    await storage.secureSet(TOKEN_KEY, data.access_token);
    await storage.removeItem(GUEST_KEY);
    noticeAcked.current = false;
    const u = { username: data.username, role: data.role, tier: data.tier, access_request: data.access_request, notice: data.notice ?? "", team_notice: data.team_notice ?? "", fee_exempt: !!data.fee_exempt, pending_payment: !!data.pending_payment, level: data.level ?? "", team: data.team ?? "", invite: data.invite ?? "", invite_replies: data.invite_replies ?? [], uid: data.uid ?? "" };
    setUser(u);
    setStatus("user");
    return u;
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      let res: Response;
      try {
        res = await fetch(`${API}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Device-Id": await deviceId() },
          body: new URLSearchParams({ username: username.trim().toLowerCase(), password }).toString(),
        });
      } catch {
        throw new Error("CAN'T REACH THE SERVER. CHECK YOUR CONNECTION.");
      }
      if (!res.ok) throw new Error(res.status === 401 ? "INCORRECT USERNAME OR PASSWORD." : res.status === 429 ? "TOO MANY FAILED ATTEMPTS. WAIT 15 MINUTES OR RESET YOUR PASSWORD." : "LOGIN FAILED. TRY AGAIN.");
      await startSession(await res.json());
    },
    [startSession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      let res: Response;
      try {
        res = await fetch(`${API}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      } catch {
        throw new Error("CAN'T REACH THE SERVER. CHECK YOUR CONNECTION.");
      }
      if (!res.ok) throw new Error(await errorText(res, "COULD NOT CREATE ACCOUNT. TRY AGAIN."));
      return startSession(await res.json());
    },
    [startSession],
  );

  const requestReset = useCallback(async (username: string) => {
    const res = await postJson("/api/auth/forgot", { username: username.trim().toLowerCase() });
    if (!res.ok) throw new Error(res.status === 503 ? "EMAIL IS TEMPORARILY UNAVAILABLE. TRY AGAIN LATER." : "COULD NOT SEND THE CODE. TRY AGAIN.");
    return "IF THAT ACCOUNT HAS AN EMAIL ON FILE, A CODE IS ON ITS WAY. CHECK YOUR INBOX AND SPAM FOLDER.";
  }, []);

  const resetPassword = useCallback(
    async (username: string, code: string, password: string) => {
      const res = await postJson("/api/auth/reset", { username: username.trim().toLowerCase(), code, password });
      if (!res.ok) throw new Error(res.status === 400 ? "THAT CODE IS WRONG OR HAS EXPIRED." : "COULD NOT RESET PASSWORD. TRY AGAIN.");
      await startSession(await res.json());
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    await storage.removeItem(GUEST_KEY);
    setUser(null);
    setStatus("signedOut");
  }, []);

  // Re-check the account (e.g. after an admin approves full access).
  const refresh = useCallback(async () => {
    try {
      const me = await fetchMe();
      if (me) setUser(noticeAcked.current ? { ...me, notice: "" } : me);
      else if (status === "user") await logout();
    } catch {
      // keep current state when offline
    }
  }, [fetchMe, logout, status]);

  const authFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const token = await storage.secureGet(TOKEN_KEY, "");
    return fetch(`${API}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  }, []);

  // Guest asks for full access (Leader/Member); a valid promo code grants it right away.
  const upgrade = useCallback(
    async (level: "leader" | "member", promo: string) => {
      let res: Response;
      try {
        res = await authFetch("/api/auth/upgrade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level, promo }) });
      } catch {
        throw new Error("CAN'T REACH THE SERVER. CHECK YOUR CONNECTION.");
      }
      if (!res.ok) throw new Error(await errorText(res, "COULD NOT SEND YOUR REQUEST. TRY AGAIN."));
      const me: User = await res.json();
      noticeAcked.current = false;
      setUser(me);
      return me;
    },
    [authFetch],
  );

  // Clear the one-time "you now have full access" notice (server-side, so it shows once across devices).
  const ackNotice = useCallback(async () => {
    noticeAcked.current = true;
    setUser((u) => (u ? { ...u, notice: "" } : u));
    try {
      await authFetch("/api/auth/notice/ack", { method: "POST" });
    } catch {
      // offline: hidden for this session; it shows again next launch
    }
  }, [authFetch]);

  // Subscribed on another device or restored: tell the server the first payment is done.
  const hasPro = !!sub.customerInfo?.entitlements.all?.pro;
  useEffect(() => {
    if (!user?.pending_payment || !hasPro || rcBoundTo !== username) return;
    authFetch("/api/auth/paid", { method: "POST" }).then(() => refresh()).catch(() => {});
  }, [user?.pending_payment, hasPro, rcBoundTo, username, authFetch, refresh]);

  // Tell the server this account's store subscription, so the Deck-It website honors it too.
  const proExpires = sub.customerInfo?.entitlements.active?.pro?.expirationDate ?? null;
  const reported = useRef<string>("");
  useEffect(() => {
    if (!rcEnabled || status !== "user" || !username || rcBoundTo !== username || sub.isLoading) return;
    const key = `${username}|${sub.isSubscribed}|${proExpires}`;
    if (reported.current === key) return;
    reported.current = key;
    authFetch("/api/auth/mobile-subscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: sub.isSubscribed, expires_at: proExpires }) }).catch(() => {
      reported.current = "";
    });
  }, [status, username, rcBoundTo, sub.isLoading, sub.isSubscribed, proExpires, authFetch]);

  const value = useMemo(() => {
    const approved = status === "user" && !!user && (user.role === "admin" || user.tier === "full");
    // Admin, promo-code accounts and card subscribers from the website skip the store subscription.
    const exempt = !!user && (user.role === "admin" || !!user.fee_exempt || !!user.web_subscribed);
    const paymentChecking = approved && !exempt && rcEnabled && (!username || rcBoundTo !== username || sub.isLoading);
    const needsPayment = approved && !exempt && !paymentChecking && !sub.isSubscribed;
    // Never subscribed (new sign-up): must pay before using the app. Lapsed subscribers keep guest features.
    const needsFirstPayment = needsPayment && !!user?.pending_payment && !sub.customerInfo?.entitlements.all?.pro;
    const full = approved && (exempt || (!paymentChecking && sub.isSubscribed));
    const paymentsLinked = !!username && rcBoundTo === username;
    return { status, full, guest: (status === "guest" || status === "user") && !full, needsPayment, needsFirstPayment, paymentChecking, paymentsLinked, purchaseIdentityError, user, login, register, logout, requestReset, resetPassword, refresh, authFetch, ackNotice, upgrade };
  }, [status, user, username, sub.isLoading, sub.isSubscribed, sub.customerInfo, rcBoundTo, purchaseIdentityError, login, register, logout, requestReset, resetPassword, refresh, authFetch, ackNotice, upgrade]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
