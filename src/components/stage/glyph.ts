// Draws the Bitcoin "₿" mark as strokes (no font dependency), tilted like the official logo.
export function bitcoinGlyphPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, h: number, tilt = 14) {
  const w = 0.6 * h;
  const t = 0.155 * h;
  const x0 = cx - w * 0.42;
  const y0 = cy - h / 2;
  const r1 = 0.235 * h;
  const r2 = 0.265 * h;
  const midY = y0 + 2 * r1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.translate(-cx, -cy);
  ctx.lineWidth = t;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.beginPath();
  // stem
  ctx.moveTo(x0, y0 - t / 2);
  ctx.lineTo(x0, y0 + h + t / 2);
  ctx.stroke();
  // top bowl
  ctx.beginPath();
  ctx.moveTo(x0 - t / 2, y0);
  ctx.lineTo(x0 + 0.5 * w - r1 * 0.2, y0);
  ctx.arc(x0 + 0.5 * w - r1 * 0.2, y0 + r1, r1, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x0, midY);
  ctx.stroke();
  // bottom bowl
  ctx.beginPath();
  ctx.moveTo(x0, midY);
  ctx.lineTo(x0 + 0.58 * w - r2 * 0.2, midY);
  ctx.arc(x0 + 0.58 * w - r2 * 0.2, midY + r2, r2, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x0 - t / 2, y0 + h);
  ctx.stroke();
  // the two ticks above and below
  const tick = 0.13 * h;
  ctx.lineWidth = t * 0.62;
  for (const dx of [0.1 * w, 0.42 * w]) {
    ctx.beginPath();
    ctx.moveTo(x0 + dx, y0 - tick - t / 2);
    ctx.lineTo(x0 + dx, y0);
    ctx.moveTo(x0 + dx, y0 + h);
    ctx.lineTo(x0 + dx, y0 + h + tick + t / 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The machined ₿: a dark chamfer, a thin lit lip, and an orange floor lit from inside the block.
 * Returns a square canvas, transparent outside the cut.
 */
export function machinedGlyphCanvas(size = 1024): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;
  const h = size * 0.46;

  // Each pass redraws the glyph slightly larger or offset: chamfer, lips, lit floor.
  const pass = (color: string, grow: number, dx = 0, dy = 0, blur = 0, glow?: string) => {
    ctx.save();
    ctx.strokeStyle = color;
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = blur;
    }
    ctx.translate(dx, dy);
    const scale = 1 + grow;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    bitcoinGlyphPath(ctx, cx, cy, h);
    ctx.restore();
  };
  pass("#0b0b0b", 0.075); // chamfer shadow
  pass("#c8c9cc", 0.04, -size * 0.003, -size * 0.003); // lit upper lip of the cut
  pass("#1e1e1e", 0.04, size * 0.003, size * 0.003); // shadowed lower lip
  pass("#3a2410", 0.012); // dark wall of the recess
  pass("#9a520d", -0.01, 0, 0, size * 0.008, "rgba(247,147,26,0.35)"); // floor, lit from inside
  pass("#d9801a", -0.075); // brightest line at the centre of the floor
  return c;
}

/** Fine horizontal brushing, used as a roughness and bump map for the titanium. */
export function brushedCanvas(size = 512, seed = 7): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "rgb(120,120,120)";
  ctx.fillRect(0, 0, size, size);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * 6; i++) {
    const y = rnd() * size;
    const v = 105 + rnd() * 45;
    ctx.strokeStyle = `rgba(${v},${v},${v},${0.12 + rnd() * 0.16})`;
    ctx.lineWidth = 0.5 + rnd() * 1.2;
    ctx.beginPath();
    const x = rnd() * size;
    const len = size * (0.2 + rnd() * 0.9);
    ctx.moveTo(x - len / 2, y);
    ctx.lineTo(x + len / 2, y + (rnd() - 0.5) * 0.6);
    ctx.stroke();
  }
  return c;
}
