import { createContext, ReactNode, useContext, useMemo, useState } from "react";

// Access level for this app session. Guests get a limited planner (rectangle only, no saving, export or material list).
type Session = { guest: boolean; setGuest: (v: boolean) => void };

const SessionContext = createContext<Session>({ guest: false, setGuest: () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [guest, setGuest] = useState(false);
  const value = useMemo(() => ({ guest, setGuest }), [guest]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
