import { intParam } from "@/lib/api";
import { getProof } from "@/lib/queries";

export const dynamic = "force-dynamic";

// Download the committed document (?format=json) or the OpenTimestamps proof (?format=ots).
// Verify locally with:  ots verify -d <sha256 of commitment json> generation-<h>.ots
export async function GET(req: Request, ctx: { params: Promise<{ height: string }> }) {
  const h = intParam((await ctx.params).height);
  if (h == null) return new Response("bad height", { status: 400 });
  const p = await getProof(h);
  if (!p) return new Response("No timestamp for this generation yet", { status: 404 });
  const format = new URL(req.url).searchParams.get("format");
  if (format === "ots") {
    if (!p.ots_base64) return new Response("Proof not available yet", { status: 404 });
    return new Response(Buffer.from(p.ots_base64, "base64"), {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="generation-${h}.json.ots"`,
        "cache-control": "no-store",
      },
    });
  }
  // Serve the exact canonical bytes that were hashed.
  const body = typeof p.commitment_json === "string" ? p.commitment_json : JSON.stringify(p.commitment_json);
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="generation-${h}.json"`,
      "cache-control": "no-store",
    },
  });
}
