// Real artefacts recorded on CKB testnet on 18 Dec 2026 (03:29-03:36 WIB) by our own fnn v0.11.0-rc2 nodes.
// Shown only with a "Recorded" tag. Every hash is checkable on the public explorer.
export const EXPLORER = "https://testnet.explorer.nervos.org";
export const txUrl = (h: string) => EXPLORER + "/transaction/" + h;
export const RECORDED = {
  at: "18 Dec 2026, 03:36 WIB",
  fiberVersion: "v0.11.0-rc2",
  channelFundingTx: "0x043f1111c3692cccd38dc147ff04845ee5bd5bf3620e2a9b8bad9fc2083cc848",
  oracleAnchorTx: "0x786a79351c25f8efc0df043b11a46dab638fdba757c7497d27d2c5229b452115",
  oracleEpoch: 1,
  oracleLeaves: 64,
  settled: {
    paymentHash: "0x1400e98c0393440f1ad3c02ea9d2b4d97fda397708ecde62f04a1753e06decd7",
    preimage: "0xaea431c5771f396ded6b3e39da036db4492873f78d5ba6921b8ebbead6f3718a",
  },
  cancelled: { paymentHash: "0x64f350bdcdd241383cbc39ab332e061ef96bb3d3cf58d15c0863e2665db34ffa" },
  sphincs: {
    codeHash: "0x147ecbb5c5127d982ee1362d2c2bb4267803da2eb006d150e88af6caaa0a7eaf",
    sweepTx: "0x6c6496c919435bbd36757ee270be89b3e2ab55863a2dfa83c1e4110dda186dba",
    closeTx: "0x39a988e94b2d4220f7a548967e891649e7ceb17fef5aaf6f8908949b680c3096",
    closeBlock: 23420452,
  },
};
export const short = (h?: string, n = 6) => (!h ? "—" : h.length <= n * 2 + 3 ? h : h.slice(0, n + 2) + "…" + h.slice(-n));
