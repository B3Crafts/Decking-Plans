import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import type { MaterialItem } from "@/src/deck";
import { useSession } from "@/src/session";

export type Prices = Record<string, number>;

// One price per material item: name + spec without the changing counts/waste notes,
// e.g. "Joists|2x10 x 12'" or "Deck screws|2-1/2" exterior screws".
export const priceKey = (it: Pick<MaterialItem, "name" | "spec">) =>
  `${it.name}|${it.spec.replace(/\s*\([^)]*\)/g, "").replace(/\s*·\s*\d+ rows across [^·]*/g, "").replace(/\s*@\s*\d+" OC/g, "").replace(/\s*·\s*\d+'[^·]* x \d+'[^·]*/g, "").trim()}`;

export type Markups = { dealer: number; customer: number }; // percent on top of material cost

export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Cost of a material list with the team's prices (only priced lines count toward the total).
export function planCost(groups: { items: MaterialItem[] }[], prices: Prices) {
  let total = 0;
  let priced = 0;
  let lines = 0;
  for (const g of groups)
    for (const it of g.items) {
      lines++;
      const p = prices[priceKey(it)];
      if (p) {
        total += p * it.qty;
        priced++;
      }
    }
  return { total, priced, lines };
}

// The team's price list (Leader's own, or their Leader's). Reloads whenever the screen is focused.
export function useTeamPrices() {
  const { authFetch, full, status } = useSession();
  const [prices, setPrices] = useState<Prices>({});
  const [canEdit, setCanEdit] = useState(false);
  const [markups, setMarkups] = useState<Markups>({ dealer: 0, customer: 0 });
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    if (status !== "user" || !full) return setLoaded(true);
    try {
      const r = await authFetch("/api/team/prices");
      if (r.ok) {
        const d = await r.json();
        setPrices(d.prices ?? {});
        setCanEdit(!!d.can_edit);
        setMarkups({ dealer: Number(d.dealer_markup) || 0, customer: Number(d.customer_markup) || 0 });
      }
    } finally {
      setLoaded(true);
    }
  }, [authFetch, full, status]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { prices, setPrices, markups, setMarkups, canEdit, loaded, reload };
}
