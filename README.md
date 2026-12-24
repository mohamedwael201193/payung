<p align="center">
  <a href="https://payung-one.vercel.app"><img src="docs/readme/banner.svg" alt="Payung: parametric rain payouts locked before the first drop, settled on Nervos Fiber over CKB testnet." width="100%"></a>
</p>

<p align="center">
  <a href="https://payung-one.vercel.app"><img src="https://img.shields.io/badge/Live_App-payung--one.vercel.app-2563EB?style=for-the-badge&labelColor=092056" alt="Live app"></a>
  <a href="https://youtu.be/5xK6Edp8-M0"><img src="https://img.shields.io/badge/Demo_Video-Watch_on_YouTube-DC2626?style=for-the-badge&labelColor=092056&logo=youtube&logoColor=white" alt="Demo video on YouTube"></a>
  <a href="https://payung-backend-mezx.onrender.com/api/health"><img src="https://img.shields.io/badge/Backend-Render_Starter_24%2F7-2563EB?style=for-the-badge&labelColor=092056" alt="Backend on Render Starter, 24/7"></a>
  <a href="https://payung-one.vercel.app/#/app/inspector"><img src="https://img.shields.io/badge/Fiber-fnn_v0.11.0--rc2-1D4ED8?style=for-the-badge&labelColor=092056" alt="Fiber fnn v0.11.0-rc2"></a>
  <a href="#proof-table--evidence"><img src="https://img.shields.io/badge/Tests-90%2F90_passing-059669?style=for-the-badge&labelColor=092056" alt="90 of 90 tests passing"></a>
  <a href="#5--six-checks-anyone-can-run"><img src="https://img.shields.io/badge/CLI_Verifier-6%2F6_checks-059669?style=for-the-badge&labelColor=092056" alt="CLI verifier 6 of 6 checks"></a>
  <img src="https://img.shields.io/badge/License-MIT-475569?style=for-the-badge&labelColor=092056" alt="MIT license">
</p>

<h3 align="center">Rain cover for Jakarta delivery riders that pays itself when the rain comes.<br>The 65 CKB payout is locked in a Fiber hold invoice before the rider pays, and anyone can re-check it.</h3>

<p align="center">
  <b><a href="https://youtu.be/5xK6Edp8-M0">▶ Watch the demo video</a></b> &nbsp;·&nbsp;
  <b><a href="https://payung-one.vercel.app/#/app">Try the cover flow</a></b> &nbsp;·&nbsp;
  <b><a href="https://payung-one.vercel.app/#/app/verify/PYG-0C3BED9D">Verify PYG-0C3BED9D (6/6)</a></b> &nbsp;·&nbsp;
  <b><a href="https://payung-one.vercel.app/#/app/inspector">Fiber inspector</a></b> &nbsp;·&nbsp;
  <b><a href="#flagship-live-run--adversarial-refusal">Live run</a></b> &nbsp;·&nbsp;
  <b><a href="#run-it-yourself">Run it yourself</a></b>
</p>

> [!IMPORTANT]
> **Everything runs on CKB testnet with testnet CKB. No real money moves.** The rider balance is a custodial sub-account on our hub node (fnn node A), and the server pays the demo premium from it, so a rider can try Payung without a wallet. When it rains, the insurer node settles the 65 CKB hold invoice to the hub over the Fiber channel (about 29 ms). The optional **Claim 65 CKB** step is a separate CKB L1 transaction that pays 65 CKB from the hub's testnet hot wallet to the rider's `ckt1...` address. Archive replays use real archived Open-Meteo weather (1 Jan 2020 monsoon, 15 Aug 2023 dry day) with real Fiber settlement; live 30-minute and 60-second windows use live weather.

> [!TIP]
> Re-check a paid and claimed policy yourself, with no wallet and no trust in our server. It queries the public CKB testnet RPC and Open-Meteo directly:
> ```bash
> node scripts/reverify.mjs PYG-0C3BED9D
> ```

---

### Contents

