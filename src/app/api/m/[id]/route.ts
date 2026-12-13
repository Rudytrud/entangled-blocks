import { q1 } from "@/lib/db";

export const dynamic = "force-dynamic";

// Self-hosted token metadata (Metaplex-style JSON) for launches whose IPFS upload was unavailable.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("not found", { status: 404 });
  const r = await q1<{ json: unknown }>("select json from entangled.metadata_objects where id = $1", [id]);
  if (!r) return new Response("not found", { status: 404 });
  return new Response(JSON.stringify(r.json), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "vercel-cdn-cache-control": "max-age=31536000",
      "access-control-allow-origin": "*",
    },
  });
}
