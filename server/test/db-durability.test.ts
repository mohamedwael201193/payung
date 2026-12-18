import { describe, it, expect, afterAll } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setupTestEnv } from "./_test-env.ts";

const envHandle = setupTestEnv("db-durability");

const { db, DB_PATH, kvGet, kvSet, closeDb, assertValidDbPath } = await import("../src/db.ts");

afterAll(() => {
  closeDb();
  envHandle.cleanup();
});

describe("SQLite WAL durability, schema constraints & DB_PATH safety guard", () => {
  it("enables WAL journal mode, FULL synchronous mode, and foreign_keys = 1", () => {
    const jm = db.prepare("PRAGMA journal_mode;").get() as any;
    const fk = db.prepare("PRAGMA foreign_keys;").get() as any;
    const sync = db.prepare("PRAGMA synchronous;").get() as any;
    expect(String(jm.journal_mode).toLowerCase()).toBe("wal");
    expect(Number(fk.foreign_keys)).toBe(1);
    expect(Number(sync.synchronous)).toBe(2); // FULL
  });

  it("enforces UNIQUE primary key on l1_claims(policy_id)", () => {
    const stmt = db.prepare(
      "INSERT INTO l1_claims (policy_id, payout_address, payout_lock_hash, amount_ckb, tx_hash, claimed_at, is_replay, client_ip) VALUES (?,?,?,?,?,?,?,?)",
    );
    stmt.run("PYG-UNIQ1", "ckt1addr1", "0x" + "11".repeat(32), 65, "0x" + "aa".repeat(32), new Date().toISOString(), 0, "127.0.0.1");
    expect(() =>
      stmt.run("PYG-UNIQ1", "ckt1addr2", "0x" + "22".repeat(32), 65, "0x" + "bb".repeat(32), new Date().toISOString(), 0, "127.0.0.1"),
    ).toThrow(/UNIQUE|PRIMARY KEY/i);
  });

  it("supports kvSet / kvGet upsert cleanly", () => {
    kvSet("test_key", "v1");
    expect(kvGet("test_key")).toBe("v1");
    kvSet("test_key", "v2");
    expect(kvGet("test_key")).toBe("v2");
    expect(kvGet("missing_key")).toBeNull();
  });

  it("rejects :memory: and /tmp/ paths in assertValidDbPath", () => {
    expect(() => assertValidDbPath(":memory:")).toThrow(/persistent/i);
    expect(() => assertValidDbPath("file::memory:?cache=shared")).toThrow(/persistent/i);
    expect(() => assertValidDbPath("/tmp/payung.db")).toThrow(/persistent/i);
    expect(() => assertValidDbPath("/tmp/nested/payung.db")).toThrow(/persistent/i);
  });

  it("refuses module startup when DB_PATH points to /tmp/ in a subprocess", () => {
    const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const res = spawnSync(
      process.execPath,
      ["--import", "tsx", "-e", "import('./src/db.ts')"],
      {
        cwd: serverDir,
        env: { ...process.env, DB_PATH: "/tmp/forbidden-payung.db", PAYUNG_DATA_DIR: envHandle.dir },
        encoding: "utf8",
      },
    );
    expect(res.status).not.toBe(0);
    expect(res.stderr).toMatch(/persistent file path/i);
  });

  it("persists policies, l1_claims, and kv rows across WAL checkpoint, close, and fresh reopen", () => {
    const policyId = "PYG-DURABLE1";
    const now = new Date().toISOString();
    db.prepare("INSERT INTO policies (id, created_at, status, pinned, data) VALUES (?,?,?,?,?)").run(
      policyId,
      now,
      "PAID",
      1,
      JSON.stringify({ id: policyId, status: "PAID", payoutCkb: 65 }),
    );
    db.prepare(
      "INSERT INTO l1_claims (policy_id, payout_address, payout_lock_hash, amount_ckb, tx_hash, claimed_at, is_replay, client_ip) VALUES (?,?,?,?,?,?,?,?)",
    ).run(policyId, "ckt1durable", "0x" + "33".repeat(32), 65, "0x" + "cc".repeat(32), now, 1, "10.0.0.9");
    kvSet("durability_marker", "persisted-ok");

    closeDb();

    const reopened = new DatabaseSync(DB_PATH);
    try {
      const pol = reopened.prepare("SELECT status, data FROM policies WHERE id = ?").get(policyId) as any;
      const claim = reopened.prepare("SELECT tx_hash, amount_ckb FROM l1_claims WHERE policy_id = ?").get(policyId) as any;
      const kv = reopened.prepare("SELECT v FROM kv WHERE k = ?").get("durability_marker") as any;

      expect(pol?.status).toBe("PAID");
      expect(JSON.parse(pol.data).payoutCkb).toBe(65);
      expect(claim?.tx_hash).toBe("0x" + "cc".repeat(32));
      expect(Number(claim?.amount_ckb)).toBe(65);
      expect(kv?.v).toBe("persisted-ok");
    } finally {
      reopened.close();
    }
  });
});
