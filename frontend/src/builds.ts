import { storage } from "@/src/utils/storage";

// Saved deck builds live on the server. A Leader's builds are shared with their team.
export type SavedBuild = {
  id: string;
  owner: string;
  customer: string;
  savedAt: string; // ISO
  summary: string;
  params: Record<string, string>;
  shared: boolean; // true when it belongs to the viewer's Leader
  editedBy: string; // who last saved it
};

type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;
type ApiBuild = { id: string; owner: string; customer: string; saved_at: string; summary: string; params: Record<string, string>; shared: boolean; edited_by?: string };

const LOCAL_KEY = "saved_builds"; // older app versions kept builds on the device

const fromApi = (b: ApiBuild): SavedBuild => ({ id: b.id, owner: b.owner, customer: b.customer, savedAt: b.saved_at, summary: b.summary, params: b.params, shared: b.shared, editedBy: b.edited_by || b.owner });

const json = (body: object): RequestInit => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// One-time move of builds saved on this device into the account.
async function migrateLocal(authFetch: AuthFetch) {
  const raw = await storage.getItem(LOCAL_KEY, "[]");
  let local: { customer: string; summary: string; params: Record<string, string> }[] = [];
  try {
    local = JSON.parse(String(raw));
  } catch {
    local = [];
  }
  if (!local.length) return;
  // Oldest first; drop each one locally as soon as it's uploaded so a retry never duplicates.
  while (local.length) {
    const b = local[local.length - 1];
    const res = await authFetch("/api/builds", { method: "POST", ...json({ customer: b.customer, summary: b.summary, params: b.params }) });
    if (!res.ok) return; // keep the rest and retry next time
    local = local.slice(0, -1);
    await storage.setItem(LOCAL_KEY, JSON.stringify(local));
  }
}

export async function listBuilds(authFetch: AuthFetch): Promise<SavedBuild[]> {
  await migrateLocal(authFetch).catch(() => {});
  const res = await authFetch("/api/builds");
  if (!res.ok) throw new Error("load failed");
  return ((await res.json()) as ApiBuild[]).map(fromApi);
}

export async function saveBuild(authFetch: AuthFetch, b: { customer: string; summary: string; params: Record<string, string> }, id?: string): Promise<SavedBuild> {
  const res = await authFetch(id ? `/api/builds/${encodeURIComponent(id)}` : "/api/builds", { method: id ? "PUT" : "POST", ...json(b) });
  if (!res.ok) throw new Error("save failed");
  return fromApi(await res.json());
}

export async function deleteBuild(authFetch: AuthFetch, id: string) {
  const res = await authFetch(`/api/builds/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("delete failed");
}

// Last save made on the results screen, so the planner's edit mode can follow a rename or "save as new".
let lastSave: { prevId?: string; id: string; customer: string } | null = null;
export const noteSave = (s: { prevId?: string; id: string; customer: string }) => {
  lastSave = s;
};
export const takeSave = () => {
  const s = lastSave;
  lastSave = null;
  return s;
};
