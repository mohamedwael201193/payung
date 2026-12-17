# Payung — parametric rain cover for delivery riders

Payung sells riders in Indonesian cities a small premium (about 5–28 CKB, priced from the forecast chance of rain) for a 65 CKB payout if at least 2.0 mm of rain falls in their zone during a short window. Every payment hash is pre-committed on **CKB L1** before policy sale, and every rainfall outcome is independently re-checkable in your browser against Open-Meteo. The payout is a **Fiber hold invoice** locked on that pre-committed hash before the rider pays a single CKB. If it rains, the hub calls `settle_invoice` and the payout arrives over the channel in milliseconds. If it stays dry, the hub calls `cancel_invoice` and the insurer's collateral is released. Everything runs on the CKB testnet and a real, funded Fiber channel, and any judge can re-check a policy in the browser without trusting our server.

**Live Public Deployment (CKB Testnet + Live Dual-Node Fiber `fnn v0.11.0-rc2`):** https://payung-one.vercel.app


## Architecture

```
                        +---------------------------+
                        |  Browser (React client)   |
                        |  verifies proofs locally  |
                        +-----+---------------+-----+
                              | HTTPS         | CKB testnet RPC (anchor cell)
                              v               v
                  +---------------------+   +----------------------------+
                  |    Fastify API      |   |  CKB L1 (testnet)          |
                  | pricing, oracle,    |-->|  - oracle anchor cell      |
                  | auto-resolver       |   |  - SPHINCS+ lock cell      |
                  +---+-----------+-----+   +----------------------------+
                      |           |
        JSON-RPC      |           |  HTTPS
                      v           v
   +-----------------------+   +-----------------------------+
   | fnn node A  (hub)     |   | Open-Meteo                  |
   | rider sub-account     |   | forecast + archive weather  |
   +-----------+-----------+   +-----------------------------+
               ||  real 3,000 CKB testnet Fiber channel
   +-----------+-----------+
   | fnn node B (insurer)  |
   | holds the collateral  |
   +-----------------------+
```

## How a policy works

1. **Quote.** Premium = `clamp(round(65 × P(rain next hour) × 1.15), 5, 28)` CKB; 7 CKB if no forecast probability is available. Sales are refused (HTTP 409 `ZONE_ALREADY_RAINING`) while it is already raining.
2. **Lock the payout.** The hub creates a hold invoice for 65 CKB on a payment hash taken from the current oracle epoch (64 hashes, Merkle root and the oracle Ed25519 public key are anchored in a CKB L1 cell). The insurer pays it; the HTLC stays in flight.
3. **Pay the premium.** Only after the payout is locked does the rider sub-account pay the premium over the same channel. If that fails, the hold is cancelled (rollback).
4. **Resolve.** Open-Meteo hourly/15-minute weather model data is evaluated when the window closes, or early once cumulative rain in the window reaches 2.0 mm. Rain: `settle_invoice` with the pre-committed preimage. Dry: `cancel_invoice`. The oracle signs an Ed25519 attestation over a canonical message.
5. **Verify.** The preimage is revealed after resolution (also after a cancel, deliberately, as proof).

## Live testnet transactions

Explorer: `https://testnet.explorer.nervos.org/transaction/<hash>`

