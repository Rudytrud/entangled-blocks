import { intParam } from "@/lib/api";
import { q1 } from "@/lib/db";
import { sigilSvg } from "@/lib/sigil";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ height: string }> }) {
  const h = intParam((await ctx.params).height);
  if (h == null) return new Response("bad height", { status: 400 });
  const g = await q1<{ fingerprint: string | null }>("select fingerprint from entangled.generations where height = $1", [h]);
  if (!g) return new Response("not found", { status: 404 });
  return new Response(sigilSvg(g.fingerprint, 480, { title: `Generation ${h}` }), {
    headers: {
      "content-type": "image/svg+xml",
      "cache-control": g.fingerprint ? "public, max-age=86400" : "no-store",
    },
  });
}
