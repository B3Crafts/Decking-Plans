import { ReactNode, useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { useSession } from "../lib/session";

type Item = { to: string; label: string; icon: string; show: boolean; badge?: number; testId: string };

export const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  plan: <path d="M4 4h16v16H4zM4 10h16M10 4v16" />,
  saved: <path d="M6 3h12v18l-6-4-6 4z" />,
  team: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6M2 20c0-3 3-5 6-5s6 2 6 5M16 15c3 0 6 2 6 5" />,
  price: <path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />,
  calc: <path d="M5 3h14v18H5zM8 7h8M8 11h2M14 11h2M8 15h2M14 15h2M8 18h2M14 18h2" />,
  admin: <path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" />,
  account: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6" />,
  lock: <path d="M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11" />,
};

export function NavIcon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden>
      <rect width="1024" height="1024" rx="224" fill="#FFFFFF" />
      <path fill="#0B4F2E" fillRule="evenodd" d="M300 250H498A262 262 0 0 1 498 774H420V734H380V694H340V654H300Z M420 370H498A142 142 0 0 1 498 654H420Z" />
    </svg>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { user, full, admin, logout } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!admin) return;
    api<unknown[]>("/api/admin/requests").then((r) => setPending(r.length)).catch(() => {});
  }, [admin, loc.pathname]);
  const leader = user?.level === "leader";
  const items: Item[] = [
    { to: "/", label: "Home", icon: "home", show: true, testId: "nav-home" },
    { to: "/planner", label: "Planner", icon: "plan", show: true, testId: "nav-planner" },
    { to: "/saved", label: "Saved builds", icon: "saved", show: full, testId: "nav-saved" },
    { to: "/team", label: "Team", icon: "team", show: full, badge: user?.invite ? 1 : 0, testId: "nav-team" },
    { to: "/pricing", label: "Pricing", icon: "price", show: full && leader, testId: "nav-pricing" },
    { to: "/calculators", label: "Calculators", icon: "calc", show: true, testId: "nav-calculators" },
    { to: "/admin", label: "Admin", icon: "admin", show: admin, badge: pending, testId: "nav-admin" },
    { to: "/account", label: "Account", icon: "account", show: true, testId: "nav-account" },
  ];
  return (
    <div className="shell">
      <aside className={`sidebar${open ? " open" : ""}`}>
        <div className="brand" onClick={() => nav("/")} role="link" data-testid="brand-home">
          <Logo />
          <div>
            <div className="brand-name">Deck-It</div>
            <div className="brand-tag">Deck planner</div>
          </div>
        </div>
        <nav>
          {items
            .filter((i) => i.show)
            .map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`} data-testid={i.testId}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {ICONS[i.icon]}
                </svg>
                <span>{i.label}</span>
                {!!i.badge && <em className="badge">{i.badge}</em>}
              </NavLink>
            ))}
        </nav>
        <div className="side-foot">
          <div className="who" data-testid="sidebar-user">
            <strong>@{user?.username}</strong>
            <span>{admin ? "Admin" : user?.level === "member" ? "Member" : user?.level === "leader" ? "Leader" : "Guest"}{full ? "" : " · limited"}</span>
          </div>
          <button className="btn btn-ghost-light" onClick={() => { logout(); nav("/login"); }} data-testid="logout-button">
            Log out
          </button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar-mobile">
          <button className="menu-btn" onClick={() => setOpen((o) => !o)} aria-label="Menu" data-testid="mobile-menu-button">☰</button>
          <span className="brand-name dark">Deck-It</span>
        </div>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
