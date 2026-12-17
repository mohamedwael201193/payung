import { useEffect, useState } from "react";
import { Atom, ExternalLink } from "lucide-react";
import { getVault, sweepToVault, type Sweep, type VaultInfo } from "../lib/api";
import { useData } from "../lib/data";
import { RECORDED, short, txUrl } from "../lib/recorded";
import { SrcTag } from "../components/Brackets";
import { ActionTheatre } from "../components/ActionTheatre";
import { fmtCkb } from "../lib/format";
import { SeamlessArt } from "../components/hairline/SeamlessArt";
import { useT } from "../lib/i18n";

const MIN_CELL = 73;

export function Vault() {
  const { policies, health } = useData();
  const { t, err } = useT();
  const paid = policies.filter((p) => p.status === "paid");
  const [pid, setPid] = useState<string>("");
  const [amount, setAmount] = useState(100);
  const [info, setInfo] = useState<VaultInfo>();
  const [res, setRes] = useState<Sweep>();
  const [a, setA] = useState<{ startedAt: number; done: boolean; error?: string }>();
  useEffect(() => { getVault().then(setInfo).catch(() => {}); }, []);
  async function sweep() {
    setRes(undefined); setA({ startedAt: Date.now(), done: false });
    try { const r = await sweepToVault(amount, pid || undefined); setRes(r); setA((x) => x && { ...x, done: true }); getVault().then(setInfo).catch(() => {}); }
    catch (e) { setA((x) => x && { ...x, error: err(e) }); getVault().then(setInfo).catch(() => {}); }
  }
  const close = info?.channelCloseProof ?? health?.pqcChannelCloseProof;
  const code = info?.lockCodeHash ?? health?.pqcVault?.lockCodeHash ?? RECORDED.sphincs.codeHash;
  const remaining = info?.remainingCkb;
  const max = Math.max(MIN_CELL, Math.min(300, remaining ?? 300));
  const capped = remaining !== undefined && remaining < MIN_CELL;
  return (
    <div className="pg-vault">
      <section className="pg-card">
        <div className="pg-card__hero-h">
          <header className="pg-card__h"><p className="pg-eyebrow">{t("optional")}</p><h2>{t("vaH")}</h2>
            <p>{t("vaP1")}</p>
            <p className="pg-small">{t("vaRent", { min: MIN_CELL })}</p></header>
          <SeamlessArt src="/art/pqc-quantum-vault.webp" alt="Post-quantum NIST SLH-DSA hash-tree vault" coord="SLH-DSA-SHA2-128S" size="sm" className="pg-vault-art" />
        </div>
        {info?.capCkb !== undefined && (
          <dl className="pg-cap" aria-label={t("vaCapH")}>
            <div><dt>{t("vaCap")}</dt><dd>{fmtCkb(info.capCkb)}</dd></div>
            <div><dt>{t("vaSwept")}</dt><dd>{fmtCkb(info.sweptCkb)}</dd></div>
            <div><dt>{t("vaRemaining")}</dt><dd>{fmtCkb(info.remainingCkb)}</dd></div>
            <div><dt>{t("vaReserve")}</dt><dd>{fmtCkb(info.reserveFloorCkb)}{info.hotWalletCkb != null ? " · " + t("vaHot", { c: fmtCkb(info.hotWalletCkb) }) : ""}</dd></div>
          </dl>
        )}
        <div className="pg-vault__row">
          <select value={pid} onChange={(e) => setPid(e.target.value)} aria-label={t("vaPolicySel")}>
            <option value="">{t("vaNoPolicy")}</option>
            {paid.map((p) => <option key={p.id} value={p.id}>{p.id} · {fmtCkb(p.payoutCkb)}</option>)}
          </select>
          <label className="pg-amt"><input type="number" min={MIN_CELL} max={max} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label={t("vaAmount")} /> CKB</label>
          <button className="pg-btn pg-btn--primary" onClick={sweep} disabled={capped || (!!a && !a.done && !a.error)}><Atom size={18} /> {t("vaSweep")}</button>
        </div>
        {capped && <p className="pg-warn">{t("err_VAULT_CAP_REACHED")}</p>}
        <ActionTheatre running={!!a && !a.done && !a.error} done={!!a?.done} error={a?.error} startedAt={a?.startedAt}
          stages={[{ label: t("vaS1"), detail: t("vaS1d", { h: short(code, 4) }) }, { label: t("vaS2"), detail: "CKB testnet" }, { label: t("vaS3"), detail: "" }]} />
        {res && (
          <div className="pg-vault__ok">
            <SrcTag kind="live" />
            <p>{t("vaMoved", { a: fmtCkb(res.amountCkb), p: res.parameterSet })}</p>
            <a href={res.explorerUrl || txUrl(res.txHash)} target="_blank" rel="noreferrer"><span className="mono">{short(res.txHash, 10)}</span> <ExternalLink size={14} /></a>
            <p className="pg-small">{res.proofNote}</p>
          </div>
        )}
        {info && info.sweeps.length > 0 && (
          <div className="pg-sweeps">
            <p className="pg-trace__t">{t("vaEarlier")}</p>
            <ul>{info.sweeps.slice(0, 5).map((s) => <li key={s.txHash}><a href={s.explorerUrl || txUrl(s.txHash)} target="_blank" rel="noreferrer" className="mono">{short(s.txHash, 8)}</a><span>{fmtCkb(s.amountCkb)}</span></li>)}</ul>
          </div>
        )}
        {info && <p className="pg-small">{t("vaAddr")} <span className="mono">{short(info.address, 10)}</span> · {t("vaArgs")} <span className="mono">{short(info.lockArgs, 6)}</span></p>}
      </section>
      <section className="pg-card pg-card--quiet">
        <header className="pg-card__h"><h2>{t("vaCloseH")}</h2><SrcTag kind="recorded" /></header>
        <p>{t("vaCloseP", { b: RECORDED.sphincs.closeBlock.toLocaleString("en-US") })}</p>
        <a className="pg-btn pg-btn--ghost" href={close?.explorerUrl ?? txUrl(RECORDED.sphincs.closeTx)} target="_blank" rel="noreferrer">{t("vaCloseTx")} {short(close?.txHash ?? RECORDED.sphincs.closeTx, 6)} <ExternalLink size={14} /></a>
        <p className="pg-small">{t("vaCloseNote")}</p>
      </section>
    </div>
  );
}
