import { useEffect, useRef, useState } from "react";
export type Route = { view: "landing" | "cover" | "verify" | "inspector" | "vault"; param?: string };
/** In-page anchors on the landing view: "#how", "#zones", "#proof", "#truth". App routes always start with "#/". */
export const ANCHORS = ["how", "zones", "proof", "truth"] as const;
export function parse(h = location.hash): Route {
  const p = h.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (p[0] !== "app") return { view: "landing" };
  const v = p[1];
  if (v === "verify" || v === "inspector" || v === "vault") return { view: v, param: p[2] ? decodeURIComponent(p[2]) : undefined };
  return { view: "cover" };
}
export const anchorOf = (h = location.hash): string | undefined => { const id = h.replace(/^#/, ""); return (ANCHORS as readonly string[]).includes(id) ? id : undefined; };
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export function scrollToId(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
  return true;
}
/** Click handler for in-page nav links: always scrolls, even when the hash is already current. */
export function onAnchorClick(e: { preventDefault: () => void }, id: string) {
  e.preventDefault();
  if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
  scrollToId(id);
}
export function useRoute() {
  const [r, setR] = useState<Route>(() => parse());
  const prev = useRef(r);
  useEffect(() => {
    const f = () => {
      const n = parse();
      const changed = n.view !== prev.current.view || n.param !== prev.current.param;
      const a = anchorOf();
      if (changed) { prev.current = n; setR(n); }
      if (a) { if (changed) setTimeout(() => scrollToId(a), 60); else scrollToId(a); }
      else if (changed) window.scrollTo({ top: 0 });
    };
    addEventListener("hashchange", f);
    addEventListener("popstate", f);
    const a0 = anchorOf();
    if (a0) setTimeout(() => scrollToId(a0), 400);
    return () => { removeEventListener("hashchange", f); removeEventListener("popstate", f); };
  }, []);
  return r;
}
export const go = (path: string) => { location.hash = path; };
