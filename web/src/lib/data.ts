import { useCallback, useEffect, useState } from "react";

import type { Prices } from "@/src/pricing";
import { api } from "./api";
import { useSession } from "./session";

export type SavedBuild = { id: string; owner: string; customer: string; saved_at: string; summary: string; params: Record<string, string>; shared: boolean; edited_by?: string };
export type Markups = { dealer: number; customer: number };

export const listBuilds = () => api<SavedBuild[]>("/api/builds");
export const saveBuild = (b: { customer: string; summary: string; params: Record<string, string> }, id?: string) =>
  api<SavedBuild>(id ? `/api/builds/${encodeURIComponent(id)}` : "/api/builds", { method: id ? "PUT" : "POST", json: b });
export const deleteBuild = (id: string) => api(`/api/builds/${encodeURIComponent(id)}`, { method: "DELETE" });

// The team's price list (Leader's own, or their Leader's).
export function useTeamPrices() {
  const { full, status } = useSession();
  const [prices, setPrices] = useState<Prices>({});
  const [canEdit, setCanEdit] = useState(false);
  const [markups, setMarkups] = useState<Markups>({ dealer: 0, customer: 0 });
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    if (status !== "user" || !full) return setLoaded(true);
    try {
      const d = await api<{ prices: Prices; can_edit: boolean; dealer_markup: number; customer_markup: number }>("/api/team/prices");
      setPrices(d.prices ?? {});
      setCanEdit(!!d.can_edit);
      setMarkups({ dealer: Number(d.dealer_markup) || 0, customer: Number(d.customer_markup) || 0 });
    } catch {
      /* keep */
    } finally {
      setLoaded(true);
    }
  }, [full, status]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { prices, setPrices, markups, setMarkups, canEdit, loaded, reload };
}

export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
