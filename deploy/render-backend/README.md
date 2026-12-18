# Payung Standalone Render Backend

Runs the entire Payung backend inside a single **Render Starter** Docker container with a **1 GB Persistent Disk** mounted at `/data`:

- **Dual Nervos Fiber nodes (`fnn v0.11.0-rc2`)** — Node A (Hub, RPC `127.0.0.1:8227`, P2P `8228`) and Node B (Insurer, RPC `127.0.0.1:8229`, P2P `8230`)
- **Fastify API server (Node 24 + `node:sqlite` WAL)** on `0.0.0.0:3001`
- **Persistent state on `/data`** (`~157 MB` total: `payung.db`, `oracle-key.json`, `sphincs-vault.json`, `fnn-node-a/`, `fnn-node-b/`)
- **Zero tunnel, zero sleep, zero box dependency** — `$7.00/mo` (Starter) + `$0.25/mo` (1 GB disk) = `$7.25/mo`

## Launch Steps (2 Minutes)

1. **Create the Render Service** (via Render Dashboard Blueprint or Render API using `deploy/render-backend/render.yaml`):
   - Plan: `starter` (`$7/mo`), Region: `oregon`
   - Disk: `payung-data`, mount path `/data`, size `1 GB` (`$0.25/mo`)
   - Required secret env vars (set in Render Dashboard / API, never in git):
     - `CKB_PRIVATE_KEY`
     - `FIBER_SECRET_KEY_PASSWORD`
2. **Migrate Live Channel & DB State (Optional One-Time Bootstrap)**:
   - Run `BOOTSTRAP_PASSPHRASE='...' ./deploy/render-backend/pack-state.sh` to create `/tmp/payung-state.tar.gz.enc`.
   - Either upload temporarily to a presigned URL and set `BOOTSTRAP_BUNDLE_URL` + `BOOTSTRAP_PASSPHRASE` on Render (remove both env vars after first healthy boot), or copy via Render SSH to `/tmp/state.tar.gz.enc` and set `BOOTSTRAP_BUNDLE_PATH=/tmp/state.tar.gz.enc`.
3. **Verify Health**:
   - `curl -fsS https://<your-render-service>.onrender.com/api/health`
   - Confirm both Fiber nodes report connected and `/api/stats` returns live policies.
4. **Point Vercel Directly at Render**:
   - Update `client/vercel.json` `/api/:path*` rewrite destination from `https://payung-tunnel.onrender.com/api/:path*` to `https://<your-render-service>.onrender.com/api/:path*` and redeploy Vercel.
   - Suspend/delete the old `payung-tunnel` service and stop local box `chisel` / `fnn` once traffic is verified.
