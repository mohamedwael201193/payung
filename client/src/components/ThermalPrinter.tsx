import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { Volume2, VolumeX, Scissors } from "lucide-react";
import { Barcode } from "./Barcode";
import { Stamp } from "./Stamp";
import { paperFeed, tear } from "../lib/sound";
import { useT } from "../lib/i18n";

export type ReceiptLine = { k: string; v: ReactNode; mono?: boolean };
type Props = {
  printKey: string; heading: string; sub?: string; lines: ReceiptLine[]; total?: { k: string; v: string };
  stamp?: { text: string; tone: "ok" | "warn" | "bad" | "info" }; barcodeSeed?: string; footer?: ReactNode; action?: ReactNode;
};

/** Thermal receipt printer: device body with slot + LED, stepped paper feed, serrated tear edge. */
export function ThermalPrinter({ printKey, heading, sub, lines, total, stamp, barcodeSeed, footer, action }: Props) {
  const still = useReducedMotion();
  const { t } = useT();
  const [sound, setSound] = useState(false);
  const [torn, setTorn] = useState(false);
  const [feeding, setFeeding] = useState(!still);
  const soundRef = useRef(sound); soundRef.current = sound;

  useEffect(() => {
    setTorn(false);
    if (still) { setFeeding(false); return; }
    setFeeding(true);
    if (soundRef.current) paperFeed(1500);
    const t = setTimeout(() => setFeeding(false), 1700);
    return () => clearTimeout(t);
  }, [printKey, still]);

  const steps = ["-100%", "-86%", "-86%", "-70%", "-70%", "-52%", "-52%", "-34%", "-34%", "-16%", "-16%", "0%"];
  return (
    <div className="pg-tp" data-feeding={feeding ? "yes" : "no"}>
      <div className="pg-tp__body" aria-hidden>
        <div className="pg-tp__head">
          <span className="pg-tp__brand">PAYUNG · TP-58</span>
          <span className={"pg-tp__led" + (feeding ? " is-on" : "")} />
        </div>
        <div className="pg-tp__slot" />
      </div>
      <div className="pg-tp__clip">
        <AnimatePresence mode="wait">
          {!torn && (
            <motion.div key={printKey} className="pg-tp__paper"
              initial={still ? false : { y: "-100%" }} animate={{ y: still ? "0%" : steps }}
              exit={still ? { opacity: 0 } : { y: 40, x: 60, rotate: 9, opacity: 0, transition: { duration: 0.45, ease: [0.4, 0, 1, 1] } }}
              transition={{ duration: 1.6, ease: "linear" }}>
              <p className="pg-tp__h">{heading}</p>
              {sub && <p className="pg-tp__sub">{sub}</p>}
              <div className="pg-tp__rule" />
              <dl>
                {lines.map((l) => (
                  <div key={l.k}><dt>{l.k}</dt><dd className={l.mono ? "mono" : ""}>{l.v}</dd></div>
                ))}
              </dl>
              {total && (<><div className="pg-tp__rule" /><div className="pg-tp__total"><span>{total.k}</span><span>{total.v}</span></div></>)}
              {stamp && <div className="pg-tp__stamp"><Stamp text={stamp.text} tone={stamp.tone} /></div>}
              <Barcode seed={barcodeSeed} />
              {footer && <p className="pg-tp__foot">{footer}</p>}
              <div className="pg-tp__tear" aria-hidden />
            </motion.div>
          )}
        </AnimatePresence>
        {torn && <p className="pg-tp__torn">{t("tpTorn")}</p>}
      </div>
      <div className="pg-tp__actions">
        <button className="pg-btn pg-btn--ghost" onClick={() => { if (torn) { setTorn(false); if (sound) paperFeed(1500); } else { setTorn(true); if (sound) tear(); } }}>
          <Scissors size={16} /> {torn ? t("tpAgain") : t("tpTear")}
        </button>
        <button className="pg-btn pg-btn--icon" aria-pressed={sound} aria-label={sound ? t("tpMute") : t("tpUnmute")} onClick={() => setSound((s) => !s)}>
          {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
        {action}
      </div>
    </div>
  );
}
