import { ThermalPrinter, type ReceiptLine } from "./ThermalPrinter";
import type { Policy } from "../lib/api";
import { MODE_KEY } from "../lib/data";
import { fmtCkb, fmtIdr, fmtMm, fmtRange, fmtReplayHour, idrOf } from "../lib/format";
import { RECORDED, short, txUrl } from "../lib/recorded";
import { useT } from "../lib/i18n";
import type { ReactNode } from "react";

export function PolicyReceipt({ policy, action }: { policy: Policy; action?: ReactNode }) {
  const { t } = useT();
  const paid = policy.status === "paid";
  const rp = policy.reading?.replay;
  const cancelledPre = policy.status === "cancelled" && !!policy.preimage;
  const replayTag = policy.isReplay ? t(policy.mode === "replay_dry" ? "replayDryTag" : "replayMonsoonTag") : undefined;
  const lines: ReceiptLine[] = [
    { k: t("rcPolicy"), v: policy.id, mono: true },
    { k: t("rcWindow"), v: policy.isReplay ? t("rcReplay") : fmtRange(policy.windowStart, policy.windowEnd) },
    { k: t("rcRain"), v: fmtMm(policy.observedMm) + " / " + fmtMm(policy.thresholdMm) },
    ...(rp ? [{ k: t("rcWeatherFrom"), v: t("rcArchive") + " " + fmtReplayHour(rp.hourLocal) }] : []),
    { k: t("zPremium"), v: fmtCkb(policy.premiumCkb) },
    { k: t("rcHash"), v: short(policy.paymentHash), mono: true },
    { k: t("rcPreimage"), v: policy.preimage ? <>{short(policy.preimage)}{cancelledPre && <small className="pg-tp__note">{t("rcPreimageCancelled")}</small>}</> : t("rcNotRevealed"), mono: true },
    { k: t("rcLock"), v: policy.lockLatencyMs !== undefined ? policy.lockLatencyMs + " ms" : "—" },
    { k: t("rcSettle"), v: policy.settleLatencyMs !== undefined ? policy.settleLatencyMs + " ms" : paid ? "—" : t("rcNaCancelled") },
    { k: t("rcAnchor"), v: <a href={txUrl(policy.anchorTx)} target="_blank" rel="noreferrer">{short(policy.anchorTx)}</a>, mono: true },
  ];
  const footer = (
    <>
      {paid ? t("rcFootPaid") : t("rcFootDry")}
      {paid && <><br /><span className="pg-tp__idr">{t("idrNote")}</span></>}
      {replayTag && <><br /><b className="pg-tp__tag">{replayTag}</b></>}
    </>
  );
  return (
    <ThermalPrinter printKey={policy.id + policy.status} heading={t("rcHeading")} sub={policy.zoneName + " · " + t(MODE_KEY[policy.mode] ?? "modeLive")}
      lines={lines}
      total={paid ? { k: t("rcPaidTo"), v: fmtCkb(policy.payoutCkb) + " · " + fmtIdr(idrOf(policy.payoutCkb)) } : { k: t("rcReleased"), v: fmtCkb(policy.payoutCkb) }}
      stamp={paid ? { text: t("stampPaid"), tone: "ok" } : policy.status === "cancelled" ? { text: t("stampDry"), tone: "warn" } : { text: policy.status.toUpperCase(), tone: "info" }}
      barcodeSeed={policy.paymentHash} footer={footer}
      action={action} />
  );
}

export function RecordedReceipt({ action }: { action?: ReactNode }) {
  const { t } = useT();
  return (
    <ThermalPrinter printKey="recorded" heading={t("recHeading")} sub={t("recSub", { at: RECORDED.at })}
      lines={[
        { k: t("recNode"), v: "fnn " + RECORDED.fiberVersion },
        { k: t("recAmount"), v: "5 CKB" },
        { k: t("recFlow"), v: "Inflight → settle_invoice" },
        { k: t("rcHash"), v: short(RECORDED.settled.paymentHash), mono: true },
        { k: t("rcPreimage"), v: short(RECORDED.settled.preimage), mono: true },
        { k: t("recFunding"), v: <a href={txUrl(RECORDED.channelFundingTx)} target="_blank" rel="noreferrer">{short(RECORDED.channelFundingTx)}</a>, mono: true },
      ]}
      total={{ k: t("recStatus"), v: "Success · Paid" }} stamp={{ text: t("stampSettled"), tone: "ok" }}
      barcodeSeed={RECORDED.settled.paymentHash} footer={t("recFoot")} action={action} />
  );
}
