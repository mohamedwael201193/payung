#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="${DATA_DIR:-/data}"
PORT="${PORT:-3001}"
DB_PATH="${DB_PATH:-$DATA_DIR/payung.db}"
FNN_BIN="${FNN_BIN:-/opt/fiber/fnn}"
BASE_CFG="/opt/fiber/config/testnet/config.yml"

NODE_A_DIR="$DATA_DIR/fnn-node-a"
NODE_B_DIR="$DATA_DIR/fnn-node-b"

log() {
  echo "[payung-entrypoint $(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"
}

mkdir -p "$DATA_DIR" "$NODE_A_DIR" "$NODE_B_DIR"
chmod 700 "$DATA_DIR" "$NODE_A_DIR" "$NODE_B_DIR"

# Optional one-time encrypted state bootstrap (restores live fnn channel stores + payung.db + keys)
bootstrap_state() {
  if [ -f "$DATA_DIR/.bootstrapped" ] || [ -f "$DB_PATH" ]; then
    return 0
  fi

  local enc_file=""
  local cleanup_enc=0

  if [ -n "${BOOTSTRAP_BUNDLE_PATH:-}" ] && [ -f "${BOOTSTRAP_BUNDLE_PATH}" ]; then
    enc_file="${BOOTSTRAP_BUNDLE_PATH}"
  elif [ -n "${BOOTSTRAP_BUNDLE_URL:-}" ]; then
    enc_file="/tmp/payung-state.tar.gz.enc"
    cleanup_enc=1
    log "Downloading encrypted state bootstrap bundle..."
    curl -fsSL "${BOOTSTRAP_BUNDLE_URL}" -o "$enc_file"
  else
    return 0
  fi

  if [ -z "${BOOTSTRAP_PASSPHRASE:-}" ]; then
    log "ERROR: BOOTSTRAP_PASSPHRASE is required to decrypt state bundle"
    exit 1
  fi

  log "Decrypting and restoring persistent state into $DATA_DIR..."
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
    -in "$enc_file" \
    -pass env:BOOTSTRAP_PASSPHRASE \
    | tar -xzf - -C "$DATA_DIR"

  if [ "$cleanup_enc" -eq 1 ]; then
    rm -f "$enc_file"
  fi

  chmod 700 "$DATA_DIR" "$NODE_A_DIR" "$NODE_B_DIR" 2>/dev/null || true
  chmod 600 "$DATA_DIR"/oracle-key.json "$DATA_DIR"/sphincs-vault.json "$DB_PATH" 2>/dev/null || true
  touch "$DATA_DIR/.bootstrapped"
  log "State bootstrap complete."
}

ensure_node_config() {
  local name="$1"
  local dir="$2"
  local rpc_port="$3"
  local p2p_port="$4"
  local cfg="$dir/config.yml"

  if [ ! -f "$cfg" ]; then
    log "Generating $name config at $cfg (rpc=127.0.0.1:$rpc_port, p2p=$p2p_port)"
    sed -e "s#/ip4/0.0.0.0/tcp/8228#/ip4/0.0.0.0/tcp/$p2p_port#" \
        -e "s#listening_addr: \"127.0.0.1:8227\"#listening_addr: \"127.0.0.1:$rpc_port\"#" \
        -e "s|# announced_node_name: \"my-fiber-node\"|announced_node_name: \"fh-$name\"|" \
        "$BASE_CFG" > "$cfg"
  fi
}

wait_for_fnn() {
  local name="$1"
  local rpc_port="$2"
  local tries=0
  local max_tries=60

  while [ "$tries" -lt "$max_tries" ]; do
    if curl -fsS -m 2 -H 'content-type: application/json' \
         -d '{"id":1,"jsonrpc":"2.0","method":"node_info","params":[{}]}' \
         "http://127.0.0.1:$rpc_port" >/dev/null 2>&1; then
      log "$name RPC ready on 127.0.0.1:$rpc_port"
      return 0
    fi
    tries=$((tries + 1))
    sleep 1
  done

  log "ERROR: $name RPC did not become ready on 127.0.0.1:$rpc_port within ${max_tries}s"
  return 1
}

bootstrap_state

if [ -z "${FIBER_SECRET_KEY_PASSWORD:-}" ]; then
  log "ERROR: FIBER_SECRET_KEY_PASSWORD environment variable is required"
  exit 1
fi

ensure_node_config "node-a" "$NODE_A_DIR" 8227 8228
ensure_node_config "node-b" "$NODE_B_DIR" 8229 8230

FNN_A_PID=""
FNN_B_PID=""
API_PID=""
SHUTTING_DOWN=0

