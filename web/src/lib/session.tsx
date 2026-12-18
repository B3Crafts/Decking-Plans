import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, API, ApiError, deviceId, token } from "./api";

export type InviteReply = { username: string; decision: "accept" | "decline" };
export type User = {
  username: string; role: string; tier: string; access_request: string; notice?: string; team_notice?: string;
  fee_exempt?: boolean; pending_payment?: boolean; level?: string; team?: string; invite?: string;
  invite_replies?: InviteReply[]; uid?: string; web_subscribed?: boolean; mobile_subscribed?: boolean;
};
export type RegisterInput = { name: string; email: string; business: string; username: string; password: string; access: "guest" | "leader" | "member"; promo?: string };
type Status = "loading" | "signedOut" | "user";

type Session = {
  status: Status;
  user: User | null;
  full: boolean; // every feature unlocked
  guest: boolean; // restricted planner
  admin: boolean;
  subscribed: boolean; // web (card) or phone (store) subscription
  needsPayment: boolean; // Leader/Member without a subscription
  needsFirstPayment: boolean; // ...who never paid: locked to the subscribe page
  login: (u: string, p: string) => Promise<void>;
  register: (i: RegisterInput) => Promise<User>;
  logout: () => void;
  refresh: () => Promise<void>;
  setUser: (u: User) => void;
  startSession: (d: User & { access_token: string }) => void;
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);

  const refresh = useCallback(async () => {
    if (!token.get()) {
      setUser(null);
      setStatus("signedOut");
      return;
    }
    try {
      const me = await api<User>("/api/auth/me");
      setUser(me);
      setStatus("user");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        token.clear();
        setUser(null);
        setStatus("signedOut");
      } else setStatus((s) => (s === "loading" ? "signedOut" : s));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Pick up changes made on the phone (subscription, team) when the tab comes back.
  useEffect(() => {
    const onFocus = () => token.get() && refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const startSession = useCallback((d: User & { access_token: string }) => {
    token.set(d.access_token);
    const { access_token: _t, ...u } = d;
    void _t;
    setUser(u);
    setStatus("user");
    refresh();
  }, [refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const res = await fetch(`${API}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Device-Id": deviceId() },
      body: new URLSearchParams({ username: username.trim().toLowerCase(), password }).toString(),
    }).catch(() => null);
    if (!res) throw new Error("Can't reach the server. Check your connection.");
    if (!res.ok) throw new Error(res.status === 401 ? "Incorrect username or password." : res.status === 429 ? "Too many failed attempts. Wait 15 minutes or reset your password." : "Login failed. Try again.");
    startSession(await res.json());
  }, [startSession]);

  const register = useCallback(async (input: RegisterInput) => {
    const d = await api<User & { access_token: string }>("/api/auth/register", { method: "POST", json: input });
    startSession(d);
    return d;
  }, [startSession]);

  const logout = useCallback(() => {
    token.clear();
    setUser(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo<Session>(() => {
    const admin = user?.role === "admin";
    const approved = status === "user" && !!user && (admin || user.tier === "full");
    const exempt = !!user && (admin || !!user.fee_exempt);
    const subscribed = !!user && (!!user.web_subscribed || !!user.mobile_subscribed);
    const full = approved && (exempt || subscribed);
    const needsPayment = approved && !exempt && !subscribed;
    return {
      status, user, full, guest: status === "user" && !full, admin, subscribed, needsPayment,
      needsFirstPayment: needsPayment && !!user?.pending_payment,
      login, register, logout, refresh, setUser, startSession,
    };
  }, [status, user, login, register, logout, refresh, startSession]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}
