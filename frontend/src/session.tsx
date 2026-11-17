import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { storage } from "@/src/utils/storage";

// App session: a signed-in user has full access; guests get a limited planner
// (rectangle only, no saving, export or material list).
const TOKEN_KEY = "auth_token";
const GUEST_KEY = "guest_mode";
const API = process.env.EXPO_PUBLIC_BACKEND_URL;

type User = { username: string; role: string };
type Status = "loading" | "signedOut" | "guest" | "user";
type Session = {
  status: Status;
  guest: boolean;
  user: User | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  continueAsGuest: () => void;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);

  // Restore a saved session on launch.
  useEffect(() => {
    (async () => {
      const token = await storage.secureGet(TOKEN_KEY, "");
      if (!token) return setStatus((await storage.getItem(GUEST_KEY, false)) ? "guest" : "signedOut");
      try {
        const res = await fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error("expired");
        setUser(await res.json());
        setStatus("user");
      } catch {
        await storage.secureRemove(TOKEN_KEY);
        setStatus("signedOut");
      }
    })();
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    let res: Response;
    try {
      res = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ username: username.trim(), password }).toString(),
      });
    } catch {
      throw new Error("CAN'T REACH THE SERVER. CHECK YOUR CONNECTION.");
    }
    if (!res.ok) throw new Error(res.status === 401 ? "INCORRECT USERNAME OR PASSWORD." : "LOGIN FAILED. TRY AGAIN.");
    const data = await res.json();
    await storage.secureSet(TOKEN_KEY, data.access_token);
    await storage.removeItem(GUEST_KEY);
    setUser({ username: data.username, role: data.role });
    setStatus("user");
  }, []);

  const logout = useCallback(async () => {
    await storage.secureRemove(TOKEN_KEY);
    await storage.removeItem(GUEST_KEY);
    setUser(null);
    setStatus("signedOut");
  }, []);

  const continueAsGuest = useCallback(() => {
    storage.setItem(GUEST_KEY, true);
    setUser(null);
    setStatus("guest");
  }, []);

  const value = useMemo(() => ({ status, guest: status === "guest", user, login, logout, continueAsGuest }), [status, user, login, logout, continueAsGuest]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