shutdown_all() {
  if [ "$SHUTTING_DOWN" -eq 1 ]; then
    return 0
  fi
  SHUTTING_DOWN=1
  log "Shutdown signal received — stopping Fastify API and Fiber nodes cleanly..."

  if [ -n "$API_PID" ] && kill -0 "$API_PID" 2>/dev/null; then
    kill -TERM "$API_PID" 2>/dev/null || true
    wait "$API_PID" 2>/dev/null || true
  fi

  if [ -f "$DB_PATH" ] && command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$DB_PATH" "PRAGMA wal_checkpoint(TRUNCATE);" >/dev/null 2>&1 || true
  fi

  for pid in "$FNN_A_PID" "$FNN_B_PID"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done

  for pid in "$FNN_A_PID" "$FNN_B_PID"; do
    if [ -n "$pid" ]; then
      wait "$pid" 2>/dev/null || true
    fi
  done

  log "Clean shutdown complete."
}

trap 'shutdown_all; exit 0' SIGTERM SIGINT

log "Starting fnn node-a (RPC 127.0.0.1:8227, P2P 8228)..."
"$FNN_BIN" -c "$NODE_A_DIR/config.yml" -d "$NODE_A_DIR" >> "$NODE_A_DIR/fnn.log" 2>&1 &
FNN_A_PID=$!

log "Starting fnn node-b (RPC 127.0.0.1:8229, P2P 8230)..."
"$FNN_BIN" -c "$NODE_B_DIR/config.yml" -d "$NODE_B_DIR" >> "$NODE_B_DIR/fnn.log" 2>&1 &
FNN_B_PID=$!

connect_local_peers() {
  local info_a chans_b peer_a addr_a resp
  for attempt in 1 2 3 4 5; do
    info_a="$(curl -fsS -m 5 -H 'content-type: application/json' \
      -d '{"id":1,"jsonrpc":"2.0","method":"node_info","params":[{}]}' \
      http://127.0.0.1:8227 || true)"
    chans_b="$(curl -fsS -m 5 -H 'content-type: application/json' \
      -d '{"id":1,"jsonrpc":"2.0","method":"list_channels","params":[{}]}' \
      http://127.0.0.1:8229 || true)"
    peer_a="$(node -e '
      const a = JSON.parse(process.argv[1] || "{}").result || {};
      const b = JSON.parse(process.argv[2] || "{}").result || {};
      const fromAddr = (a.addresses || []).map(x => String(x).split("/p2p/")[1]).find(Boolean);
      const fromChan = (b.channels || []).map(c => c.peer_id).find(Boolean);
      const pid = a.peer_id || fromAddr || fromChan || "";
      if (pid) console.log(pid);
    ' "$info_a" "$chans_b" 2>/dev/null || true)"
    if [ -n "$peer_a" ]; then
      break
    fi
    sleep 1
  done

  if [ -n "$peer_a" ]; then
    addr_a="/ip4/127.0.0.1/tcp/8228/p2p/$peer_a"
    log "Linking node-b -> node-a over loopback ($addr_a)..."
    resp="$(curl -fsS -m 10 -H 'content-type: application/json' \
      -d "{\"id\":1,\"jsonrpc\":\"2.0\",\"method\":\"connect_peer\",\"params\":[{\"address\":\"$addr_a\",\"save\":true}]}" \
      http://127.0.0.1:8229 2>&1 || true)"
    log "connect_peer response: $resp"
    sleep 3
  else
    log "WARN: Could not extract node-a peer_id (node_info keys: $(printf '%s' "$info_a" | head -c 240))"
  fi
}

wait_for_fnn "node-a" 8227
wait_for_fnn "node-b" 8229
connect_local_peers

export HOST="0.0.0.0"
export PORT="$PORT"
export PAYUNG_DATA_DIR="$DATA_DIR"
export DB_PATH="$DB_PATH"
export HUB_RPC_URL="http://127.0.0.1:8227"
export INSURER_RPC_URL="http://127.0.0.1:8229"

log "Starting Payung Fastify server on ${HOST}:${PORT} (db=${DB_PATH})..."
cd /app/server
node --import tsx src/server.ts &
API_PID=$!

# Monitor all critical processes; exit non-zero if any crashes so Render restarts cleanly
set +e
wait -n "$API_PID" "$FNN_A_PID" "$FNN_B_PID"
EXIT_CODE=$?
set -e

if [ "$SHUTTING_DOWN" -eq 0 ]; then
  log "ERROR: A managed process exited unexpectedly (code=$EXIT_CODE); shutting down container..."
  shutdown_all
  exit "$EXIT_CODE"
fi
