// Static stand-in for the 3D block when WebGL is unavailable: an isometric titanium cube with
// orange seams and the ₿ cut into its left face.
const C = Math.cos(Math.PI / 6);

export function StillCube() {
  const s = 64;
  const cx = 250;
  const cy = 250;
  const P = (x: number, y: number, z: number) => [cx + (x - y) * s * C, cy + (x + y) * s * 0.5 - z * s] as const;
  const poly = (pts: ReadonlyArray<readonly [number, number]>) => pts.map((p) => p.join(",")).join(" ");
  const faces: string[] = [];
  const g = 0.05;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      // top (z = 3)
      faces.push(`<polygon points="${poly([P(i + g, j + g, 3), P(i + 1 - g, j + g, 3), P(i + 1 - g, j + 1 - g, 3), P(i + g, j + 1 - g, 3)])}" fill="url(#top)"/>`);
      // left face (y = 3)
      faces.push(`<polygon points="${poly([P(i + g, 3, 3 - j - g), P(i + 1 - g, 3, 3 - j - g), P(i + 1 - g, 3, 2 - j + g), P(i + g, 3, 2 - j + g)])}" fill="url(#left)"/>`);
      // right face (x = 3)
      faces.push(`<polygon points="${poly([P(3, i + g, 3 - j - g), P(3, i + 1 - g, 3 - j - g), P(3, i + 1 - g, 2 - j + g), P(3, i + g, 2 - j + g)])}" fill="url(#right)"/>`);
    }
  // Seam glow: the outline of the whole cube in orange underneath the cells.
  const outline = [
    `<polygon points="${poly([P(0, 0, 3), P(3, 0, 3), P(3, 3, 3), P(0, 3, 3)])}" fill="#f7931a"/>`,
    `<polygon points="${poly([P(0, 3, 3), P(3, 3, 3), P(3, 3, 0), P(0, 3, 0)])}" fill="#c46f0c"/>`,
    `<polygon points="${poly([P(3, 0, 3), P(3, 3, 3), P(3, 3, 0), P(3, 0, 0)])}" fill="#e0820f"/>`,
  ];
  // ₿ on the left face: a sheared text glyph matching the face's isometric plane.
  const [lx, ly] = P(1.5, 3, 1.5);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" role="img" aria-label="A machined titanium Bitcoin block">
    <defs>
      <linearGradient id="top" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d6d7da"/><stop offset="1" stop-color="#8f9297"/></linearGradient>
      <linearGradient id="left" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d7075"/><stop offset="1" stop-color="#3c3e42"/></linearGradient>
      <linearGradient id="right" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a9da2"/><stop offset="1" stop-color="#55585d"/></linearGradient>
      <radialGradient id="shadow"><stop offset="0" stop-color="#000" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="250" cy="440" rx="190" ry="26" fill="url(#shadow)"/>
    ${outline.join("")}${faces.join("")}
    <g transform="translate(${lx} ${ly}) matrix(${C} 0.5 0 1 0 0)">
      <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="150" fill="#f7931a" transform="rotate(14)" stroke="#1a1a1a" stroke-width="5" paint-order="stroke">₿</text>
    </g>
  </svg>`;
  return <div className="cube-still" dangerouslySetInnerHTML={{ __html: svg }} />;
}
