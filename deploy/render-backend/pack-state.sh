#!/usr/bin/env bash
# Safely packages live Payung state (SQLite snapshot + oracle/SPHINCS keys + dual fnn stores)
# into an AES-256-CBC encrypted archive for one-time Render Persistent Disk (/data) bootstrap.
# Never interrupts or locks the running SQLite DB or Fiber nodes.
#
# Usage:
#   BOOTSTRAP_PASSPHRASE='<strong-passphrase>' ./deploy/render-backend/pack-state.sh [output_path]
set -euo pipefail

OUT="${1:-/tmp/payung-state.tar.gz.enc}"
SERVER_DATA="${SERVER_DATA:-/workspace/fiber-hackathon/payung/server/data}"
FIBER_DATA="${FIBER_DATA:-/workspace/fiber-hackathon/fiber-data}"

if [ -z "${BOOTSTRAP_PASSPHRASE:-}" ]; then
  echo "ERROR: Set BOOTSTRAP_PASSPHRASE in environment before running." >&2
  exit 1
fi

STAGE="$(mktemp -d /tmp/payung-stage.XXXXXX)"
trap 'rm -rf "$STAGE"' EXIT
chmod 700 "$STAGE"

# 1. Consistent online SQLite backup (safe while Fastify is live)
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$SERVER_DATA/payung.db" ".backup '$STAGE/payung.db'"
else
  node -e '
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(process.argv[1]);
    db.exec("PRAGMA wal_checkpoint(PASSIVE);");
    db.close();
  ' "$SERVER_DATA/payung.db"
  cp "$SERVER_DATA/payung.db" "$STAGE/payung.db"
fi

# 2. Oracle Ed25519 + SPHINCS+ vault keys
cp "$SERVER_DATA/oracle-key.json" "$STAGE/oracle-key.json"
cp "$SERVER_DATA/sphincs-vault.json" "$STAGE/sphincs-vault.json"

# 3. Dual fnn node stores (excludes stale logs)
mkdir -p "$STAGE/fnn-node-a" "$STAGE/fnn-node-b"
cp -a "$FIBER_DATA/node-a/config.yml" "$FIBER_DATA/node-a/ckb" "$FIBER_DATA/node-a/fiber" "$STAGE/fnn-node-a/"
cp -a "$FIBER_DATA/node-b/config.yml" "$FIBER_DATA/node-b/ckb" "$FIBER_DATA/node-b/fiber" "$STAGE/fnn-node-b/"

# 4. Tar + AES-256-CBC (PBKDF2 600k iterations)
umask 077
tar -czf - -C "$STAGE" . \
  | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 \
      -pass env:BOOTSTRAP_PASSPHRASE \
      -out "$OUT"

ls -lh "$OUT"
echo "Encrypted state bundle written to $OUT (mode 600)."
