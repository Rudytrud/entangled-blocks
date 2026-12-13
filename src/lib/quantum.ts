import { config } from "./config";

// Quantum randomness providers. Every provider here is a genuine quantum source:
//  - anu-aqn     ANU Quantum Numbers (vacuum-fluctuation QRNG, AWS-hosted, API key)
//  - anu-legacy  qrng.anu.edu.au legacy JSON API (same lab, throttled, no key)
//  - curby-q     CU Boulder / NIST CURBy device-independent (Bell test) beacon, publicly traceable
//  - outshift-qrng  Cisco Outshift QRNG (vacuum-noise quantum hardware run by Cisco Research, API key)
// We never substitute classical randomness. If all providers fail, the caller marks the
// generation's quantum identity as pending and retries later.

export type QuantumProvider = "curby-q" | "anu-aqn" | "anu-legacy" | "outshift-qrng";

export type QuantumResult = {
  provider: QuantumProvider;
  valueHex: string; // at least 32 bytes
  providerRef: string | null;
  providerTime: Date | null;
  raw: Record<string, unknown>;
};

const HEX = /^[0-9a-f]+$/;

async function anu(url: string, headers: Record<string, string>, provider: QuantumProvider): Promise<QuantumResult> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 120).replace(/\s+/g, " ");
    throw new Error(`${provider}: HTTP ${res.status}${detail ? ` ${detail}` : ""}`);
  }
  const body = (await res.json()) as { success?: boolean; data?: unknown[]; type?: string };
  if (body.success === false || !Array.isArray(body.data) || body.data.length === 0) {
    throw new Error(`${provider}: no data in response`);
  }
  // uint8 responses are an array of bytes; hex responses are a single hex string.
  const isBytes = body.data.length >= 32 && body.data.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 255);
  const value = isBytes ? Buffer.from(body.data as number[]).toString("hex") : String(body.data[0]).toLowerCase();
  if (!HEX.test(value) || value.length < 64) throw new Error(`${provider}: unexpected value format`);
  return {
    provider,
    valueHex: value.slice(0, 64),
    providerRef: null,
    providerTime: new Date(),
    raw: { endpoint: url.replace(/\?.*$/, ""), type: body.type ?? null, data: isBytes ? body.data : [value] },
  };
}

async function fetchAnuAqn(): Promise<QuantumResult> {
  const key = config.anuApiKey;
  if (!key) throw new Error("anu-aqn: ANU_QRNG_API_KEY not set");
  return anu(
    // 32 single bytes: the AQN gateway rejects large hex block sizes.
    "https://api.quantumnumbers.anu.edu.au?length=32&type=uint8",
    { "x-api-key": key, accept: "application/json" },
    "anu-aqn",
  );
}

const OUTSHIFT_URL = "https://api.qrng.outshift.com/api/v1/random_numbers";

