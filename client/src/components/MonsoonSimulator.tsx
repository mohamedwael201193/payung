import { useState } from "react";
import { CloudRain, Sun, ShieldAlert, ArrowRight } from "lucide-react";
import { HairlineRainGauge, type SimScenario } from "./hairline/HairlineRainGauge";
import { SeamlessArt } from "./hairline/SeamlessArt";
import { PolicyReceipt, RecordedReceipt } from "./Receipt";
import { SrcTag } from "./Brackets";
import type { Policy } from "../lib/api";
import { useT } from "../lib/i18n";

interface MonsoonSimulatorProps {
  paid?: Policy;
  scenario?: SimScenario;
  onScenarioChange?: (s: SimScenario) => void;
}

export function MonsoonSimulator({ paid, scenario: controlled, onScenarioChange }: MonsoonSimulatorProps) {
  const { t } = useT();
  const [internal, setInternal] = useState<SimScenario>("monsoon");
  const scenario = controlled ?? internal;
  const setScenario = (next: SimScenario) => {
    setInternal(next);
    onScenarioChange?.(next);
  };

  const presets: { id: SimScenario; label: string; sub: string; icon: typeof CloudRain; tone: string }[] = [
    { id: "monsoon", label: "Monsoon 14.2 mm", sub: "Paid <1s", icon: CloudRain, tone: "ok" },
    { id: "dry", label: "Dry 0.4 mm", sub: "Cancelled · 0 CKB", icon: Sun, tone: "dry" },
    { id: "refusal", label: "Already Raining", sub: "409 Refused", icon: ShieldAlert, tone: "bad" },
  ];

  const statusNote =
    scenario === "monsoon"
      ? "Oracle reveals preimage s -> Fiber HTLC unlocks 65 CKB (≈ Rp 42.250) to rider in <1s."
      : scenario === "dry"
      ? "Rain stays below 2.0 mm -> Hub calls cancel_invoice() and 65 CKB returns to insurer."
      : "Zone is already above 2.0 mm -> Server returns HTTP 409 before any hold invoice is created.";

  return (
    <div className="pg-sim" aria-label="Interactive 5-second rain-to-payout simulator">
      <div className="pg-sim__bar">
        <div className="pg-sim__dots" aria-hidden><i /><i /><i /></div>
        <span className="pg-sim__title mono">PAYUNG // INTERACTIVE HOLD-LOCK SIMULATOR</span>
        <div className="pg-sim__tag">
          {paid ? (paid.isReplay ? <SrcTag kind="replay" label={t(paid.mode === "replay_dry" ? "replayDryTag" : "replayMonsoonTag")} /> : <SrcTag kind="live" />) : <SrcTag kind="recorded" />}
        </div>
      </div>

      <div className="pg-sim__tabs" role="tablist" aria-label="Simulation scenarios">
        {presets.map((p) => {
          const Icon = p.icon;
          const active = scenario === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={"pg-sim__tab is-" + p.tone + (active ? " is-active" : "")}
              onClick={() => setScenario(p.id)}
            >
              <Icon size={16} aria-hidden />
              <span className="pg-sim__tab-t">
                <strong>{p.label}</strong>
                <small>{p.sub}</small>
              </span>
            </button>
          );
        })}
      </div>

      <div className="pg-sim__body">
        <div className="pg-sim__left">
          <HairlineRainGauge scenario={scenario} />
          <div className={"pg-sim__callout is-" + scenario}>
            <span className="mono">{scenario === "monsoon" ? "SETTLE_INVOICE" : scenario === "dry" ? "CANCEL_INVOICE" : "HTTP 409 CONFLICT"}</span>
            <p>{statusNote}</p>
            <a className="pg-sim__go" href="#/app">Run live on Fiber testnet <ArrowRight size={14} /></a>
          </div>
        </div>

        <div className="pg-sim__right">
          <SeamlessArt
            src="/art/hero-payung-monsoon.webp"
            alt="Monsoon optical glass umbrella representing Payung's Fiber hold-invoice canopy"
            coord="CANOPY // HTLC-65"
            size="sm"
          />
          <div className="pg-sim__rcpt">
            {paid ? <PolicyReceipt policy={paid} /> : <RecordedReceipt />}
          </div>
        </div>
      </div>
    </div>
  );
}
