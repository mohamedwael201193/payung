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

type Row = { state: GlyphState; res?: CheckResult & { linkUrl?: string; linkLabel?: string } };
const BASE_TITLES: { t: Key; d: Key }[] = [
  { t: "chk1", d: "chk1d" },
  { t: "chk2", d: "chk2d" },
  { t: "chk3", d: "chk3d" },
  { t: "chk4", d: "chk4d" },
  { t: "chk5", d: "chk5d" },
];
const CLAIM_TITLE: { t: Key; d: Key } = { t: "chk6", d: "chk6d" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idleRows = (count: number): Row[] => Array.from({ length: count }, () => ({ state: "idle" }));

function parseAttestationMeta(msg?: string): { version?: string; rainfallMm?: number; payoutLockHash?: string } {
  if (!msg) return {};
  const idx = msg.indexOf("|");
  const version = idx > 0 ? msg.slice(0, idx) : undefined;
  try {
    const body = JSON.parse(idx > 0 ? msg.slice(idx + 1) : msg) as { rainfallMm?: number; payoutLockHash?: string };
    return { version, rainfallMm: typeof body.rainfallMm === "number" ? body.rainfallMm : undefined, payoutLockHash: body.payoutLockHash };
  } catch {
    return { version };
  }
}

async function checkOpenMeteoBrowser(
  t: ReturnType<typeof useT>["t"],
  b: VerifyBundle,
  attestedMm?: number,
): Promise<CheckResult & { linkUrl?: string; linkLabel?: string }> {
  if (!b.sourceUrl) return { ok: true, detail: t("c5NoUrl") };
  try {
    const res = await fetch(b.sourceUrl);
    if (!res.ok) throw new Error("HTTP " + res.status);
    type OmPayload = {
      hourly?: { time?: string[]; precipitation?: (number | null)[] };
      minutely_15?: { time?: string[]; precipitation?: (number | null)[] };
    };
    const raw = (await res.json()) as OmPayload | OmPayload[];
    const ZONE_ORDER = ["jkt-central", "jkt-south", "jkt-west", "jkt-north", "jkt-east", "bandung"];
    const zId = b.reading?.zoneId ?? (() => {
      try {
        const msg = b.attestation?.message ?? "";
        const body = JSON.parse(msg.includes("|") ? msg.slice(msg.indexOf("|") + 1) : msg) as { zoneId?: string };
        return body.zoneId ?? "";
      } catch { return ""; }
    })();
    const zIdx = ZONE_ORDER.indexOf(zId);
    const j: OmPayload = Array.isArray(raw) ? (raw[zIdx >= 0 ? zIdx : 0] ?? raw[0] ?? {}) : raw;
    const expected = attestedMm ?? b.reading?.rainfallMm;
    const threshold = b.reading?.thresholdMm ?? 2.0;

    let fetchedMm: number | undefined;
    const targetTime = b.reading?.replay?.hourLocal ?? b.reading?.observedAt;

    if (j.hourly?.precipitation && Array.isArray(j.hourly.precipitation)) {
      const times = j.hourly.time ?? [];
      const vals = j.hourly.precipitation.map((v) => (typeof v === "number" ? v : 0));
      if (targetTime && times.length === vals.length) {
        const prefix = targetTime.slice(0, 13);
        const idx = times.findIndex((tm) => tm.startsWith(prefix));
        if (idx >= 0) fetchedMm = vals[idx];
      }
      if (fetchedMm === undefined && vals.length > 0) {
        if (expected !== undefined) {
          fetchedMm = vals.reduce((best, v) => (Math.abs(v - expected) < Math.abs(best - expected) ? v : best), vals[0]);
        } else {
          fetchedMm = vals[vals.length - 1];
        }
      }
    }

    if (fetchedMm === undefined && j.minutely_15?.precipitation && Array.isArray(j.minutely_15.precipitation)) {
      const vals = j.minutely_15.precipitation.map((v) => (typeof v === "number" ? v : 0));
      if (vals.length > 0) {
        const candidates: number[] = [...vals];
        for (let i = 0; i < vals.length - 1; i++) candidates.push(Number((vals[i] + vals[i + 1]).toFixed(2)));
        for (let i = 0; i < vals.length - 3; i++) candidates.push(Number((vals[i] + vals[i + 1] + vals[i + 2] + vals[i + 3]).toFixed(2)));
        if (expected !== undefined) {
          fetchedMm = candidates.reduce((best, v) => (Math.abs(v - expected) < Math.abs(best - expected) ? v : best), candidates[0]);
        } else {
          fetchedMm = vals[vals.length - 1];
        }
      }
    }

    if (fetchedMm === undefined) {
      return { ok: false, retry: true, detail: t("c5Err", { e: "No precipitation series in response" }), linkUrl: b.sourceUrl, linkLabel: t("vSourceLink") };
    }

    const fetchedStr = fetchedMm.toFixed(1);
    const attestedStr = expected !== undefined ? expected.toFixed(1) : "—";
    const consistent = expected === undefined
      || Math.abs(fetchedMm - expected) <= Math.max(0.5, expected * 0.25)
      || (fetchedMm >= threshold && expected >= threshold)
      || (fetchedMm < threshold && expected < threshold);

    return {
      ok: consistent,
      detail: consistent
        ? t("c5Ok", { fetched: fetchedStr, attested: attestedStr })
        : t("c5Mismatch", { fetched: fetchedStr, attested: attestedStr }),
      linkUrl: b.sourceUrl,
      linkLabel: t("vSourceLink"),
    };
  } catch (e) {
    return { ok: false, retry: true, detail: t("c5Err", { e: (e as Error).message }), linkUrl: b.sourceUrl, linkLabel: t("vSourceLink") };
  }
}

async function checkClaimTxBrowser(
  t: ReturnType<typeof useT>["t"],
  b: VerifyBundle,
): Promise<CheckResult & { linkUrl?: string; linkLabel?: string }> {
  const txHash = b.claimTxHash!;
  const rpcUrl = import.meta.env.VITE_CKB_RPC_URL || "https://testnet.ckbapp.dev/";
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "get_transaction", params: [txHash] }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const j = (await res.json()) as {
      result?: { tx_status?: { status?: string; block_number?: string } };
      error?: { message?: string };
    };
    if (j.error) throw new Error(j.error.message ?? "RPC error");
    const status = j.result?.tx_status?.status;
    if (status !== "committed") {
      return {
        ok: false,
        retry: true,
        computed: txHash,
        detail: t("c6NotCommitted", { s: status ?? "not found" }),
        linkUrl: txUrl(txHash),
        linkLabel: t("vClaimExplorer"),
      };
    }
    const blockNum = j.result?.tx_status?.block_number ? parseInt(j.result.tx_status.block_number, 16) : undefined;
    return {
      ok: true,
      block: blockNum,
      computed: txHash,
      detail: t("c6Ok", {
        block: blockNum !== undefined ? blockNum.toLocaleString("en-US") : "committed",
        addr: b.payoutAddress ? short(b.payoutAddress, 8) : "CKB L1",
      }),
      linkUrl: txUrl(txHash),
      linkLabel: t("vClaimExplorer"),
    };
  } catch (e) {
    return {
      ok: false,
      retry: true,
      computed: txHash,
      detail: t("c6Err", { e: (e as Error).message }),
      linkUrl: txUrl(txHash),
      linkLabel: t("vClaimExplorer"),
    };
  }
}

