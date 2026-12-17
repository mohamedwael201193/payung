# Payung client

Vite + React 19 + TypeScript + Tailwind v4 PWA for Payung, parametric rain cover settled through Fiber hold invoices.

## Run
```
npm install
npm run dev        # http://127.0.0.1:5173, /api proxied to http://127.0.0.1:3001
npm run build      # tsc + vite build into dist/
npm run preview    # serves dist on 127.0.0.1:5173 with the same /api proxy
```
For a static host (Vercel), set `VITE_API_BASE_URL` to the public API origin. `VITE_CKB_RPC_URL` overrides the public CKB testnet RPC used by the browser verifier (default `https://testnet.ckb.dev/rpc`, CORS-enabled).

## Routes (hash)
- `#/` landing: halftone Jakarta skyline + rain radar, receipt printer, live zone matrix, proof, real-vs-disclosed
- `#/app` cover journey: zone, window (live 30 min, 60 s, monsoon replay, dry replay), lock and pay, verdict, receipt
- `#/app/verify/:id` four in-browser checks: hashlock (WebCrypto + noble), Merkle fold, CKB anchor cell via public RPC, Ed25519 oracle signature
- `#/app/inspector` protocol inspector: payout channel liquidity, fnn JSON-RPC stream, anchor links, disclosures
- `#/app/vault` optional SPHINCS+ (SLH-DSA) vault sweep and the recorded channel-close proof

## API contract
Mirrors `../shared/types.ts`. Client types live in `src/lib/api.ts`.