**See it** &nbsp; [How it works](#how-it-works) · [Tour of the product](#tour-of-the-product) · [Flagship live run & refusal](#flagship-live-run--adversarial-refusal) · [Proof table](#proof-table--evidence)<br>
**Trust it** &nbsp; [Trust & security model](#trust--security-model) · [What is real, what is test](#what-is-real-what-is-test) · [Not proven live](#not-proven-live) · [Not done yet](#not-done-yet)<br>
**Use it** &nbsp; [API & CLI reference](#api--cli-reference) · [Run it yourself](#run-it-yourself) · [Architecture](#architecture) · [Judging criteria map](#judging-criteria-map) · [Roadmap](#roadmap)

---

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor Rider
    participant Hub as Payung Hub (Node A)
    participant Ins as Insurer (Node B)
    participant WX as Open-Meteo Oracle
    participant L1 as CKB Testnet L1

    Rider->>Hub: POST /api/policies (zone, window, optional ckt1 payout address)
    Hub->>WX: forecast / archive reading for the zone
    WX-->>Hub: rainfall + chance of rain next hour
    alt zone already at or above 2.0 mm
        Hub-->>Rider: HTTP 409 ZONE_ALREADY_RAINING (no policy, no payment)
    else zone is dry
        Hub->>L1: read PYG1 anchor cell (64-leaf Merkle root, epoch 1)
        Hub->>Hub: new_invoice (hold invoice, 65 CKB, pre-committed payment hash)
        Ins->>Hub: pay hold invoice, HTLC stays in flight
        Note over Hub,Ins: The payout is locked before the rider pays the premium
        Hub->>Ins: rider sub-account pays premium (5-28 CKB) over the same channel
        Hub-->>Rider: policy ACTIVE, receipt with payment hash
        Hub->>WX: evaluate window (at close, or early at 2.0 mm cumulative)
        alt rain at or above 2.0 mm
            Hub->>Ins: settle_invoice(preimage)
            Ins-->>Hub: 65 CKB settled to rider sub-account (~29 ms)
            opt rider claims on L1
                Rider->>Hub: POST /api/policies/:id/claim (ckt1 address)
                Hub->>L1: 65 CKB from hub hot wallet to rider lock
            end
        else dry
            Hub->>Ins: cancel_invoice, insurer collateral released
        end
        Hub->>Hub: sign PAYUNG-ATTEST-v2 (Ed25519, binds payoutLockHash)
    end
```

<sub>Payment hashes come from a 64-slot epoch whose Merkle root and oracle key were anchored on CKB L1 before any policy was sold, so the preimage that settles a payout was fixed in advance.</sub>

---

## Tour of the product

<sub>All screenshots were captured from the live deployment at <a href="https://payung-one.vercel.app">payung-one.vercel.app</a> on 18 Dec 2026, at 1440 px desktop and 390 px mobile viewports, with no browser chrome.</sub>

### 1 · The promise: the payout is locked before the first drop

<table>
<tr>
<td width="72%"><img src="docs/readme/landing-1440.png" alt="Payung landing hero: Your rain payout is locked before the first drop, with a live hold-invoice preview showing monsoon, dry and already-raining outcomes."></td>
<td width="28%" valign="top"><img src="docs/readme/home-390.png" alt="Payung landing hero on a 390 px mobile viewport."><br><sub>390 px mobile</sub></td>
</tr>
</table>

The landing page states the product in one line and shows a live hold-invoice preview with the three outcomes a rider can get: monsoon (paid over Fiber), dry (cancelled, 0 CKB moved) and already raining (HTTP 409 refused). The page is bilingual (English / Indonesian). On the 390 px viewport the preview card inside the hero is wider than the screen and its right edge is cut off; the app screens themselves fit 390 px without horizontal overflow.

### 2 · How the lock works, and the rainfall curve

<table>
<tr>
<td width="50%"><img src="docs/readme/blueprint-1440.png" alt="FIG. 03 Jakarta monsoon payout curve with a draggable rainfall slider at 14.2 mm, showing a 7 CKB replay premium and a 65 CKB locked payout."></td>
<td width="50%"><img src="docs/readme/verify-6of6-1440.png" alt="Verify page for PYG-0C3BED9D with the VERIFIED 6/6 stamp and the client-side proof pipeline."></td>
</tr>
</table>

The [live rain matrix](https://payung-one.vercel.app/#zones) has a draggable rainfall slider (`FIG. 03`) over the 2.0 mm step curve: below 2.0 mm the policy is dry, from 2.0 mm it unlocks the 65 CKB payout, and a zone already at or above 2.0 mm is refused with HTTP 409. Above it, the "How the lock works" blueprint (`FIG. 01`, `FIG. 02`) walks through pre-commit, lock, oracle and settle/cancel. The right-hand shot is the [verify page for PYG-0C3BED9D](https://payung-one.vercel.app/#/app/verify/PYG-0C3BED9D), stamped **VERIFIED 6/6**.

### 3 · Buying cover: zone, window, optional payout address

<table>
<tr>
<td width="62%" valign="top"><img src="docs/readme/cover-flow-1440.png" alt="Cover flow at /#/app: window choices including live 30-minute shift and archive replays, the optional CKB testnet payout address field with Fill with JoyID, and the Lock payout and pay premium button."></td>
<td width="38%" valign="top">

**Five steps:** Zone → Window → Lock & pay → Verdict → Receipt.

- **Zone pricing** follows the forecast chance of rain in the next hour: premium = `clamp(round(65 × P(rain) × 1.15), 5, 28)` CKB, 7 CKB when no probability is available.
- **Windows:** live 30-minute shift, 60-second live test, monsoon archive replay, dry archive replay.
- **Payout address (optional):** paste a `ckt1...` address or tap **Fill with JoyID** (passkey, `@joyid/ckb`). Its lock hash becomes `payoutLockHash`.
- **No wallet needed** to try the flow.

</td>
</tr>
</table>

Open the [cover flow](https://payung-one.vercel.app/#/app). The six zone cards with live Open-Meteo readings and premiums sit at the top of the same page (South Jakarta showed 26 CKB → 65 CKB at capture time). Press **Lock payout & pay premium**: the hub first puts the 65 CKB hold invoice in flight, then charges the premium.

### 4 · The refusal: no cover once it is already raining

<table>
<tr>
<td width="55%"><img src="docs/readme/refusal-409-1440.png" alt="Cover page showing the COVER REFUSED 409 stamp with 21.9 mm at or above 2.0 mm."></td>
<td width="45%" valign="top"><img src="docs/readme/verify-390.png" alt="Mobile verify screen for PYG-0C3BED9D showing the VERIFIED 6/6 stamp and the receipt with settle time 29.3 ms."><br><sub>390 px mobile · receipt for PYG-0C3BED9D</sub></td>
</tr>
</table>

The **Try to buy during a monsoon** judge test asks the server to sell live cover against a real archived monsoon reading (1 Jan 2020, 04:00 WIB, 21.9 mm). The server answers `HTTP 409 ZONE_ALREADY_RAINING` and the UI stamps **COVER REFUSED · 409 · 21.9 MM ≥ 2.0 MM**. No policy is created and no money moves. This blocks the obvious adverse selection of buying cover while it is already pouring. The mobile receipt on the right shows PYG-0C3BED9D: 6.1 mm against the 2.0 mm trigger, lock time 158 ms, settle time 29.3 ms.

### 5 · Six checks anyone can run

<p align="center"><img src="docs/readme/verification-proof.svg" alt="Payung verification proof card: six checks (hashlock, 64-leaf Merkle, CKB L1 PYG1 cell, Ed25519 PAYUNG-ATTEST-v2, Open-Meteo archive re-fetch, CKB L1 claim output) with live metrics." width="100%"></p>

The first five checks apply to every resolved policy; the sixth appears once the rider has claimed the L1 payout. They run in the browser on the [verify page](https://payung-one.vercel.app/#/app/verify/PYG-0C3BED9D) and, identically, in [`scripts/reverify.mjs`](scripts/reverify.mjs).

| # | Check | What is compared |
|---|---|---|
| 1 | Hashlock | `SHA-256(preimage) == paymentHash` of the Fiber hold invoice |
| 2 | 64-leaf Merkle proof | `leaf = sha256(0x00 || paymentHash)` folds through `node = sha256(0x01 || left || right)` to the anchored root |
| 3 | CKB L1 PYG1 cell | Anchor cell fetched live from CKB testnet RPC starts with `PYG1`, holds this root and the oracle Ed25519 key, and its block time is earlier than the policy lock time |
| 4 | Ed25519 `PAYUNG-ATTEST-v2` | Signature verifies against the key in the anchor cell; the signed message names this policy, payment hash and outcome, and the signed `payoutLockHash` equals the lock bound to the policy |
| 5 | Open-Meteo re-fetch | The verifier fetches the policy's Open-Meteo URL itself, selects this policy's zone, and requires the rainfall to match within 0.05 mm: the attested hour for archive replays, the policy's own 30-minute window for live cover. If Open-Meteo no longer returns that window, the check reads as not re-derivable, neither pass nor fail |
| 6 | CKB L1 claim output | Claim transaction is committed, and an output is locked to the signed `payoutLockHash` with capacity of at least 65 CKB |

Anchor cell data layout (output 0, 76 bytes): `"PYG1"` (4) \|\| epochId u64 big-endian (8) \|\| merkleRoot (32) \|\| oracle Ed25519 pubkey (32).

### 6 · Under the hood: dual Fiber nodes and the SPHINCS+ vault

<p align="center"><img src="docs/readme/inspector-vault-1440.png" alt="Left: Protocol Inspector with channel topology, node telemetry and the JSON-RPC stream. Right: Post-Quantum Vault with the SPHINCS+ lock and the recorded Fiber channel close." width="100%"></p>

<sub>Side-by-side composite of two live pages: <a href="https://payung-one.vercel.app/#/app/inspector">Inspector</a> (left) and <a href="https://payung-one.vercel.app/#/app/vault">Quantum vault</a> (right). The scrolling status ticker at the top of each page was removed from the composite.</sub>

The Inspector shows both `fnn v0.11.0-rc2` nodes, the channel balances (insurer 1,366 CKB · hub 1,534 CKB at capture), and the live JSON-RPC stream (`new_invoice`, `send_payment`, `settle_invoice`, `cancel_invoice`) with timings. The optional vault page shows the SLH-DSA-SHA2-128s (SPHINCS+) lock: 100 CKB swept so far under a 500 CKB cap, plus a recorded Fiber cooperative close that paid straight into a SPHINCS+ lock. That recorded close used placeholder lock args, so its ~200 testnet CKB cannot be spent; the vault itself uses args derived from a real SLH-DSA key.

---

## Flagship live run & adversarial refusal

<p align="center"><a href="https://youtu.be/5xK6Edp8-M0"><img src="https://i.ytimg.com/vi/5xK6Edp8-M0/hqdefault.jpg" alt="Payung demo video on YouTube" width="640"></a></p>

<p align="center"><b><a href="https://youtu.be/5xK6Edp8-M0">▶ Watch the Payung demo video on YouTube</a></b></p>

### Happy path · PYG-0C3BED9D (South Jakarta, monsoon archive replay)

| # | What happened | Verifiable proof |
|---|---|---|
| 1 | Rider bought monsoon-replay cover with a `ckt1...` payout address; the 65 CKB hold invoice was locked in 158 ms | [Verify page](https://payung-one.vercel.app/#/app/verify/PYG-0C3BED9D) · [`GET /api/verify/PYG-0C3BED9D`](https://payung-one.vercel.app/api/verify/PYG-0C3BED9D) |
| 2 | Archived reading 6.1 mm ≥ 2.0 mm, so `settle_invoice` ran and the policy was **PAID in 29.3 ms** over Fiber | Receipt on the verify page |
| 3 | Rider claimed 65 CKB on CKB L1, committed in block `23,422,252` | [Claim tx 0x6eb12c25…3d3288](https://testnet.explorer.nervos.org/transaction/0x6eb12c255a92a2d794407947fa9df4a9089f7b0b25161e6f516d6526c38d3288) |
| 4 | All six checks pass in the browser and the CLI | `node scripts/reverify.mjs PYG-0C3BED9D` prints `Result: 6/6 checks passed.` |

A second independent run, **PYG-A44042F6** (Central Jakarta, 21.9 mm), settled in 29.5 ms and was claimed on L1 in block `23,422,163`: [claim tx 0xa8b7aaf0…87c8f5](https://testnet.explorer.nervos.org/transaction/0xa8b7aaf049f2551db0740a304017060e8585f68e368aa5c7e21ed4718a87c8f5), also 6/6 in the CLI. A third L1 claim, **PYG-0D4B133C**, is committed in block `23,422,159`: [claim tx 0xba3b5d19…e5c896](https://testnet.explorer.nervos.org/transaction/0xba3b5d198a99c89b849cae986f7e1548d6fce43a809faa212cb7211056e5c896).

### Refusal and edge cases

| Case | What the system does | Evidence |
|---|---|---|
| Already raining | `HTTP 409 ZONE_ALREADY_RAINING`; no policy, no payment | Screenshot in [tour step 4](#4--the-refusal-no-cover-once-it-is-already-raining) |
| Double claim | A second claim on a claimed policy returns `HTTP 409 ALREADY_CLAIMED` with the existing `claimTxHash` | `server/test/policy-claim-security.test.ts` |
| Dry window | `cancel_invoice` releases the insurer collateral; no L1 transaction is needed | Live 30-min windows PYG-39CF8A3F and PYG-826C769B, 60-second tests PYG-DFEAC521 and PYG-ADF94213, all `CANCELLED` · pinned dry replay [PYG-0DCEF7CA](https://payung-one.vercel.app/#/app/verify/PYG-0DCEF7CA) |
| Early resolve | Resolving before the window closes returns `HTTP 409 WINDOW_OPEN` unless cumulative rain already reached 2.0 mm | `server/src/policies.ts` |

### Honest limits of these runs

- **Custodial hub.** The rider's Fiber balance is a sub-account on our hub node, and the demo premium is paid by the server from it.
- **The L1 claim is a sweep from the hub hot wallet.** It pays the bound payout lock, but the coins come from the hub's testnet hot wallet, not directly out of the Fiber channel.
- **Replays vs live windows.** The 6/6 policies above are archive replays of real historical weather. Live dry windows really did cancel; a live payout depends on real rain during the window.
- **Rate limits.** Public replay L1 claims are capped at 15 per UTC day and 5 per IP per hour, and stop if paying would take the hot wallet below a 2,000 CKB reserve.
- **SPHINCS+ close proof.** The recorded Fiber close into a SPHINCS+ lock used placeholder args, so those coins are unspendable.

---

## Trust & security model

<table>
<tr><th width="50%">What holds</th><th width="50%">Residual risk / limits</th></tr>
<tr><td>The payout hash is committed on CKB L1 (PYG1 anchor, block 23,420,683) before policies are sold, and check 3 requires the anchor block time to predate the lock.</td><td>The oracle is a single Ed25519 key held by the server. A decentralised oracle set is future work.</td></tr>
<tr><td>The 65 CKB payout is locked in a Fiber hold invoice before the premium is paid; if the premium fails, the hold is cancelled.</td><td>The rider sub-account is custodial on the hub node.</td></tr>
<tr><td><code>PAYUNG-ATTEST-v2</code> signs the <code>payoutLockHash</code>, binding the verdict to the address that receives the L1 claim.</td><td>The L1 claim is paid from the hub hot wallet.</td></tr>
<tr><td>Checks 5 and 6 re-fetch public data (Open-Meteo, CKB testnet RPC) instead of trusting API responses.</td><td>Open-Meteo is weather model data, not a rain gauge.</td></tr>
<tr><td>Adverse-selection guard (409 while already raining), double-claim guard, rate limits, vault cap and hot-wallet reserve floor.</td><td>Policies resolved from the live forecast keep a sliding 15-minute source URL; once the attested time leaves that window, check 5 reports FAIL instead of guessing. Archive replays are not affected.</td></tr>
</table>

<details>
<summary><b>Verifier soundness tests</b></summary>

The soundness tests use the real claim transactions of PYG-0C3BED9D and PYG-A44042F6 and check that a committed transaction with the wrong output lock hash fails check 6, that a payout output below 65 CKB fails check 6, and that check 5 selects the right zone and rejects a mismatch.
</details>

## What is real, what is test

<table>
<tr><th width="50%">Real and live</th><th width="50%">Test, simulated, or team-owned</th></tr>
<tr><td>Fiber channel (2,900 CKB capacity) between two <code>fnn v0.11.0-rc2</code> nodes on CKB testnet, funded by <a href="https://testnet.explorer.nervos.org/transaction/0x7842db5c0954e9ec68c7c96595cbd78b9693c247b5269448c019421d5615c6e1">0x7842db5c…c6e1</a></td><td>Rider sub-account on our hub node; the server pays the demo premium</td></tr>
<tr><td>Hold invoices, <code>settle_invoice</code> and <code>cancel_invoice</code></td><td>Replay weather is archived real data (2020-01-01 monsoon, 2023-08-15 dry day)</td></tr>
<tr><td>CKB L1 oracle anchor and browser/CLI re-check against it</td><td>Open-Meteo is weather model data, not a rain gauge</td></tr>
<tr><td>CKB L1 claim transactions of 65 CKB to the rider's <code>ckt1...</code> address</td><td>L1 claims are paid from the hub's testnet hot wallet</td></tr>
<tr><td>SPHINCS+ (SLH-DSA-SHA2-128s) lock cell and recorded Fiber close</td><td>IDR display rate is illustrative: 1 CKB ≈ Rp 650</td></tr>
<tr><td>Open-Meteo forecast and archive data; JoyID passkey address fill</td><td>An automatic liquidity rebalancer moves CKB between our two nodes (logged in the Inspector, not a rider payment)</td></tr>
<tr><td>Backend on Render Starter with a persistent disk, served through Vercel</td><td>Rate limits; replay L1 claims 15/day and 5/IP/hour; vault cap 500 CKB; 2,000 CKB reserve floor</td></tr>
</table>

### Not proven live

A live (non-replay) payout happened for the first time on 24 December 2026, on a policy we bought ourselves: [PYG-FFC04271](https://payung-one.vercel.app/#/app/verify/PYG-FFC04271), South Jakarta, 2.16 mm of rain in Open-Meteo data, 65 testnet CKB settled in 6.6 ms. Open-Meteo later revised that window to 3.86 mm, so its rainfall re-check now shows a mismatch.

Still not proven live:

- Rider-controlled, non-custodial Fiber wallets.
- Post-quantum signatures inside the Fiber channel itself; SPHINCS+ is used only for the optional L1 vault lock.

### Not done yet

- Mainnet deployment and real-money payouts.
- Multiple independent oracle operators.

---

## Proof table & evidence

| Claim | How to verify | Source / proof |
|---|---|---|
| Fiber channel funded on CKB testnet | Explorer | [0x7842db5c…c6e1](https://testnet.explorer.nervos.org/transaction/0x7842db5c0954e9ec68c7c96595cbd78b9693c247b5269448c019421d5615c6e1) · block 23,420,637 |
| Oracle anchor, epoch 1 (Merkle root of 64 payment hashes + oracle key) | Explorer, or check 3 | [0x786a7935…452115](https://testnet.explorer.nervos.org/transaction/0x786a79351c25f8efc0df043b11a46dab638fdba757c7497d27d2c5229b452115) · block 23,420,683 |
| SPHINCS+ vault sweep (100 CKB) | Explorer | [0x6c6496c9…186dba](https://testnet.explorer.nervos.org/transaction/0x6c6496c919435bbd36757ee270be89b3e2ab55863a2dfa83c1e4110dda186dba) · block 23,420,697 |
| Fiber channel close paid into a SPHINCS+ lock | Explorer | [0x39a988e9…0c3096](https://testnet.explorer.nervos.org/transaction/0x39a988e94b2d4220f7a548967e891649e7ceb17fef5aaf6f8908949b680c3096) · block 23,420,452 |
| PYG-0C3BED9D L1 claim, 65 CKB | Check 6 | [0x6eb12c25…3d3288](https://testnet.explorer.nervos.org/transaction/0x6eb12c255a92a2d794407947fa9df4a9089f7b0b25161e6f516d6526c38d3288) · block 23,422,252 |
| PYG-A44042F6 L1 claim, 65 CKB | Check 6 | [0xa8b7aaf0…87c8f5](https://testnet.explorer.nervos.org/transaction/0xa8b7aaf049f2551db0740a304017060e8585f68e368aa5c7e21ed4718a87c8f5) · block 23,422,163 |
| PYG-0D4B133C L1 claim | Explorer | [0xba3b5d19…e5c896](https://testnet.explorer.nervos.org/transaction/0xba3b5d198a99c89b849cae986f7e1548d6fce43a809faa212cb7211056e5c896) · block 23,422,159 |
| Settlement latency p50 29.2 ms / p95 29.9 ms | [`GET /api/stats`](https://payung-one.vercel.app/api/stats) | Live stats endpoint |
| 90/90 Vitest tests pass | `cd server && npx vitest run` | [`server/test/`](server/test) · [CI workflow](.github/workflows/ci.yml) |
| 6/6 independent checks | `node scripts/reverify.mjs PYG-0C3BED9D` | [`scripts/reverify.mjs`](scripts/reverify.mjs) |

<details>
<summary><b>CLI re-verifier output for PYG-0C3BED9D (run 18 Dec 2026)</b></summary>

```text
Payung Independent Re-Verification — PYG-0C3BED9D (PAID)
Source: https://payung-one.vercel.app/api/verify/PYG-0C3BED9D
CKB L1: https://testnet.ckb.dev/
──────────────────────────────────────────────────────────────────────────────────────
CHECK                            | STATUS | DETAILS
──────────────────────────────────────────────────────────────────────────────────────
1. SHA-256 Hashlock              | PASS   | sha256(preimage) == 0x243b42f7c1b0e9c7...
2. Merkle Inclusion Proof        | PASS   | 6 steps fold to 0x2ac24054292224e4...
3. CKB L1 PYG1 Anchor            | PASS   | epoch #1, root & pubkey match block #23420683 (2026-12-17T21:06:43.563Z)
4. Ed25519 Attestation           | PASS   | PAYUNG-ATTEST-v2 valid (RAIN, 6.1 mm, payoutLockHash 0xd3cda7441d43... bound)
5. Open-Meteo Rainfall           | PASS   | jkt-south archive 2020-01-01T04:00 = 6.1 mm (attested 6.1 mm, tol < 0.05)
6. CKB L1 Payout Claim           | PASS   | committed block #23422252; output 0 lock 0xd3cda7441d43... == payoutLockHash, 65 CKB >= 65
──────────────────────────────────────────────────────────────────────────────────────
Result: 6/6 checks passed.
```
</details>

<details>
<summary><b>CLI re-verifier output for PYG-A44042F6 (run 18 Dec 2026)</b></summary>

```text
4. Ed25519 Attestation           | PASS   | PAYUNG-ATTEST-v2 valid (RAIN, 21.9 mm, payoutLockHash 0xd3cda7441d43... bound)
5. Open-Meteo Rainfall           | PASS   | jkt-central archive 2020-01-01T04:00 = 21.9 mm (attested 21.9 mm, tol < 0.05)
6. CKB L1 Payout Claim           | PASS   | committed block #23422163; output 0 lock 0xd3cda7441d43... == payoutLockHash, 65 CKB >= 65
Result: 6/6 checks passed.
```
</details>

<details>
<summary><b>Vitest summary</b></summary>

```text
 Test Files  6 passed (6)
      Tests  90 passed (90)
```

The suite in `server/test/` covers pricing and weather rules, the Merkle/`PYG1` anchor layout, `PAYUNG-ATTEST-v1`/`v2` signatures, database durability across restarts, policy and claim security (including claim rate limits), and verifier soundness. GitHub Actions runs the server typecheck, the Vitest suite, the client production build and a syntax check of `scripts/reverify.mjs` on every push and pull request.
</details>

---

## API & CLI reference

| Interface | Purpose |
|---|---|
| `GET /api/health` | Node status, fnn version, channel, latest anchor, liquidity, vault |
| `GET /api/zones` | Six zones with live Open-Meteo readings and premiums |
| `GET /api/policies` | Recent policies and counts |
| `POST /api/policies` (alias `/api/policies/buy`) | Buy cover: `zoneId`, `windowMode` (`live_30m`, `demo_60s`, `replay_monsoon`, `replay_dry`), optional payout address |
| `POST /api/policies/:id/resolve` | Resolve a policy when its window allows |
| `POST /api/policies/:id/claim` | Claim the 65 CKB L1 payout to a `ckt1...` address |
| `GET /api/verify/:id` | Verification inputs (preimage, Merkle proof, anchor, attestation) |
| `GET /api/stats` | Policy counts, settlement latency percentiles, channel balances |
| `GET /api/protocol-inspector` | JSON-RPC trace and node telemetry |
| `GET /api/pqc-vault` · `POST /api/pqc-vault/sweep` | SPHINCS+ vault state and optional sweep |
| `node scripts/reverify.mjs <policyId> [baseUrl]` | Runs the six checks; exit code 0 only if all pass |

## Run it yourself

Requirements: Node 22+. The verifier needs no keys and no install beyond Node.

```bash
git clone https://github.com/mohamedwael201193/payung.git
cd payung

# verify a paid and claimed policy against the live deployment
node scripts/reverify.mjs PYG-0C3BED9D
node scripts/reverify.mjs PYG-A44042F6 https://payung-one.vercel.app

# run the test suite
cd server && npm ci && npx vitest run
```

<details>
<summary><b>Run the full stack locally</b></summary>

You need two [fnn](https://github.com/nervosnetwork/fiber) testnet nodes with one funded channel, and a funded CKB testnet hot-wallet key.

```bash
# 1. start fnn node A (hub) and node B (insurer), connect them and open a channel
#    (RPC defaults: hub 127.0.0.1:8227, insurer 127.0.0.1:8229)

# 2. configure the server (variable names below), then:
cd server && npm install && npm start      # API on 127.0.0.1:3001

# 3. build the client; the server serves client/dist automatically
cd ../client && npm install && npm run build
```

Open `http://127.0.0.1:3001`.

| Variable | Purpose |
|---|---|
| `CKB_PRIVATE_KEY` | Hub hot-wallet key (funds anchors and vault sweeps) |
| `CKB_RPC_URL` | CKB testnet RPC endpoint |
| `HUB_RPC_URL`, `INSURER_RPC_URL` | fnn node A / node B JSON-RPC |
| `PORT`, `HOST` | Listen address |
| `PAYUNG_DATA_DIR` | Persistent directory for the oracle key, SPHINCS+ key and database (default `server/data`) |
| `DB_PATH` | SQLite file (default `<data dir>/payung.db`) |
| `ENV_PATH` / `PAYUNG_ENV_FILE` | Optional dotenv file; only fills variables missing from the process environment |
| `PAYUNG_SKIP_SEED` | Set to `1` to skip seeding the two pinned policies |

Keep `PAYUNG_DATA_DIR` on persistent storage: it holds the preimage slots and keys that active policies depend on. Startup is non-destructive (SQLite WAL, `synchronous=FULL`, `CREATE TABLE IF NOT EXISTS`, idempotent seeding).
</details>

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    UI["React client on Vercel<br/>browser verifier"]
    CLI["scripts/reverify.mjs"]
  end
  subgraph Backend["Render Starter · persistent disk"]
    API["Fastify API<br/>pricing · oracle · auto-resolver"]
    DB[("SQLite WAL<br/>policies · preimages · RPC trace")]
    A["fnn node A · hub<br/>rider sub-account"]
    Bn["fnn node B · insurer<br/>collateral"]
  end
  subgraph External
    L1["CKB testnet L1<br/>PYG1 anchor · claim txs · SPHINCS+ vault"]
    WX["Open-Meteo<br/>forecast + archive"]
  end
  UI -- "/api rewrite" --> API
  UI -- "anchor + claim tx" --> L1
  UI -- "check 5 re-fetch" --> WX
  CLI -- "GET /api/verify/:id" --> API
  CLI --> L1
  CLI --> WX
  API --> DB
  API -- "JSON-RPC" --> A
  API -- "JSON-RPC" --> Bn
  A == "Fiber channel · 2,900 CKB" ==> Bn
  API -- "anchors · L1 claims" --> L1
  API -- "HTTPS" --> WX
```

- `client/` — React 19 + Vite app: landing, cover flow, verify panel, inspector, vault; JoyID via `@joyid/ckb`.
- `server/` — Fastify API, policy engine, oracle anchoring, CKB transactions, Fiber JSON-RPC client, SQLite.
- `server/test/` — 90 Vitest tests.
- `shared/` — shared TypeScript types.
- `scripts/reverify.mjs` — standalone six-check verifier.
- `deploy/render-backend/` — Dockerfile, entrypoint and Render blueprint for the backend with both fnn nodes.
- `.github/workflows/` — CI and backend image build.

<details>
<summary><b>Deployment</b></summary>

| Part | Where |
|---|---|
| Web client | Vercel · [https://payung-one.vercel.app](https://payung-one.vercel.app) (rewrites `/api/*` to the backend) |
| API + dual fnn nodes | Render Starter with persistent disk · [https://payung-backend-mezx.onrender.com](https://payung-backend-mezx.onrender.com/api/health) |
| Backend image | Built by [`.github/workflows/build-backend-image.yml`](.github/workflows/build-backend-image.yml) |
| Chain | CKB testnet · Fiber `fnn v0.11.0-rc2` |
</details>

---

## Judging criteria map

| Criterion | Where to look |
|---|---|
| Functional completeness | [Cover flow](https://payung-one.vercel.app/#/app) · [Flagship live run](#flagship-live-run--adversarial-refusal) · [Proof table](#proof-table--evidence) |
| User flow and experience | [Tour of the product](#tour-of-the-product) · five-step cover flow with no wallet required |
| Relevance to Fiber Network and CKB | [How it works](#how-it-works) · hold invoices, `settle_invoice` / `cancel_invoice`, CKB L1 anchor and claims · [Inspector](https://payung-one.vercel.app/#/app/inspector) |
| Technical soundness | [Six checks](#5--six-checks-anyone-can-run) · [Trust & security model](#trust--security-model) · 90/90 tests |
| User friendliness | No-wallet instant mode, JoyID address fill, English / Indonesian UI, mobile layout |
| Market viability | [Live rain matrix](https://payung-one.vercel.app/#zones) with per-zone pricing · [Roadmap](#roadmap) |
| Documentation quality | This README, the [deployment notes](deploy/render-backend/README.md), and the CLI verifier |
| Practical usefulness | Automatic payout with no claim form · [refusal of already-raining purchases](#4--the-refusal-no-cover-once-it-is-already-raining) |
| Potential for further development | [Roadmap](#roadmap) · [Not done yet](#not-done-yet) |

---

## Roadmap

- **Live today:** hosted app, dual-node Fiber backend on Render, six-check browser and CLI verification, L1 claims, SPHINCS+ vault.
- **Next:** rider-controlled Fiber wallets (routed multi-hop), more parametric products (for example flood or heat windows), a decentralised oracle set, and post-quantum signatures in the channel layer once Fiber supports them.

## Links

[Live app](https://payung-one.vercel.app) · [Cover flow](https://payung-one.vercel.app/#/app) · [Verify PYG-0C3BED9D](https://payung-one.vercel.app/#/app/verify/PYG-0C3BED9D) · [Inspector](https://payung-one.vercel.app/#/app/inspector) · [Quantum vault](https://payung-one.vercel.app/#/app/vault) · [API health](https://payung-one.vercel.app/api/health) · [Backend health](https://payung-backend-mezx.onrender.com/api/health)

## License

MIT. Secrets and runtime data (`.env`, `server/data/`, SQLite files) are excluded by `.gitignore`.

<p align="center"><sub>Payung · Nervos Fiber <code>fnn v0.11.0-rc2</code> · CKB testnet · Testnet CKB only, no real money</sub></p>