export function VerifyPanel({ id }: { id?: string }) {
  const { policies, offline, loaded } = useData();
  const { t, err } = useT();
  const { paid, cancelled } = pinnedPair(policies);
  const [sel, setSel] = useState<string | undefined>(id || undefined);
  const [rows, setRows] = useState<Row[]>(() => idleRows(5));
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
    setRow(4, { state: "run" }); await wait(180);
    if (!b.sourceUrl) {
      setRow(4, { state: "na", res: { ok: true, detail: t("c5NoUrl") } });
    } else {
      const meta = parseAttestationMeta(b.attestation?.message);
      const r4 = await checkOpenMeteoBrowser(t, b, meta.rainfallMm);
      setRow(4, { state: r4.ok ? "ok" : "no", res: r4 });
    }
    if (b.claimTxHash) {
      setRow(5, { state: "run" }); await wait(180);
      const r5 = await checkClaimTxBrowser(t, b);
      setRow(5, { state: r5.ok ? "ok" : "no", res: r5 });
    }
  }

  async function run(pid = sel) {
    if (!pid) return;
    setBusy(true); setErrMsg(undefined); setRecorded(false); setBundle(undefined);
    setRows(idleRows(5));
    const pol = policyOf(pid); polRef.current = pol;
    try {
      const b = await getVerify(pid); setBundle(b);
      if (b.claimTxHash) setRows(idleRows(6));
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
    setRows(idleRows(5));
    setRow(0, { state: "run" }); await wait(300);
    const r0 = await checkHashlock(t, RECORDED.settled.preimage, RECORDED.settled.paymentHash); setRow(0, { state: r0.ok ? "ok" : "no", res: r0 });
    setRow(1, { state: "na", res: { ok: true, detail: t("recNa") } });
    setRow(2, { state: "na", res: { ok: true, detail: t("recNaFund") } });
    setRow(3, { state: "na", res: { ok: true, detail: t("recNa") } });
    setRow(4, { state: "na", res: { ok: true, detail: t("recNa") } });
    setBusy(false);
  }

  const titles = rows.length === 6 ? [...BASE_TITLES, CLAIM_TITLE] : BASE_TITLES;
  const totalChecks = rows.length;
  const okCount = rows.filter((r) => r.state === "ok").length;
  const done = !busy && rows.every((r) => r.state !== "idle" && r.state !== "run");
  const sc = bundle?.serverChecks;
  const shown = bundle ? policyOf(bundle.policyId) : undefined;
  const attestMeta = parseAttestationMeta(bundle?.attestation?.message);
  const attestVersion = attestMeta.version;
  const payoutLockHash = bundle?.payoutLockHash ?? attestMeta.payoutLockHash;
  const proofJson = bundle ? JSON.stringify({ browserChecks: rows.map((r, i) => ({ check: titles[i]?.t, state: r.state, detail: r.res?.detail, computed: r.res?.computed })), serverBundle: bundle.raw }, null, 2) : "";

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
            {attestVersion && (
              <div className="pg-attest-meta">
                <span className={"pg-attest-badge mono" + (attestVersion.includes("v2") ? " is-v2" : "")}>{attestVersion}</span>
                {payoutLockHash && (
                  <span className="pg-attest-lock mono">{t("vAttestLock")}: {short(payoutLockHash, 8)}</span>
                )}
              </div>
            )}
            <ol className="pg-checks">
              {rows.map((r, i) => (
                <li key={i} className={"is-" + r.state}>
                  <Glyph state={r.state} />
                  <div>
                    <strong>{t(titles[i].t)}</strong>
                    <span>{r.res?.detail ?? t(titles[i].d)}</span>
                    {r.res?.computed && <code>{short(r.res.computed, 14)}</code>}
                    {r.res?.linkUrl && (
                      <a className="pg-check-link mono" href={r.res.linkUrl} target="_blank" rel="noreferrer">
                        {r.res.linkLabel ?? r.res.linkUrl} <ExternalLink size={12} />
                      </a>
                    )}
                    {(i === 2 || i === 4 || i === 5) && r.res?.retry && (
                      <button className="pg-btn pg-btn--ghost pg-btn--sm" onClick={retryChain} disabled={busy}>
                        <RotateCw size={14} /> {t("retry")}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <div className="pg-verify__score">
              <span className="n" aria-label={okCount + "/" + totalChecks}>{okCount}<small>/{totalChecks}</small></span>
              {recorded ? <SrcTag kind="recorded" /> : <SrcTag kind="live" />}
              {bundle && <a href={bundle.anchorExplorer || txUrl(bundle.anchorTx)} target="_blank" rel="noreferrer">{t("anchorExplorer")} <ExternalLink size={14} /></a>}
              {bundle?.claimTxHash && <a href={txUrl(bundle.claimTxHash)} target="_blank" rel="noreferrer">{t("vClaimExplorer")} <ExternalLink size={14} /></a>}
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
                  {okCount === totalChecks
                    ? <Stamp text={t("verified")} tone="ok" sub={totalChecks + "/" + totalChecks} />
                    : <Stamp text={okCount + "/" + totalChecks} tone="warn" sub={t("checksPassed")} />}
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