| What | Transaction |
|---|---|
| Fiber channel funding (3,000 CKB) | [0x7842db5c…15c6e1](https://testnet.explorer.nervos.org/transaction/0x7842db5c0954e9ec68c7c96595cbd78b9693c247b5269448c019421d5615c6e1) |
| Oracle anchor (Merkle root of 64 payment hashes + Ed25519 oracle pubkey), epoch 1 | [0x786a7935…452115](https://testnet.explorer.nervos.org/transaction/0x786a79351c25f8efc0df043b11a46dab638fdba757c7497d27d2c5229b452115) |
| SPHINCS+ vault sweep (100 CKB, SLH-DSA-SHA2-128s) | [0x6c6496c9…186dba](https://testnet.explorer.nervos.org/transaction/0x6c6496c919435bbd36757ee270be89b3e2ab55863a2dfa83c1e4110dda186dba) |
| Fiber channel close paid directly to a SPHINCS+ lock (proof) | [0x39a988e9…0c3096](https://testnet.explorer.nervos.org/transaction/0x39a988e94b2d4220f7a548967e891649e7ceb17fef5aaf6f8908949b680c3096) |
| Earlier test channel open (500 CKB) | [0x043f1111…3cc848](https://testnet.explorer.nervos.org/transaction/0x043f1111c3692cccd38dc147ff04845ee5bd5bf3620e2a9b8bad9fc2083cc848) |

The running server's only anchor is the epoch 1 transaction above (checked against its database). When the epoch runs low a new epoch is anchored automatically and appears in `GET /api/health`.

Pinned policies: **PYG-94E4B387** (PAID, monsoon replay) and **PYG-0DCEF7CA** (CANCELLED, dry replay).

## 20-second judge verification

1. Open the hosted URL.
2. Choose **Verify a pinned policy** (PYG-94E4B387 or PYG-0DCEF7CA).
3. Four checks run **in your browser**:
   - `SHA-256(preimage) == paymentHash`
   - the Merkle proof folds to the anchored root
   - a live fetch of the anchor cell from the CKB testnet RPC: root and oracle public key match, and the anchor block time is earlier than the policy lock time
   - the Ed25519 signature over the canonical attestation message verifies against the oracle public key
4. Click the explorer link to see the anchor transaction on-chain.

Anchor cell data layout (output 0, 76 bytes): `"PYG1"` (4) ‖ epochId u64 big-endian (8) ‖ merkleRoot (32) ‖ oracle Ed25519 pubkey (32). Merkle: `leaf = sha256(0x00 ‖ paymentHash)`, `node = sha256(0x01 ‖ left ‖ right)`.

## Run locally

Requirements: Node 22+, two [fnn](https://github.com/nervosnetwork/fiber) testnet nodes with one funded channel, and a funded CKB testnet hot-wallet key.

```bash
# 1. start fnn node A (hub) and node B (insurer), connect them and open a channel
#    (RPC defaults: hub 127.0.0.1:8227, insurer 127.0.0.1:8229)

# 2. configure the server (see the variable names below), then:
cd server && npm install && npm start      # API on 127.0.0.1:3001

# 3. build the client; the server serves client/dist automatically
cd ../client && npm install && npm run build
```

Open `http://127.0.0.1:3001`. Behind a tunnel the server trusts `x-forwarded-for` for rate limiting.

### Environment variables (names only)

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

Keep `PAYUNG_DATA_DIR` on persistent storage: it holds the preimage slots and keys that ACTIVE policies depend on. Startup is non-destructive (SQLite WAL, `synchronous=FULL`, `CREATE TABLE IF NOT EXISTS`, idempotent seeding).

## Real vs Disclosed

| Real | Disclosed |
|---|---|
| Fiber channel (3,000 CKB) between two nodes on CKB testnet | The rider sub-account lives on our hub node |
| Hold invoices, `settle_invoice` / `cancel_invoice` | Replay weather is archived real data (2020-01-01 monsoon, 2023-08-15 dry day) |
| CKB L1 oracle anchor and a browser-side re-check against it | Open-Meteo is weather model data, not a rain gauge |
| SPHINCS+ (SLH-DSA-SHA2-128s) lock cell and Fiber close proof | IDR rate is illustrative: 1 CKB ≈ Rp 650 |
| Open-Meteo forecast and archive data | An automatic liquidity rebalancer moves CKB between our two nodes (logged in the Inspector, not a rider payment) |
| | Rate limits; vault cap 500 CKB total; hot wallet keeps a 2,000 CKB reserve |

## Roadmap

Routed multi-hop rider wallets, richer parametric products, a decentralised oracle set, and post-quantum signatures in the channel layer once Fiber supports them.

## License

MIT
