import { useCallback, useEffect, useState } from "react";

import { Button, Card, PageHeader, TextField, Toast } from "../components/ui";
import { api } from "../lib/api";
import { useSession } from "../lib/session";

type Person = { username: string; name: string };
type TeamView = { level: string; team_name: string; members: Person[]; invites: Person[]; leader: Person | null; invite: Person | null };

export default function Team() {
  const { user, refresh, admin } = useSession();
  const [team, setTeam] = useState<TeamView | null>(null);
  const [invite, setInvite] = useState("");
  const [name, setName] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2600);
  };
  const load = useCallback(() => api<TeamView>("/api/team").then((t) => { setTeam(t); setName(t.team_name || ""); }).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      flash(ok);
      setConfirm(null);
      await load();
      await refresh();
    } catch (e) {
      flash((e as Error).message);
    }
  };
  if (!team) return <div className="page"><PageHeader title="Team" /></div>;
  const leader = team.level === "leader";
  return (
    <div className="page">
      <PageHeader title="Team" kicker={team.team_name || (leader ? "You lead this team" : team.leader ? `Led by @${team.leader.username}` : "Not on a team yet")} />
      <div className="grid2 top">
        {leader ? (
          <>
            <Card title="Team name" testId="team-name-card">
              <TextField label="Shown to everyone on your team" value={name} onChange={setName} maxLength={40} testId="team-name-input" />
              <Button small onClick={() => act(() => api("/api/team/name", { method: "PUT", json: { name } }), "Team name saved")} testId="team-name-save">Save name</Button>
            </Card>
            <Card title="Invite a Member" testId="team-invite-card">
              <TextField label="Member's username" value={invite} onChange={setInvite} maxLength={40} testId="team-invite-input" hint="They need a Member account. They'll see the invite when they sign in." />
              <Button small disabled={!invite.trim()} onClick={() => act(async () => { await api("/api/team/invite", { method: "POST", json: { username: invite.trim().toLowerCase() } }); setInvite(""); }, "Invite sent")} testId="team-invite-button">Send invite</Button>
            </Card>
            <Card title={`Members (${team.members.length})`} testId="team-members">
              {team.members.length === 0 && <p className="muted">No Members yet.</p>}
              {team.members.map((m) => (
                <div className="list-row" key={m.username} data-testid={`team-member-${m.username}`}>
                  <div><strong>@{m.username}</strong><small>{m.name}</small></div>
                  <div className="row gap">
                    {confirm === `rm-${m.username}` ? (
                      <><Button small variant="ghost" onClick={() => setConfirm(null)}>Keep</Button><Button small variant="danger" onClick={() => act(() => api(`/api/team/members/${m.username}`, { method: "DELETE" }), "Removed")}>Remove</Button></>
                    ) : confirm === `tx-${m.username}` ? (
                      <><Button small variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button><Button small onClick={() => act(() => api("/api/team/transfer", { method: "POST", json: { username: m.username } }), "Leadership handed over")}>Make Leader</Button></>
                    ) : (
                      <>
                        {!admin && <Button small variant="ghost" onClick={() => setConfirm(`tx-${m.username}`)} testId="team-transfer-button">Make Leader</Button>}
                        <Button small variant="ghost" onClick={() => setConfirm(`rm-${m.username}`)} testId="team-remove-button">Remove</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </Card>
            <Card title={`Pending invites (${team.invites.length})`} testId="team-invites">
              {team.invites.length === 0 && <p className="muted">No pending invites.</p>}
              {team.invites.map((m) => (
                <div className="list-row" key={m.username}>
                  <div><strong>@{m.username}</strong><small>{m.name}</small></div>
                  <Button small variant="ghost" onClick={() => act(() => api(`/api/team/invite/${m.username}`, { method: "DELETE" }), "Invite cancelled")}>Cancel invite</Button>
                </div>
              ))}
            </Card>
          </>
        ) : (
          <>
            {team.invite && (
              <Card title="Team invite" testId="team-invite-received">
                <p>@{team.invite.username} invited you to their team. You'll see, edit and export the team's builds and use its prices.</p>
                <div className="row gap">
                  <Button small onClick={() => act(() => api("/api/team/accept", { method: "POST" }), "Joined the team")} testId="team-accept-button">Accept</Button>
                  <Button small variant="ghost" onClick={() => act(() => api("/api/team/decline", { method: "POST" }), "Invite declined")} testId="team-decline-button">Decline</Button>
                </div>
              </Card>
            )}
            <Card title="Your team" testId="team-your-team">
              {team.leader ? (
                <>
                  <div className="list-row"><div><strong>@{team.leader.username}</strong><small>Leader · {team.leader.name}</small></div></div>
                  {confirm === "leave" ? (
                    <div className="row gap"><Button small variant="ghost" onClick={() => setConfirm(null)}>Stay</Button><Button small variant="danger" onClick={() => act(() => api("/api/team/leave", { method: "POST" }), "You left the team")}>Leave team</Button></div>
                  ) : (
                    <Button small variant="ghost" onClick={() => setConfirm("leave")} testId="team-leave-button">Leave team</Button>
                  )}
                </>
              ) : (
                <p className="muted">You're not on a team. A Leader can invite you with your username @{user?.username}.</p>
              )}
            </Card>
            {team.leader && (
              <Card title={`Teammates (${team.members.length})`} testId="team-mates">
                {team.members.length === 0 ? <p className="muted">No other teammates yet.</p> : team.members.map((m) => <div className="list-row" key={m.username}><div><strong>@{m.username}</strong><small>{m.name}</small></div></div>)}
              </Card>
            )}
          </>
        )}
      </div>
      <Toast msg={toast} />
    </div>
  );
}