async function fetchOutshift(): Promise<QuantumResult> {
  const key = config.outshiftApiKey;
  if (!key) throw new Error("outshift-qrng: OUTSHIFT_QRNG_API_KEY not set");
  // One 256-bit block as a raw (not base64) bit string.
  const res = await fetch(OUTSHIFT_URL, {
    method: "POST",
    headers: { "x-id-api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ encoding: "raw", format: "binary", bits_per_block: 256, number_of_blocks: 1 }),
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 120).replace(/\s+/g, " ");
    throw new Error(`outshift-qrng: HTTP ${res.status}${detail ? ` ${detail}` : ""}`);
  }
  const body = (await res.json()) as { encoding?: string; random_numbers?: Array<{ binary?: string | null }> };
  let bits = String(body.random_numbers?.[0]?.binary ?? "").trim();
  if (body.encoding === "base64") bits = Buffer.from(bits, "base64").toString("utf8").trim();
  if (!/^[01]+$/.test(bits) || bits.length > 256) throw new Error("outshift-qrng: unexpected value format");
  // A numeric bit string can drop leading zeros; restore the full 256-bit width.
  bits = bits.padStart(256, "0");
  let hex = "";
  for (let i = 0; i < 256; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return {
    provider: "outshift-qrng",
    valueHex: hex,
    providerRef: null,
    providerTime: new Date(),
    raw: { endpoint: OUTSHIFT_URL, encoding: body.encoding ?? null, binary: bits },
  };
}

async function fetchAnuLegacy(): Promise<QuantumResult> {
  return anu(
    "https://qrng.anu.edu.au/API/jsonI.php?length=1&type=hex16&size=32",
    { accept: "application/json" },
    "anu-legacy",
  );
}

async function fetchCurbyQ(notBefore?: Date): Promise<QuantumResult> {
  const { DIRNGClient } = await import("@buff-beacon-project/curby-client");
  const client = DIRNGClient.create();
  // The CURBy client has no request timeout of its own.
  const round = await Promise.race([
    client.latest(),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("curby-q: timeout")), 12_000)),
  ]);
  if (!round || !round.isComplete || !round.isOk || !round.randomness) {
    throw new Error(`curby-q: latest round ${round?.round ?? "?"} not complete/valid (stage ${round?.stage ?? "?"})`);
  }
  const bytes = round.randomness.bytes();
  if (bytes.length < 32) throw new Error("curby-q: randomness shorter than 32 bytes");
  const rawTs = Number(round.randomness.timestamp);
  const ts = Number.isFinite(rawTs) ? new Date(rawTs * (rawTs < 1e12 ? 1000 : 1)) : null;
  if (!ts || Number.isNaN(ts.getTime())) throw new Error("curby-q: round has no valid timestamp");
  if (notBefore && ts.getTime() < notBefore.getTime() - 6 * 3600_000) {
    throw new Error("curby-q: latest round is too old");
  }
  const hex = Buffer.from(bytes).toString("hex");
  const pulseCid = round.pulses?.result?.cid ? String(round.pulses.result.cid) : null;
  return {
    provider: "curby-q",
    valueHex: hex,
    providerRef: `round ${round.round}${pulseCid ? ` · pulse ${pulseCid}` : ""}`,
    providerTime: ts,
    raw: { round: round.round, stage: round.stage, resultPulse: pulseCid, randomnessHex: hex },
  };
}

/**
 * Try providers in configured order. `isUsed` lets the caller reject a value that another
 * generation already consumed (a slow beacon can repeat its latest round).
 */
export async function obtainQuantum(opts: {
  notBefore?: Date;
  isUsed?: (valueHex: string) => Promise<boolean>;
}): Promise<{ result: QuantumResult | null; errors: string[] }> {
  const errors: string[] = [];
  for (const p of config.quantumProviders) {
    try {
      const r =
        p === "outshift-qrng"
          ? await fetchOutshift()
          : p === "anu-aqn"
            ? await fetchAnuAqn()
            : p === "anu-legacy"
              ? await fetchAnuLegacy()
              : await fetchCurbyQ(opts.notBefore);
      if (opts.isUsed && (await opts.isUsed(r.valueHex))) {
        errors.push(`${p}: value already used by another generation`);
        continue;
      }
      return { result: r, errors };
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { result: null, errors };
}

export const PROVIDER_INFO: Record<QuantumProvider, { name: string; url: string; verifiable: string }> = {
  "curby-q": {
    name: "CURBy-Q (CU Boulder / NIST)",
    url: "https://random.colorado.edu",
    verifiable:
      "Each round is published on CURBy's Twine hash chains with signed pulses; anyone can look up the round and check the value.",
  },
  "outshift-qrng": {
    name: "Cisco Outshift QRNG",
    url: "https://outshift.cisco.com/quantum-random-number-generator",
    verifiable:
      "Cisco Research measures quantum vacuum noise on its own hardware. The value is recorded as received; that it came from Cisco's device is Cisco's claim, not something we can prove.",
  },
  "anu-aqn": {
    name: "ANU Quantum Numbers",
    url: "https://quantumnumbers.anu.edu.au",
    verifiable:
      "ANU measures vacuum fluctuations. The value is recorded as received; that it came from ANU's device is ANU's claim, not something we can prove.",
  },
  "anu-legacy": {
    name: "ANU QRNG (legacy API)",
    url: "https://qrng.anu.edu.au",
    verifiable:
      "ANU measures vacuum fluctuations. The value is recorded as received; that it came from ANU's device is ANU's claim, not something we can prove.",
  },
};
