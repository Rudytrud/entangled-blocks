// Deterministic generation visual: a 3×3×3 lattice of machined cells drawn isometrically.
// Which cells exist, their finish, and the single lit (orange) cell all come from the
// generation fingerprint, so every generation is recognisable and anyone can regenerate it.

const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;

function bytes(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

type Cell = { x: number; y: number; z: number; i: number };

export function sigilSvg(fingerprint: string | null, size = 240, opts: { title?: string } = {}): string {
  const s = size / 6.2; // cell edge in px
  const cx = size / 2;
  const cy = size / 2 + s * 0.9;
  const pt = (x: number, y: number, z: number) => [cx + (x - y) * s * C30, cy + (x + y) * s * S30 - z * s] as const;
  const poly = (pts: ReadonlyArray<readonly [number, number]>) => pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

  const fp = fingerprint && /^[0-9a-f]{64}$/.test(fingerprint) ? fingerprint : null;
  const b = fp ? bytes(fp) : [];
  const all: Cell[] = [];
  for (let z = 0; z < 3; z++) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) all.push({ x, y, z, i: all.length });

  // Presence: 27 bits from the first 4 bytes; keep the core column so the form never collapses.
  let present = all.map((c) => (fp ? ((b[c.i >> 3] >> (c.i & 7)) & 1) === 1 || (c.x === 1 && c.y === 1) : true));
  if (fp && present.filter(Boolean).length < 12) present = present.map((p, i) => p || (b[4 + (i % 8)] & 1) === 1);
  const cells = all.filter((c) => present[c.i]);
  const lit = fp ? cells[b[8] % cells.length]?.i : -1;
  // Draw back to front.
  cells.sort((a, c) => a.x + a.y + a.z - (c.x + c.y + c.z) || a.z - c.z);

  const g = 0.06; // seam gap
  const parts: string[] = [];
  for (const c of cells) {
    const x0 = c.x + g, x1 = c.x + 1 - g, y0 = c.y + g, y1 = c.y + 1 - g, z0 = c.z + g, z1 = c.z + 1 - g;
    const isLit = c.i === lit;
    const tone = fp ? b[12 + (c.i % 20)] : 128;
    const topL = isLit ? 62 : 30 + Math.round((tone / 255) * 22); // lightness %
    const top = isLit ? `hsl(31 93% ${topL}%)` : `hsl(30 3% ${topL}%)`;
    const left = isLit ? "hsl(28 90% 38%)" : `hsl(30 2% ${Math.max(9, topL - 19)}%)`;
    const right = isLit ? "hsl(29 92% 48%)" : `hsl(30 2% ${Math.max(13, topL - 11)}%)`;
    const stroke = fp ? "#0A0A0A" : "#3a3a3a";
    const fillOp = fp ? "" : ` fill-opacity="0"`;
    parts.push(
      `<polygon points="${poly([pt(x0, y0, z1), pt(x1, y0, z1), pt(x1, y1, z1), pt(x0, y1, z1)])}" fill="${top}"${fillOp} stroke="${stroke}" stroke-width="1"/>`,
      `<polygon points="${poly([pt(x0, y1, z1), pt(x1, y1, z1), pt(x1, y1, z0), pt(x0, y1, z0)])}" fill="${left}"${fillOp} stroke="${stroke}" stroke-width="1"/>`,
      `<polygon points="${poly([pt(x1, y0, z1), pt(x1, y1, z1), pt(x1, y1, z0), pt(x1, y0, z0)])}" fill="${right}"${fillOp} stroke="${stroke}" stroke-width="1"/>`,
    );
  }
  const title = opts.title ? `<title>${opts.title.replace(/[<&>]/g, "")}</title>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img">${title}${parts.join("")}</svg>`;
}
