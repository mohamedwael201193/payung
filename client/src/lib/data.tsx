import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getHealth, getPolicies, getZones, type Health, type Policy, type Zone, type ZonesMeta } from "./api";

type State = { health?: Health; zones: Zone[]; meta?: ZonesMeta; policies: Policy[]; offline: boolean; loaded: boolean; error?: string; refresh: () => Promise<void>; upsert: (p: Policy) => void };
const Ctx = createContext<State>({ zones: [], policies: [], offline: false, loaded: false, refresh: async () => {}, upsert: () => {} });

export function DataProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<Health>();
  const [zones, setZones] = useState<Zone[]>([]);
  const [meta, setMeta] = useState<ZonesMeta>();
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [offline, setOffline] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string>();

  const loadZones = useCallback(async () => { const z = await getZones(); setZones(z.zones); setMeta(z.meta); }, []);
  const refresh = useCallback(async () => {
    const [h, z, p] = await Promise.allSettled([getHealth(), loadZones(), getPolicies()]);
    if (h.status === "fulfilled") setHealth(h.value);
    if (p.status === "fulfilled") setPolicies(p.value);
    const allDown = h.status === "rejected" && z.status === "rejected" && p.status === "rejected";
    setOffline(allDown);
    setError(allDown ? String((h as PromiseRejectedResult).reason?.message ?? "") : undefined);
    setLoaded(true);
  }, [loadZones]);
  const upsert = useCallback((p: Policy) => setPolicies((ps) => [p, ...ps.filter((x) => x.id !== p.id)]), []);

  useEffect(() => {
    refresh();
    const a = setInterval(async () => { try { setPolicies(await getPolicies()); setOffline(false); } catch { /* keep last */ } }, 8000);
    const b = setInterval(() => { loadZones().catch(() => {}); }, 60000);
    const c = setInterval(async () => { try { setHealth(await getHealth()); setOffline(false); } catch { setOffline(true); } }, 15000);
    return () => { clearInterval(a); clearInterval(b); clearInterval(c); };
  }, [refresh, loadZones]);

  return <Ctx.Provider value={{ health, zones, meta, policies, offline, loaded, error, refresh, upsert }}>{children}</Ctx.Provider>;
}
export const useData = () => useContext(Ctx);
export function pinnedPair(policies: Policy[]) {
  const pick = (s: Policy["status"]) => policies.find((p) => p.pinned && p.status === s) ?? policies.find((p) => p.status === s);
  return { paid: pick("paid"), cancelled: pick("cancelled") };
}
export const MODE_KEY = { live_30m: "modeLive", demo_60s: "modeDemo", replay_monsoon: "modeMonsoon", replay_dry: "modeDry" } as const;
