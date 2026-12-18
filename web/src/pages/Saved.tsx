import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { planFromParams } from "@/src/deck-params";
import { Button, PageHeader, Spinner, Toast } from "../components/ui";
import { deleteBuild, fmtDate, listBuilds, saveBuild, type SavedBuild } from "../lib/data";
import { printBlueprint } from "../lib/print";
import { useSession } from "../lib/session";

const PREFS = "deckit_saved_prefs";

export default function Saved() {
  const nav = useNavigate();
  const { user } = useSession();
  const [builds, setBuilds] = useState<SavedBuild[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const saved = JSON.parse(localStorage.getItem(PREFS) || "{}");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"new" | "old" | "name">(saved.sort || "new");
  const [mine, setMine] = useState<boolean>(!!saved.mine);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => localStorage.setItem(PREFS, JSON.stringify({ sort, mine })), [sort, mine]);
  const load = useCallback(() => listBuilds().then(setBuilds).catch(() => setErr("Could not load builds.")), []);
  useEffect(() => {
    load();
  }, [load]);
  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 2500);
  };
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (builds ?? []).filter((b) => (!mine || b.owner === user?.username) && words.every((w) => `${b.customer} ${b.summary} ${b.owner} ${b.edited_by ?? ""}`.toLowerCase().includes(w)));
    return list.sort((a, b) => (sort === "name" ? a.customer.localeCompare(b.customer) : sort === "old" ? a.saved_at.localeCompare(b.saved_at) : b.saved_at.localeCompare(a.saved_at)));
  }, [builds, q, sort, mine, user?.username]);
  const qs = (b: SavedBuild) => new URLSearchParams({ ...b.params, bid: b.id, cn: b.customer }).toString();
  const dup = async (b: SavedBuild) => {
    try {
      await saveBuild({ customer: `${b.customer} (copy)`, summary: b.summary, params: b.params });
      flash("Duplicated");
      load();
    } catch {
      flash("Could not duplicate.");
    }
  };
  const del = async (id: string) => {
    try {
      await deleteBuild(id);
      setConfirm(null);
      load();
      flash("Deleted");
    } catch {
      flash("Could not delete.");
    }
  };
  const pdf = (b: SavedBuild) => {
    const plan = planFromParams(b.params, false);
    if (plan) printBlueprint(plan, b.customer);
  };
  return (
    <div className="page">
      <PageHeader title="Saved builds" kicker="Your builds and your team's" actions={<Button onClick={() => nav("/planner")} testId="saved-new-build">New build</Button>} />
      <div className="toolbar">
        <input className="search" placeholder="Search name, summary or teammate" value={q} onChange={(e) => setQ(e.target.value)} data-testid="saved-search-input" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} data-testid="saved-sort-select">
          <option value="new">Newest</option>
          <option value="old">Oldest</option>
          <option value="name">Name</option>
        </select>
        <label className="switch"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} data-testid="saved-mine-switch" /> My builds only</label>
      </div>
      {err && <div className="error-box">{err}</div>}
      {!builds ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <div className="empty" data-testid="saved-empty">{builds.length ? "No builds match." : "No saved builds yet. Generate a blueprint and save it under a customer name."}</div>
      ) : (
        <div className="card">
          <table className="table builds" data-testid="saved-list">
            <thead><tr><th>Customer / job</th><th>Deck</th><th>Saved</th><th /></tr></thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} data-testid={`saved-build-${b.id}`}>
                  <td><strong>{b.customer}</strong>{b.shared && <span className="tag">@{b.owner}</span>}</td>
                  <td className="muted small">{b.summary}</td>
                  <td className="small">{fmtDate(b.saved_at)}<br /><span className="muted">by @{b.edited_by || b.owner}</span></td>
                  <td className="actions">
                    {confirm === b.id ? (
                      <>
                        <Button small variant="ghost" onClick={() => setConfirm(null)}>Keep</Button>
                        <Button small variant="danger" onClick={() => del(b.id)} testId="saved-delete-confirm">Delete</Button>
                      </>
                    ) : (
                      <>
                        <Button small onClick={() => nav(`/blueprint?${qs(b)}`)} testId="saved-open-button">Open</Button>
                        <Button small variant="secondary" onClick={() => nav(`/planner?${qs(b)}`)} testId="saved-edit-button">Edit</Button>
                        <Button small variant="ghost" onClick={() => pdf(b)} testId="saved-pdf-button">PDF</Button>
                        <Button small variant="ghost" onClick={() => dup(b)} testId="saved-duplicate-button">Duplicate</Button>
                        {b.owner === user?.username && <Button small variant="ghost" onClick={() => setConfirm(b.id)} testId="saved-delete-button">Delete</Button>}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Toast msg={toast} />
    </div>
  );
}
