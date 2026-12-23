import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { encryptToken, decryptToken, generateEncryptionKey, TokenCryptoError } from "../lib/crypto/tokenCrypto";

describe("tokenCrypto (AES-256-GCM)", () => {
  it("round-trips a secret with a valid key", () => {
    const key = generateEncryptionKey();
    const secret = "ya29.a0AfH6SMC_test_refresh_token_value";
    const encrypted = encryptToken(secret, key);
    expect(encrypted).not.toContain(secret);
    expect(decryptToken(encrypted, key)).toBe(secret);
  });

  it("produces a different ciphertext each time (random IV) for the same plaintext", () => {
    const key = generateEncryptionKey();
    const a = encryptToken("same-secret", key);
    const b = encryptToken("same-secret", key);
    expect(a).not.toBe(b);
    expect(decryptToken(a, key)).toBe("same-secret");
    expect(decryptToken(b, key)).toBe("same-secret");
  });

  it("detects tampering with the ciphertext", () => {
    const key = generateEncryptionKey();
    const encrypted = encryptToken("tamper-me", key);
    const buf = Buffer.from(encrypted, "base64");
    buf[buf.length - 1] = buf[buf.length - 1]! ^ 0xff;
    const tampered = buf.toString("base64");
    expect(() => decryptToken(tampered, key)).toThrow(TokenCryptoError);
  });

  it("rejects decryption with the wrong key", () => {
    const key = generateEncryptionKey();
    const wrongKey = generateEncryptionKey();
    const encrypted = encryptToken("secret-value", key);
    expect(() => decryptToken(encrypted, wrongKey)).toThrow(TokenCryptoError);
  });

  it("rejects a key that is not exactly 32 bytes", () => {
    const shortKey = Buffer.from("too-short").toString("base64");
    expect(() => encryptToken("x", shortKey)).toThrow(TokenCryptoError);
  });

  it("rejects malformed/garbage stored values instead of crashing", () => {
    const key = generateEncryptionKey();
    expect(() => decryptToken("not-even-base64-encrypted-data", key)).toThrow(TokenCryptoError);
    expect(() => decryptToken(Buffer.from("short").toString("base64"), key)).toThrow(TokenCryptoError);
  });

  it("rejects an unknown version prefix", () => {
    const key = generateEncryptionKey();
    const encrypted = encryptToken("secret", key);
    const buf = Buffer.from(encrypted, "base64");
    buf.write("v9", 0, "utf-8");
    expect(() => decryptToken(buf.toString("base64"), key)).toThrow(/version/);
  });
});
