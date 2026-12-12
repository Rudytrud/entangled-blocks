import { createHash } from "node:crypto";
import { fail, json, noDb } from "@/lib/api";
import { config } from "@/lib/config";
import { q1 } from "@/lib/db";
import { allow } from "@/lib/ratelimit";
import { IMAGE_MAX_BYTES, launchFields, sniffImage } from "@/lib/validate";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Step 1 of a launch: validate the form, store the image and metadata, and return a metadata URI.
// With METADATA_STORAGE=pumpfun the old pump.fun IPFS upload is tried first (now defunct); otherwise
// reachable we host the metadata ourselves at /api/m/<id>.

async function uploadToPumpIpfs(
  image: Uint8Array,
  type: string,
  f: { name: string; symbol: string; description: string; website: string | null; twitter: string | null; telegram: string | null },
): Promise<{ metadataUri: string; image: string | null } | null> {
  try {
    const fd = new FormData();
    fd.append("file", new Blob([image as BlobPart], { type }), "image");
    fd.append("name", f.name);
    fd.append("symbol", f.symbol);
    fd.append("description", f.description);
    if (f.twitter) fd.append("twitter", f.twitter);
    if (f.telegram) fd.append("telegram", f.telegram);
    if (f.website) fd.append("website", f.website);
    fd.append("showName", "true");
    const res = await fetch("https://pump.fun/api/ipfs", { method: "POST", body: fd, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { metadataUri?: string; metadata?: { image?: string } };
    if (!body.metadataUri || !/^https:\/\//.test(body.metadataUri) || body.metadataUri.length > 200) return null;
    return { metadataUri: body.metadataUri, image: body.metadata?.image ?? null };
  } catch {
    return null;
  }
}

// Pinata (IPFS): used when PINATA_JWT is set. The image is pinned first, then the metadata JSON that
// points at it, both on the public IPFS network, so the coin's details outlive this site.
async function pinataUpload(blob: Blob, name: string): Promise<string | null> {
  const fd = new FormData();
  fd.append("file", blob, name);
  fd.append("network", "public");
  fd.append("name", name);
  const res = await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST",
    headers: { authorization: `Bearer ${config.pinataJwt}` },
    body: fd,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    console.error("pinata upload", res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const j = (await res.json()) as { data?: { cid?: string } };
  return j.data?.cid ?? null;
}
const ipfsUrl = (cid: string) => `${config.ipfsGateway}/${cid}`;

export async function POST(req: Request) {
  if (config.demoMode) return fail(403, "Launching is disabled in demo mode.");
  const nd = noDb();
  if (nd) return nd;
  if (!(await allow(req, "metadata", 12, 3600))) return fail(429, "Too many uploads from this connection. Try again in an hour.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "Send the form as multipart/form-data.");
  }
  const parsed = launchFields.safeParse({
    name: String(form.get("name") ?? ""),
    symbol: String(form.get("symbol") ?? ""),
    description: String(form.get("description") ?? ""),
    website: String(form.get("website") ?? ""),
    twitter: String(form.get("twitter") ?? ""),
    telegram: String(form.get("telegram") ?? ""),
  });
  if (!parsed.success) {
    const issues = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return json({ error: "Check the highlighted fields.", fields: issues }, { status: 422 });
  }
  const f = parsed.data;

  const file = form.get("image");
  if (!(file instanceof Blob) || file.size === 0) return json({ error: "Add a token image.", fields: { image: "Add an image" } }, { status: 422 });
  if (file.size > IMAGE_MAX_BYTES) return json({ error: "Image is larger than 4 MB.", fields: { image: "4 MB at most" } }, { status: 422 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return json({ error: "Use a PNG, JPEG, GIF or WebP image.", fields: { image: "PNG, JPEG, GIF or WebP" } }, { status: 422 });
  const sha = createHash("sha256").update(bytes).digest("hex");

  let pump = config.metadataStorage === "pumpfun" ? await uploadToPumpIpfs(bytes, type, f) : null;
  if (!pump && config.pinataJwt) {
    const ext = type.split("/")[1] ?? "png";
    const imgCid = await pinataUpload(new Blob([bytes as BlobPart], { type }), `${f.symbol}-${sha.slice(0, 12)}.${ext}`);
    if (imgCid) {
      const image = ipfsUrl(imgCid);
      const metaJson = {
        name: f.name,
        symbol: f.symbol,
        description: f.description,
        image,
        showName: true,
        createdOn: config.siteUrl,
        ...(f.twitter ? { twitter: f.twitter } : {}),
        ...(f.telegram ? { telegram: f.telegram } : {}),
        ...(f.website ? { website: f.website } : {}),
      };
      const metaCid = await pinataUpload(new Blob([JSON.stringify(metaJson)], { type: "application/json" }), `${f.symbol}-${sha.slice(0, 12)}.json`);
      if (metaCid) pump = { metadataUri: ipfsUrl(metaCid), image };
    }
  }

  const row = await q1<{ id: string }>(
    `insert into entangled.metadata_objects (image_bytes, image_type, image_sha256, ipfs_image, ipfs_metadata, json)
     values ($1,$2,$3,$4,$5,'{}'::jsonb) returning id`,
    [pump ? null : Buffer.from(bytes), type, sha, pump?.image ?? null, pump?.metadataUri ?? null],
  );
  const id = row!.id;
  const imageUrl = pump?.image ?? `${config.siteUrl}/api/m/${id}/image`;
  const meta = {
    name: f.name,
    symbol: f.symbol,
    description: f.description,
    image: imageUrl,
    showName: true,
    createdOn: config.siteUrl,
    ...(f.twitter ? { twitter: f.twitter } : {}),
    ...(f.telegram ? { telegram: f.telegram } : {}),
    ...(f.website ? { website: f.website } : {}),
  };
  await q1("update entangled.metadata_objects set json = $2 where id = $1", [id, meta]);
  const metadataUri = pump?.metadataUri ?? `${config.siteUrl}/api/m/${id}`;

  return json({
    metadataId: id,
    metadataUri,
    imageUrl,
    storage: pump ? (config.pinataJwt ? "IPFS (Pinata)" : "pump.fun IPFS") : "QBLOCKS",
    fields: f,
  });
}
