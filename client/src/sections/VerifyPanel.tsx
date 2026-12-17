import { useEffect, useRef, useState } from "react";
import { Play, ExternalLink, RotateCw } from "lucide-react";
import { useData, pinnedPair } from "../lib/data";
import { getVerify, type Policy, type VerifyBundle } from "../lib/api";
import { checkAnchor, checkHashlock, checkMerkle, checkOracle, type CheckResult } from "../lib/crypto";
import { Glyph, type GlyphState } from "../components/Glyph";
import { SrcTag } from "../components/Brackets";
import { Stamp } from "../components/Stamp";
import { PolicyReceipt } from "../components/Receipt";
import { HairlineMerkleFigure } from "../components/hairline/HairlineMerkleFigure";
import { RECORDED, short, txUrl } from "../lib/recorded";
import { useT, type Key } from "../lib/i18n";

type Row = { state: GlyphState; res?: CheckResult };
const TITLES: { t: Key; d: Key }[] = [
  { t: "chk1", d: "chk1d" }, { t: "chk2", d: "chk2d" }, { t: "chk3", d: "chk3d" }, { t: "chk4", d: "chk4d" },
];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idle = (): Row[] => TITLES.map(() => ({ state: "idle" }));

export function VerifyPanel({ id }: { id?: string }) {
  const { policies, offline, loaded } = useData();
  const { t, err } = useT();
  const { paid, cancelled } = pinnedPair(policies);
  const [sel, setSel] = useState<string | undefined>(id || undefined);
  const [rows, setRows] = useState<Row[]>(idle);
  const [bundle, setBundle] = useState<VerifyBundle>();
  const [errMsg, setErrMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const autoRan = useRef<string | undefined>(undefined);
  const polRef = useRef<Policy | undefined>(undefined);

  const setRow = (i: number, r: Row) => setRows((rs) => rs.map((x, j) => (j === i ? r : x)));
  const policyOf = (pid: string) => policies.find((p) => p.id === pid);

  // deep link (#/app/verify/:id) or the pinned paid policy: run once automatically, after the policy list is known
  useEffect(() => {
    const target = id || paid?.id;
    if (target && loaded && autoRan.current !== target) { autoRan.current = target; setSel(target); run(target); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, paid?.id, loaded]);

  async function checkChain(b: VerifyBundle, pol?: Policy) {
    setRow(2, { state: "run" });
    const r2 = await checkAnchor(t, { txHash: b.anchorTx, root: b.root, oraclePubkey: b.attestation?.oraclePubkey, outputIndex: b.anchorOutputIndex, lockedAt: b.lockedAt ?? pol?.lockedAt ?? pol?.createdAt });
    setRow(2, { state: r2.ok ? "ok" : "no", res: r2 });
    setRow(3, { state: "run" }); await wait(220);
    if (!b.attestation) setRow(3, { state: "na", res: { ok: true, detail: t("c4Open") } });
    else {
      const r3 = await checkOracle(t, { message: b.attestation.message, signature: b.attestation.signature, pubkey: b.attestation.oraclePubkey, anchorPubkey: r2.oraclePubkey, policyId: b.policyId, paymentHash: b.paymentHash, outcome: pol?.outcome });
      setRow(3, { state: r3.ok ? "ok" : "no", res: r2.oraclePubkey || !r3.ok ? r3 : { ...r3, detail: r3.detail + " " + t("c4NoChainKey") } });
    }
  }

  async function run(pid = sel) {
    if (!pid) return;
    setBusy(true); setErrMsg(undefined); setRecorded(false); setBundle(undefined);
    setRows(idle());
    const pol = policyOf(pid); polRef.current = pol;
    try {
      const b = await getVerify(pid); setBundle(b);
      setRow(0, { state: "run" }); await wait(220);
      const r0 = await checkHashlock(t, b.preimage, b.paymentHash);
      if (!b.preimage && b.status === "active") setRow(0, { state: "na", res: { ok: true, detail: t("c1Open") } });
      else setRow(0, { state: r0.ok ? "ok" : "no", res: r0.ok && b.status === "cancelled" ? { ...r0, detail: r0.detail + " " + t("c1Cancelled") } : r0 });
      setRow(1, { state: "run" }); await wait(220);
      const r1 = checkMerkle(t, b.paymentHash, b.proof, b.root, b.leaf); setRow(1, { state: r1.ok ? "ok" : "no", res: r1 });
      await checkChain(b, pol);
    } catch (e) { setErrMsg(err(e)); }
    setBusy(false);
  }

  async function retryChain() {
    if (!bundle) return;
    setBusy(true);
    try { await checkChain(bundle, polRef.current); } catch (e) { setErrMsg(err(e)); }
    setBusy(false);
  }

  async function runRecorded() {
    setBusy(true); setErrMsg(undefined); setRecorded(true); setBundle(undefined);
    setRows(idle());
    setRow(0, { state: "run" }); await wait(300);
    const r0 = await checkHashlock(t, RECORDED.settled.preimage, RECORDED.settled.paymentHash); setRow(0, { state: r0.ok ? "ok" : "no", res: r0 });
    setRow(1, { state: "na", res: { ok: true, detail: t("recNa") } });
    setRow(2, { state: "na", res: { ok: true, detail: t("recNaFund") } });
    setRow(3, { state: "na", res: { ok: true, detail: t("recNa") } });
    setBusy(false);
  }

  const okCount = rows.filter((r) => r.state === "ok").length;
  const done = !busy && rows.every((r) => r.state !== "idle" && r.state !== "run");
  const sc = bundle?.serverChecks;
  const shown = bundle ? policyOf(bundle.policyId) : undefined;
  const proofJson = bundle ? JSON.stringify({ browserChecks: rows.map((r, i) => ({ check: TITLES[i].t, state: r.state, detail: r.res?.detail, computed: r.res?.computed })), serverBundle: bundle.raw }, null, 2) : "";

  return (
    <div className="pg-verify">
      <section className="pg-card">
        <header className="pg-card__h"><h2>{t("vTitle")}</h2><p>{t("vSub")}</p></header>
        <div className="pg-verify__pick">
          {paid && <button className={"pg-chip pg-chip--ok" + (sel === paid.id ? " is-sel" : "")} disabled={busy} onClick={() => { setSel(paid.id); run(paid.id); }}>{t("status_paid")} · {paid.id}</button>}
          {cancelled && <button className={"pg-chip pg-chip--warn" + (sel === cancelled.id ? " is-sel" : "")} disabled={busy} onClick={() => { setSel(cancelled.id); run(cancelled.id); }}>{t("status_cancelled")} · {cancelled.id}</button>}
          <select value={sel ?? ""} onChange={(e) => { const v = e.target.value; setSel(v); if (v) run(v); }} aria-label={t("fPolicy")}>
            <option value="" disabled>{t("anyPolicy")}</option>
            {policies.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.zoneName} · {t(("status_" + p.status) as Key)}</option>)}
          </select>
          <button className="pg-btn pg-btn--primary" disabled={!sel || busy} onClick={() => run()}><Play size={16} /> {t("runChecks")}</button>
        </div>
        {offline && <p className="pg-note">{t("vOffline")} <button className="pg-link" onClick={runRecorded} disabled={busy}>{t("vRecordedBtn")}</button></p>}
        {errMsg && <p className="pg-warn">{t("vLoadErr", { e: errMsg })}</p>}
        <HairlineMerkleFigure passed={okCount} proofLen={bundle?.proof.length ?? 6} block={rows[2]?.res?.block} />
        <div className="pg-verify__grid">
          <div>
            <ol className="pg-checks">
              {rows.map((r, i) => (
                <li key={i} className={"is-" + r.state}>
                  <Glyph state={r.state} />
                  <div>
                    <strong>{t(TITLES[i].t)}</strong>
                    <span>{r.res?.detail ?? t(TITLES[i].d)}</span>
                    {r.res?.computed && <code>{short(r.res.computed, 14)}</code>}
                    {i === 2 && r.res?.retry && <button className="pg-btn pg-btn--ghost pg-btn--sm" onClick={retryChain} disabled={busy}><RotateCw size={14} /> {t("retry")}</button>}
                  </div>
                </li>
              ))}
            </ol>
            <div className="pg-verify__score">
              <span className="n" aria-label={okCount + "/4"}>{okCount}<small>/4</small></span>
              {recorded ? <SrcTag kind="recorded" /> : <SrcTag kind="live" />}
              {bundle && <a href={bundle.anchorExplorer || txUrl(bundle.anchorTx)} target="_blank" rel="noreferrer">{t("anchorExplorer")} <ExternalLink size={14} /></a>}
              {sc && <span className="pg-verify__fiber">{t("fiberSays")} <b>{sc.fiberHubInvoiceStatus ?? "—"}</b> · {t("fiberInsurer")} <b>{sc.fiberInsurerPaymentStatus ?? "—"}</b></span>}
            </div>
            {bundle && (
              <details className="pg-drawer">
                <summary>{t("rawProof")}</summary>
                <pre>{proofJson}</pre>
              </details>
            )}
          </div>
          {(shown || done) && (
            <div className="pg-verify__rcpt">
              {done && !recorded && (
                <div className="pg-verify__stamp">
                  {okCount === 4 ? <Stamp text={t("verified")} tone="ok" sub="4/4" /> : <Stamp text={okCount + "/4"} tone="warn" sub={t("checksPassed")} />}
                </div>
              )}
              {shown && <PolicyReceipt policy={shown} />}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
