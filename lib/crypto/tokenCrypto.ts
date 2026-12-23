// lib/crypto/tokenCrypto.ts
// AES-256-GCM encrypt/decrypt for any third-party credential at rest
// (Google Search Console refresh/access tokens, SE Ranking API key).
// Pure Node crypto, no framework imports, fully unit-testable without
// network or a database.
//
// Stored format: base64("v1" + iv(12) + authTag(16) + ciphertext), so the
// version prefix lets us change the scheme later without an ambiguous
// migration. iv and authTag are fixed-length and travel with the ciphertext
// so a single TEXT column is enough to store everything needed to decrypt.

import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96-bit nonce, the GCM-recommended size
const AUTH_TAG_LENGTH = 16;
const VERSION_PREFIX = Buffer.from("v1", "utf-8"); // 2 bytes

export class TokenCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenCryptoError";
  }
}

function loadKey(base64Key: string): Buffer {
  let key: Buffer;
  try {
    key = Buffer.from(base64Key, "base64");
  } catch {
    throw new TokenCryptoError("TOKEN_ENCRYPTION_KEY is not valid base64.");
  }
  if (key.length !== 32) {
    throw new TokenCryptoError(
      `TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM, got ${key.length}.`
    );
  }
  return key;
}

/** Encrypts a plaintext secret (e.g. a refresh token) for storage in a TEXT column. */
export function encryptToken(plaintext: string, base64Key: string): string {
  const key = loadKey(base64Key);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf-8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new TokenCryptoError("Unexpected auth tag length from AES-256-GCM.");
  }
  return Buffer.concat([VERSION_PREFIX, iv, authTag, ciphertext]).toString("base64");
}

/** Decrypts a value produced by encryptToken. Throws TokenCryptoError on any
 *  tamper, wrong key, or malformed input — callers should treat that as
 *  "credential is unusable", not retry with the same ciphertext. */
export function decryptToken(stored: string, base64Key: string): string {
  const key = loadKey(base64Key);
  let buf: Buffer;
  try {
    buf = Buffer.from(stored, "base64");
  } catch {
    throw new TokenCryptoError("Stored value is not valid base64.");
  }

  const minLength = VERSION_PREFIX.length + IV_LENGTH + AUTH_TAG_LENGTH;
  if (buf.length < minLength) {
    throw new TokenCryptoError("Stored value is too short to be a valid encrypted token.");
  }

  const version = buf.subarray(0, VERSION_PREFIX.length);
  if (!version.equals(VERSION_PREFIX)) {
    throw new TokenCryptoError(`Unsupported encrypted-token version: "${version.toString("utf-8")}".`);
  }

  const iv = buf.subarray(VERSION_PREFIX.length, VERSION_PREFIX.length + IV_LENGTH);
  const authTag = buf.subarray(
    VERSION_PREFIX.length + IV_LENGTH,
    VERSION_PREFIX.length + IV_LENGTH + AUTH_TAG_LENGTH
  );
  const ciphertext = buf.subarray(VERSION_PREFIX.length + IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  try {
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString("utf-8");
  } catch {
    // GCM auth-tag mismatch throws here — this is the tamper-detection path.
    throw new TokenCryptoError("Decryption failed: ciphertext/auth tag mismatch (tampered, truncated, or wrong key).");
  }
}

/** Generates a fresh base64-encoded 32-byte key, for `npm run` setup scripts / docs. */
export function generateEncryptionKey(): string {
  return crypto.randomBytes(32).toString("base64");
}
