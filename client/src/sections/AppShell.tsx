import { Umbrella, ShieldCheck, TerminalSquare, Atom, ArrowLeft } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { Route } from "../lib/route";
import { useData } from "../lib/data";
import { LangSwitch, useT } from "../lib/i18n";
import { Logo } from "../components/Logo";
import { CoverJourney } from "./CoverJourney";
import { VerifyPanel } from "./VerifyPanel";
import { Inspector } from "./Inspector";
import { Vault } from "./Vault";
import { JudgeBar } from "./JudgeBar";
import { Telemetry } from "../components/Telemetry";

export function AppShell({ route }: { route: Route }) {
  const { t } = useT();
  const { health, offline, zones } = useData();
  const tabs = [
    { v: "cover", href: "#/app", label: t("navCover"), short: t("navCoverS"), icon: Umbrella },
    { v: "verify", href: "#/app/verify", label: t("navVerify"), short: t("navVerifyS"), icon: ShieldCheck },
    { v: "inspector", href: "#/app/inspector", label: t("navInspector"), short: t("navInspectorS"), icon: TerminalSquare },
    { v: "vault", href: "#/app/vault", label: t("navVault"), short: t("navVaultS"), icon: Atom },
  ] as const;

  return (
    <div className="pg-app">
      <aside className="pg-side">
        <a href="#/" className="pg-brand"><Logo /> <span>Payung</span></a>
        <nav aria-label={t("navApp")}>
          {tabs.map((x) => {
            const active = route.view === x.v;
            return (
              <a key={x.v} href={x.href} aria-current={active ? "page" : undefined} className={active ? "is-active" : undefined}>
                {active && (
                  <motion.span
                    layoutId="pg-nav-pill"
                    className="pg-nav-pill"
                    transition={{ type: "spring", stiffness: 520, damping: 42 }}
                    aria-hidden
                  />
                )}
                <x.icon size={18} />
                <span className="l-long">{x.label}</span>
                <span className="l-short">{x.short}</span>
                {x.v === "vault" && <em>{t("optional")}</em>}
              </a>
            );
          })}
        </nav>
        <div className="pg-side__b">
          <JudgeBar variant="side" />
          <LangSwitch />
          <a href="#/" className="pg-back"><ArrowLeft size={16} /> <span>{t("back")}</span></a>
        </div>
      </aside>
      <main className="pg-main">
        <Telemetry health={health} offline={offline} zones={zones.length} />
        <div className="pg-main__strip"><JudgeBar /></div>
        <div className="pg-main__in">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={route.view + (route.param ?? "")}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            >
              {route.view === "cover" && <CoverJourney />}
              {route.view === "verify" && <VerifyPanel id={route.param} />}
              {route.view === "inspector" && <Inspector />}
              {route.view === "vault" && <Vault />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
