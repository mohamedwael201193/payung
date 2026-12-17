import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = process.env.PAYUNG_DATA_DIR || path.join(SERVER_DIR, "data");
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

function loadDotEnv(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  return out;
}

// process.env wins; a dotenv file only fills keys that are MISSING. A missing file is fine.
const ENV_FILE = process.env.ENV_PATH || process.env.PAYUNG_ENV_FILE || "/workspace/fiber-hackathon/.env";
let fileEnv: Record<string, string> = {};
try { fileEnv = loadDotEnv(ENV_FILE); } catch { fileEnv = {}; }
export function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fileEnv[name] ?? fallback;
  if (v === undefined) throw new Error("Missing env var " + name);
  return v;
}

export const CONFIG = {
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || "127.0.0.1",
  hubRpc: process.env.HUB_RPC_URL || "http://127.0.0.1:8227",
  insurerRpc: process.env.INSURER_RPC_URL || "http://127.0.0.1:8229",
  ckbRpc: process.env.CKB_RPC_URL || fileEnv.CKB_RPC_URL || "https://testnet.ckbapp.dev/",
  explorer: "https://testnet.explorer.nervos.org",
  thresholdMm: 2.0,
  premiumCkb: 7, // default/base premium (used when no forecast probability is available)
  payoutCkb: 65,
  epochSize: 64,
  insurerPubkey: "03caaded211b090e5cab1d25a779750516f9d9eed572a3ca007296cd70e892dd40",
  hubPubkey: "033dd99433488e580da58d34b5524aef7978911dde0679498f22efbbf8bd5982e5",
  pqcCloseProofTx: "0x39a988e94b2d4220f7a548967e891649e7ceb17fef5aaf6f8908949b680c3096",
};
export const explorerTx = (h: string) => CONFIG.explorer + "/transaction/" + h;
export const CKB = 100_000_000n;
export const ckbToHex = (ckb: number) => "0x" + (BigInt(Math.round(ckb * 1e8))).toString(16);
export const hexToCkb = (h: string | null | undefined) => (h ? Number(BigInt(h)) / 1e8 : 0);
