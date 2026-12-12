import { FINGERPRINT_DOMAIN, FINGERPRINT_VERSION } from "./config";

// fingerprint = SHA-256( utf8(DOMAIN) || 0x00 || blockHash(32 bytes, as displayed) || quantumValue(bytes) )
// Every input is public and stored, so anyone can recompute it. Isomorphic: Node and browser.

export { FINGERPRINT_DOMAIN, FINGERPRINT_VERSION };

export function hexToBytes(hex: string): Uint8Array {
  if (!/^([0-9a-f]{2})+$/.test(hex)) throw new Error("invalid hex");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function fingerprintPreimage(blockHash: string, quantumHex: string): Uint8Array {
  const domain = new TextEncoder().encode(FINGERPRINT_DOMAIN);
  const bh = hexToBytes(blockHash);
  const qv = hexToBytes(quantumHex);
  const buf = new Uint8Array(domain.length + 1 + bh.length + qv.length);
  buf.set(domain, 0);
  buf[domain.length] = 0;
  buf.set(bh, domain.length + 1);
  buf.set(qv, domain.length + 1 + bh.length);
  return buf;
}

export async function computeFingerprint(blockHash: string, quantumHex: string): Promise<string> {
  const pre = fingerprintPreimage(blockHash, quantumHex);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", pre as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

/** Shell one-liner anyone can paste to reproduce a fingerprint. */
export function reproduceCommand(blockHash: string, quantumHex: string): string {
  return `{ printf '${FINGERPRINT_DOMAIN}'; printf '\\x00'; echo -n ${blockHash}${quantumHex} | xxd -r -p; } | sha256sum`;
}
