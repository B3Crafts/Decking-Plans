import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { BuildThumb } from "../components/DeckDiagram";
import { NavIcon } from "../components/Layout";
import { Banner, Button, PageHeader } from "../components/ui";
import { api } from "../lib/api";
import { fmtDate, listBuilds, type SavedBuild } from "../lib/data";
import { useSession } from "../lib/session";

export default function Home() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { user, full, guest, needsPayment, admin, refresh } = useSession();
  const [teamName, setTeamName] = useState("");
  const [recent, setRecent] = useState<SavedBuild[]>([]);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (!admin) return;
    api<unknown[]>("/api/admin/requests").then((r) => setPending(r.length)).catch(() => {});
  }, [admin]);
  useEffect(() => {
    if (!full) return;
    api<{ team_name: string }>("/api/team").then((t) => setTeamName(t.team_name || "")).catch(() => {});
    listBuilds().then((b) => setRecent(b.slice(0, 5))).catch(() => {});
  }, [full]);
  const ack = (path: string) => api(path, { method: "POST" }).then(refresh).catch(() => {});
  const welcome = sp.get("welcome") === "1";
  // Same tiles as the phone app's Home: an icon on each, a red count for things waiting on you,
  // and locked tiles (with "Get full access") for accounts without full access.
  const locked = !full;
  const unlock = needsPayment ? "/subscribe" : "/account";
  const tiles = useMemo(
    () => [
      { to: "/planner", t: "New deck plan", d: "Measurements, structure, stairs and landings with a live drawing.", icon: "plan", show: true, id: "tile-planner" },
      { to: "/saved", t: "Saved builds", d: "Open, edit, duplicate and export your team's builds.", icon: "saved", show: true, lock: locked, id: "tile-saved" },
      { to: "/team", t: "Team", d: "Invite Members, name your team, share builds.", icon: "team", show: true, lock: locked, badge: full && user?.invite ? 1 : 0, badgeLabel: "pending invite", id: "tile-team" },
      { to: "/pricing", t: "Pricing", d: "Set product prices and markups for quotes.", icon: "price", show: full && user?.level === "leader", id: "tile-pricing" },
      { to: "/calculators", t: "Quick calculators", d: "Stairs, boards, footing concrete and railing.", icon: "calc", show: true, id: "tile-calculators" },
      { to: "/admin", t: "Admin", d: "Requests, users and promo codes.", icon: "admin", show: admin, badge: pending, badgeLabel: "pending requests", id: "tile-admin" },
    ].filter((t) => t.show),
    [full, admin, locked, pending, user?.level, user?.invite],
  );
  return (
    <div className="page">
      <PageHeader title={`Welcome${user ? `, @${user.username}` : ""}`} kicker={teamName ? `Team · ${teamName}` : guest ? "Limited features" : "Deck-It on the web"} />
      {welcome && <Banner testId="welcome-card" title="Your account is ready" text={full ? "Full access is on. Start designing." : needsPayment ? "Subscribe for $9.99/month to unlock every feature." : "You can design rectangle decks and view the blueprint."} action="Got it" onAction={() => setSp({})} />}
      {needsPayment && <Banner tone="warn" testId="home-subscribe-banner" title="Subscription needed" text="Subscribe for $9.99/month to unlock every feature." action="Subscribe" onAction={() => nav("/subscribe")} />}
      {!!user?.invite && <Banner testId="home-invite-banner" title={`@${user.invite} invited you to their team`} action="View" onAction={() => nav("/team")} />}
      {!!user?.team_notice && <Banner testId="team-notice" title={`@${user.team_notice} is now your team's Leader`} action="Got it" onAction={() => ack("/api/auth/team-notice/ack")} />}
      {!!user?.invite_replies?.length && (
        <Banner testId="invite-replies" title="Invite update" text={user.invite_replies.map((r) => `@${r.username} ${r.decision === "accept" ? "joined your team" : "declined your invite"}`).join(" · ")} action="Got it" onAction={() => ack("/api/auth/invite-replies/ack")} />
      )}
      <div className="tiles">
        {tiles.map((t) => (
          <button
            key={t.to}
            className={`tile${t.lock ? " tile-locked" : ""}`}
            onClick={() => nav(t.lock ? unlock : t.to)}
            data-testid={t.id}
            aria-label={t.lock ? `${t.t}, locked. Get full access` : t.badge ? `${t.t}, ${t.badge} ${t.badgeLabel}` : t.t}
          >
            {!!t.badge && <em className="tile-badge" data-testid={`${t.id}-badge`}>{t.badge}</em>}
            <span className="tile-icon"><NavIcon name={t.icon} size={28} /></span>
            <strong>{t.t}</strong>
            <span>{t.d}</span>
            {t.lock && <span className="tile-lock" data-testid={`${t.id}-locked`}><NavIcon name="lock" size={14} /> Get full access</span>}
          </button>
        ))}
      </div>
      {full && recent.length > 0 && (
        <section className="card" data-testid="recent-builds">
          <header className="card-head"><h3>Recent builds</h3><Button variant="ghost" small onClick={() => nav("/saved")}>See all</Button></header>
          {recent.map((b) => (
            <div className="list-row" key={b.id} data-testid={`recent-build-${b.id}`}>
              <div className="row gap recent-main">
                <BuildThumb params={b.params} testId={`recent-thumb-${b.id}`} />
                <div className="recent-text"><strong>{b.customer}</strong><small>{b.summary}</small></div>
              </div>
              <div className="row gap"><span className="muted">{fmtDate(b.saved_at)}</span><Button small variant="secondary" onClick={() => nav(`/blueprint?${new URLSearchParams({ ...b.params, bid: b.id, cn: b.customer })}`)}>Open</Button></div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
