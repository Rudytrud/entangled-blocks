import { z } from "zod";

// Shared launch-form rules (used by the browser for instant feedback and by the server as the
// authority). Limits follow Pump.fun's own create form.

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "").trim();

function urlOn(hosts: string[] | null) {
  return z
    .string()
    .max(200)
    .transform(clean)
    .refine((v) => v === "" || safeUrl(v, hosts) !== null, {
      message: hosts ? `Use a link on ${hosts[0]}` : "Use a full https:// link",
    })
    .transform((v) => (v === "" ? null : safeUrl(v, hosts)));
}

export function safeUrl(v: string, hosts: string[] | null): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    if (hosts && !hosts.some((h) => u.hostname === h || u.hostname === `www.${h}`)) return null;
    if (!hosts && !/\./.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export const launchFields = z.object({
  name: z.string().transform(clean).pipe(z.string().min(1, "Enter a token name").max(32, "32 characters at most")),
  symbol: z
    .string()
    .transform((s) => clean(s).replace(/^\$/, "").toUpperCase())
    .pipe(
      z
        .string()
        .min(1, "Enter a ticker")
        .max(10, "10 characters at most")
        .regex(/^[A-Z0-9]+$/, "Letters and numbers only"),
    ),
  description: z.string().transform(clean).pipe(z.string().max(1000, "1,000 characters at most")),
  website: urlOn(null),
  twitter: urlOn(["x.com", "twitter.com"]),
  telegram: urlOn(["t.me", "telegram.me"]),
});

export type LaunchFields = z.output<typeof launchFields>;

export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** Sniffs the real type from magic bytes; never trusts the declared MIME type. */
export function sniffImage(b: Uint8Array): "image/png" | "image/jpeg" | "image/gif" | "image/webp" | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return "image/webp";
  return null;
}
