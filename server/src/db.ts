import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./env.ts";

// Persistent on-disk database. Never ":memory:", never /tmp. Override with DB_PATH (e.g. a mounted disk on the host).
export function assertValidDbPath(dbPath: string): string {
  const resolved = dbPath === ":memory:" ? ":memory:" : path.resolve(dbPath);
  if (resolved === ":memory:" || resolved.startsWith("/tmp/") || resolved.includes(":memory:")) {
    throw new Error("DB_PATH must be a persistent file path (not :memory: or /tmp)");
  }
  return resolved;
}
export const DB_PATH = assertValidDbPath(process.env.DB_PATH || path.join(DATA_DIR, "payung.db"));
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true, mode: 0o700 });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
// Idempotent schema: only CREATE ... IF NOT EXISTS. Nothing is ever dropped or truncated at startup.
db.exec(`
CREATE TABLE IF NOT EXISTS rpc_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, node TEXT NOT NULL, method TEXT NOT NULL,
  duration_ms REAL NOT NULL, ok INTEGER NOT NULL, request TEXT, response TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS epochs (
  epoch_id INTEGER PRIMARY KEY, merkle_root TEXT NOT NULL, oracle_pubkey TEXT NOT NULL,
  anchor_tx_hash TEXT, confirmed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS slots (
  epoch_id INTEGER NOT NULL REFERENCES epochs(epoch_id), idx INTEGER NOT NULL, preimage TEXT NOT NULL, payment_hash TEXT NOT NULL UNIQUE,
  policy_id TEXT, PRIMARY KEY (epoch_id, idx));
CREATE TABLE IF NOT EXISTS policies (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_policies_status ON policies(status);
CREATE TABLE IF NOT EXISTS pqc_sweeps (
  tx_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, amount_ckb REAL NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS l1_claims (
  policy_id TEXT PRIMARY KEY, payout_address TEXT NOT NULL, payout_lock_hash TEXT NOT NULL,
  amount_ckb REAL NOT NULL, tx_hash TEXT NOT NULL, claimed_at TEXT NOT NULL,
  is_replay INTEGER NOT NULL DEFAULT 0, client_ip TEXT);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`);
try { fs.chmodSync(DB_PATH, 0o600); } catch {}

export function kvGet(k: string): string | null {
  const r = db.prepare("SELECT v FROM kv WHERE k = ?").get(k) as any;
  return r ? String(r.v) : null;
}
export function kvSet(k: string, v: string) {
  db.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(k, v);
}

let closed = false;
/** Checkpoint the WAL into the main file and close cleanly. Safe to call more than once. */
export function closeDb() {
  if (closed) return;
  closed = true;
  try { db.exec("PRAGMA wal_checkpoint(TRUNCATE);"); } catch (e) { console.error("wal_checkpoint failed", e); }
  try { db.close(); } catch {}
}
