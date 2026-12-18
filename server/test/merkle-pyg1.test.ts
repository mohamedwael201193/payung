import { describe, it, expect, afterAll } from "vitest";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { setupTestEnv } from "./_test-env.ts";

const envHandle = setupTestEnv("merkle-pyg1");

const {
  h,
  unh,
  leafOf,
  merkleRoot,
  merkleProof,
  verifyMerkle,
  encodeAnchorCell,
  decodeAnchorCell,
  ANCHOR_CELL_BYTES,
} = await import("../src/oracle.ts");
const { closeDb } = await import("../src/db.ts");

afterAll(() => {
  closeDb();
  envHandle.cleanup();
});

function deterministicHashes(count: number, seed = "payung-slot"): string[] {
  return Array.from({ length: count }, (_, i) => h(sha256(utf8ToBytes(`${seed}:${i}`))));
}

function flipLastBit(hex: string): string {
  const bytes = unh(hex);
  bytes[bytes.length - 1] ^= 0x01;
  return h(bytes);
}

describe("Merkle tree (64-leaf epoch commitments) & PYG1 anchor cell codec", () => {
  const hashes64 = deterministicHashes(64);
  const root64 = merkleRoot(hashes64);

  it("constructs a deterministic 64-leaf Merkle root with 6-step proofs", () => {
    const again = merkleRoot(deterministicHashes(64));
    expect(root64).toMatch(/^0x[0-9a-f]{64}$/);
    expect(again).toBe(root64);
    expect(merkleProof(hashes64, 0)).toHaveLength(6);
  });

  it("verifies inclusion proof for leaf 0 (leftmost boundary)", () => {
    const proof = merkleProof(hashes64, 0);
    expect(verifyMerkle(hashes64[0], proof, root64)).toBe(true);
  });

  it("verifies inclusion proof for leaf 1 (first right sibling)", () => {
    const proof = merkleProof(hashes64, 1);
    expect(verifyMerkle(hashes64[1], proof, root64)).toBe(true);
  });

  it("verifies inclusion proof for leaf 31 (end of left subtree)", () => {
    const proof = merkleProof(hashes64, 31);
    expect(verifyMerkle(hashes64[31], proof, root64)).toBe(true);
  });

  it("verifies inclusion proof for leaf 32 (start of right subtree)", () => {
    const proof = merkleProof(hashes64, 32);
    expect(verifyMerkle(hashes64[32], proof, root64)).toBe(true);
  });

  it("verifies inclusion proof for leaf 63 (rightmost boundary)", () => {
    const proof = merkleProof(hashes64, 63);
    expect(verifyMerkle(hashes64[63], proof, root64)).toBe(true);
  });

  it("rejects inclusion proof when a single bit of the leaf paymentHash is flipped", () => {
    const proof = merkleProof(hashes64, 17);
    expect(verifyMerkle(flipLastBit(hashes64[17]), proof, root64)).toBe(false);
  });

  it("rejects inclusion proof when a single bit of any sibling hash is flipped", () => {
    const proof = merkleProof(hashes64, 42);
    for (let i = 0; i < proof.length; i++) {
      const tampered = proof.map((step, idx) => (idx === i ? { ...step, hash: flipLastBit(step.hash) } : step));
      expect(verifyMerkle(hashes64[42], tampered, root64)).toBe(false);
    }
  });

  it("rejects inclusion proof when a sibling position (left/right) is swapped", () => {
    const proof = merkleProof(hashes64, 19);
    const swapped = proof.map((step, idx) =>
      idx === 2 ? { ...step, position: step.position === "left" ? ("right" as const) : ("left" as const) } : step,
    );
    expect(verifyMerkle(hashes64[19], swapped, root64)).toBe(false);
  });

  it("rejects inclusion proof against a wrong Merkle root", () => {
    const proof = merkleProof(hashes64, 5);
    expect(verifyMerkle(hashes64[5], proof, flipLastBit(root64))).toBe(false);
  });

  it("handles odd and single-leaf trees via deterministic odd-leaf duplication", () => {
    for (const count of [1, 3, 5, 7]) {
      const hs = deterministicHashes(count, `odd-${count}`);
      const r = merkleRoot(hs);
      for (let i = 0; i < count; i++) {
        expect(verifyMerkle(hs[i], merkleProof(hs, i), r)).toBe(true);
      }
    }
  });

  it("enforces domain separation on leaf hashes (0x00 prefix)", () => {
    const raw = hashes64[0];
    const directSha = h(sha256(unh(raw)));
    expect(h(leafOf(raw))).not.toBe(directSha);
  });

  it("round-trips a 76-byte PYG1 anchor cell cleanly", () => {
    const pubkey = h(sha256(utf8ToBytes("oracle-pubkey-fixture")));
    const bytes = encodeAnchorCell(42, root64, pubkey);
    expect(bytes.length).toBe(ANCHOR_CELL_BYTES);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("PYG1");

    const decoded = decodeAnchorCell(bytes);
    expect(decoded.epochId).toBe(42);
    expect(decoded.epochIdBigInt).toBe(42n);
    expect(decoded.merkleRoot).toBe(root64);
    expect(decoded.oraclePubkey).toBe(pubkey);
  });

  it("rejects PYG1 anchor cell with bad magic header", () => {
    const pubkey = h(sha256(utf8ToBytes("oracle-pubkey-fixture")));
    const bytes = encodeAnchorCell(7, root64, pubkey);
    bytes[3] = "2".charCodeAt(0); // "PYG2"
    expect(() => decodeAnchorCell(bytes)).toThrow(/magic/i);
  });

  it("rejects PYG1 anchor cell with wrong byte length (75, 77, 0)", () => {
    const pubkey = h(sha256(utf8ToBytes("oracle-pubkey-fixture")));
    const valid = encodeAnchorCell(7, root64, pubkey);
    expect(() => decodeAnchorCell(valid.slice(0, 75))).toThrow(/length/i);
    expect(() => decodeAnchorCell(new Uint8Array([...valid, 0x00]))).toThrow(/length/i);
    expect(() => decodeAnchorCell(new Uint8Array(0))).toThrow(/length/i);
  });

  it("encodes and decodes u64 big-endian epochId boundary values accurately", () => {
    const pubkey = h(sha256(utf8ToBytes("oracle-pubkey-fixture")));
    const boundaries: bigint[] = [0n, 1n, 256n, 0x0000_0001_0000_0000n, BigInt(Number.MAX_SAFE_INTEGER), 0xffff_ffff_ffff_ffffn];
    for (const id of boundaries) {
      const encoded = encodeAnchorCell(id, root64, pubkey);
      // Verify big-endian byte order for 256n (0x0000000000000100)
      if (id === 256n) {
        expect(encoded[10]).toBe(1);
        expect(encoded[11]).toBe(0);
      }
      const decoded = decodeAnchorCell(encoded);
      expect(decoded.epochIdBigInt).toBe(id);
    }
    expect(() => encodeAnchorCell(-1n, root64, pubkey)).toThrow(/u64/i);
    expect(() => encodeAnchorCell(0x1_0000_0000_0000_0000n, root64, pubkey)).toThrow(/u64/i);
  });

  it("rejects invalid merkleRoot or oraclePubkey byte length in encodeAnchorCell", () => {
    const pubkey = h(sha256(utf8ToBytes("oracle-pubkey-fixture")));
    expect(() => encodeAnchorCell(1, "0x1234", pubkey)).toThrow(/32 bytes/i);
    expect(() => encodeAnchorCell(1, root64, "0xabcd")).toThrow(/32 bytes/i);
  });
});
