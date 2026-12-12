import { q1 } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("not found", { status: 404 });
  const r = await q1<{ image_bytes: Buffer | null; image_type: string | null; ipfs_image: string | null }>(
    "select image_bytes, image_type, ipfs_image from entangled.metadata_objects where id = $1",
    [id],
  );
  if (!r) return new Response("not found", { status: 404 });
  if (!r.image_bytes && r.ipfs_image) return Response.redirect(r.ipfs_image, 302);
  if (!r.image_bytes || !r.image_type) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(r.image_bytes), {
    headers: {
      "content-type": r.image_type,
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'",
      "access-control-allow-origin": "*",
    },
  });
}
