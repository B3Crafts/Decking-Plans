import { useCallback, useEffect, useState } from "react";

import { Button, PageHeader, Segmented, TextField, Toast } from "../components/ui";
import { api } from "../lib/api";
import { fmtDate } from "../lib/data";

type Req = { username: string; name: string; email: string; business: string; created_at: string; level: string };
type MUser = Req & { tier: string; access_request: string; team: string };
type Promo = { code: string; active: boolean; uses: number; created_at: string; max_uses: number | null; recent: string[] };

export default function Admin() {
  const [tab, setTab] = useState<"requests" | "users" | "promos">("requests");
  const [reqs, setReqs] = useState<Req[]>([]);
  const [users, setUsers] = useState<MUser[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [limit, setLimit] = useState("");
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2600);
  };
  const load = useCallback(() => {
    api<Req[]>("/api/admin/requests").then(setReqs).catch(() => {});
    api<MUser[]>("/api/admin/users").then(setUsers).catch(() => {});
    api<Promo[]>("/api/admin/promos").then(setPromos).catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      flash(ok);
      setConfirm(null);
      load();
    } catch (e) {
      flash((e as Error).message);
    }
  };
  const shownUsers = users.filter((u) => `${u.username} ${u.name} ${u.email} ${u.business}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page">
      <PageHeader title="Admin" kicker="Requests, accounts and promo codes" />
      <Segmented testId="admin-tabs" value={tab} onChange={setTab} options={[{ label: `Requests (${reqs.length})`, value: "requests" as const }, { label: `Users (${users.length})`, value: "users" as const }, { label: "Promo codes", value: "promos" as const }]} />
      {tab === "requests" && (
        <section className="card" data-testid="admin-requests">
          {reqs.length === 0 && <div className="empty">No pending requests.</div>}
          {reqs.map((r) => (
            <div className="list-row" key={r.username} data-testid={`request-${r.username}`}>
              <div><strong>@{r.username} · {r.name}</strong><small>{r.email}{r.business ? ` · ${r.business}` : ""} · {r.level} · {fmtDate(r.created_at)}</small></div>
              <div className="row gap">
                <Button small onClick={() => act(() => api(`/api/admin/requests/${r.username}/approve`, { method: "POST" }), "Approved")} testId="request-approve">Approve</Button>
                <Button small variant="ghost" onClick={() => act(() => api(`/api/admin/requests/${r.username}/deny`, { method: "POST" }), "Denied")} testId="request-deny">Deny</Button>
              </div>
            </div>
          ))}
        </section>
      )}
      {tab === "users" && (
        <>
          <div className="toolbar"><input className="search" placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-user-search" /></div>
          <section className="card">
            <table className="table" data-testid="admin-users">
              <thead><tr><th>User</th><th>Contact</th><th>Access</th><th>Joined</th><th /></tr></thead>
              <tbody>
                {shownUsers.map((u) => {
                  const full = u.tier === "full";
                  return (
                    <tr key={u.username} data-testid={`admin-user-${u.username}`}>
                      <td><strong>@{u.username}</strong><br /><span className="muted small">{u.name}</span></td>
                      <td className="small">{u.email}<br /><span className="muted">{u.business}</span></td>
                      <td><span className={`tag${full ? " tag-on" : ""}`}>{full ? `Full · ${u.level || "leader"}` : u.access_request === "revoked" ? "Removed" : "Guest"}</span>{u.team && <span className="muted small"> team @{u.team}</span>}</td>
                      <td className="small">{fmtDate(u.created_at)}</td>
                      <td className="actions">
                        {confirm === u.username ? (
                          <><Button small variant="ghost" onClick={() => setConfirm(null)}>Keep</Button><Button small variant="danger" onClick={() => act(() => api(`/api/admin/users/${u.username}`, { method: "DELETE" }), "Account deleted")} testId="admin-delete-confirm">Delete</Button></>
                        ) : (
                          <>
                            <Button small variant={full ? "ghost" : "primary"} onClick={() => act(() => api(`/api/admin/users/${u.username}/${full ? "revoke" : "grant"}`, { method: "POST" }), full ? "Full access removed" : "Full access given")} testId="admin-toggle-access">{full ? "Remove full access" : "Give full access"}</Button>
                            <Button small variant="ghost" onClick={() => setConfirm(u.username)} testId="admin-delete-user">Delete</Button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
      {tab === "promos" && (
        <>
          <section className="card card-body" data-testid="promo-create">
            <div className="row gap wrap end-items">
              <TextField label="New code" value={code} onChange={(v) => setCode(v.replace(/[^A-Za-z0-9_-]/g, ""))} maxLength={40} testId="promo-code-input" />
              <TextField label="Use limit (blank = unlimited)" value={limit} onChange={(v) => setLimit(v.replace(/\D/g, ""))} testId="promo-limit-input" />
              <Button disabled={code.length < 3} onClick={() => act(async () => { await api("/api/admin/promos", { method: "POST", json: { code, max_uses: limit ? Number(limit) : null } }); setCode(""); setLimit(""); }, "Code added")} testId="promo-add-button">Add code</Button>
            </div>
          </section>
          <div className="promo-grid">
            {promos.map((p) => {
              const used = !!p.max_uses && p.uses >= p.max_uses;
              return (
                <section className="card card-body" key={p.code} data-testid={`promo-${p.code}`}>
                  <div className="row between"><strong className="mono big">{p.code}</strong><span className={`tag${p.active ? " tag-on" : ""}`}>{used ? "USED UP" : p.active ? "ON" : "OFF"}</span></div>
                  <p className="small">{p.uses}{p.max_uses ? ` / ${p.max_uses} · ${Math.max(0, p.max_uses - p.uses)} left` : " uses"}{p.recent.length ? ` · recent: ${p.recent.map((r) => `@${r}`).join(", ")}` : ""}</p>
                  <div className="row gap wrap">
                    <Button small variant="secondary" onClick={() => act(() => api(`/api/admin/promos/${encodeURIComponent(p.code)}/${p.active ? "off" : "on"}`, { method: "POST" }), p.active ? "Turned off" : "Turned on")} testId="promo-toggle">{p.active ? "Turn off" : "Turn on"}</Button>
                    <input className="mini" placeholder="limit" value={limits[p.code] ?? ""} onChange={(e) => setLimits({ ...limits, [p.code]: e.target.value.replace(/\D/g, "") })} data-testid="promo-limit-edit" />
                    <Button small variant="ghost" onClick={() => act(() => api(`/api/admin/promos/${encodeURIComponent(p.code)}`, { method: "PUT", json: { max_uses: limits[p.code] ? Number(limits[p.code]) : null } }), "Limit saved")} testId="promo-limit-save">{p.max_uses ? "Change limit" : "Set limit"}</Button>
                    {confirm === `p-${p.code}` ? (
                      <><Button small variant="ghost" onClick={() => setConfirm(null)}>Keep</Button><Button small variant="danger" onClick={() => act(() => api(`/api/admin/promos/${encodeURIComponent(p.code)}`, { method: "DELETE" }), "Code removed")}>Remove</Button></>
                    ) : (
                      <Button small variant="ghost" onClick={() => setConfirm(`p-${p.code}`)} testId="promo-remove">Remove code</Button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
      <Toast msg={toast} />
    </div>
  );
}
