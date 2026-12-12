# QBLOCKS design system

Approved direction: a warm, light, premium technology product (Apple-style product reveal) for a Solana memecoin launchpad.
The physical Bitcoin coin is the hero; the cube appears only in the brand mark.

## Colour
| Token | Hex | Use |
|---|---|---|
| `--bg` | #F5F0EA | Page background |
| `--bg-2` | #EBE3DA | Secondary surfaces, footer, empty bars |
| `--surface` | #FBF8F4 / #FFFFFF | Panels, ledger, chart |
| `--ink` | #111111 | Text, primary buttons |
| `--ink-2` | #65615D | Supporting text |
| `--line` | #DCD4CB | Borders and rules |
| `--orange` | #F7931A | Bitcoin facts only (live block, Q of the wordmark, interval bar) |
| `--gold` | #C5A16B | The active generation only |
| `--silver` | #B9B9B7 | Completed generations (mini coins) |
| `--up` / `--down` | #2C7A4B / #B23A2A | Market performance, restrained |

## Type
Geist Sans throughout; Geist Mono only for hashes and addresses. Large editorial headlines (600, −0.04em), tabular numerals
for every live number. Sentence case everywhere; the hero eyebrow `BITCOIN × QUANTUM × SOLANA` is the single uppercase label.

## Layout
1440px max width, fluid gutter `clamp(20px, 4.4vw, 64px)`. Sections are separated by space and hairline rules; cards are
reserved for the live panel, generation cards, the verification ledger and side panels. Radii 8 / 12 / 18px. Soft warm shadows.

## Signature: the coin
`src/components/coin/coinParts.ts` builds the coin procedurally: Bitcoin face (raised ₿, engraved circuitry), reeded outer ring,
transmission glass, quantum wave field, circuit layer, Solana rear plate. `CoinCanvas.tsx` maps scroll progress (0–1 over a
pinned 330vh section, 250vh on phones) to five phases: assembled, rotate, reveal, apart, settle. Reduced motion and no-WebGL
devices get still renders of the same model (`public/hero`). Posters cover the canvas while WebGL loads.

## Motion
One spectacle (the coin). Elsewhere: a flash on a new block, a slide-in for a new generation card, gentle hovers. No particles,
no parallax backgrounds, no glowing borders.
