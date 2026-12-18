import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP_ROOT = path.join(SERVER_ROOT, ".vitest-tmp");

export function setupTestEnv(suiteName: string) {
  const unique = `${suiteName}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  const dir = path.join(TMP_ROOT, unique);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(dir, "payung-test.db");
  process.env.NODE_ENV = "test";
  process.env.PAYUNG_DATA_DIR = dir;
  process.env.DB_PATH = dbPath;
  process.env.CKB_PRIVATE_KEY = "0x" + "11".repeat(32);

  return {
    dir,
    dbPath,
    cleanup() {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {}
    },
  };
}
