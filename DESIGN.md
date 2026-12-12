---
name: Entangled Blocks
world: machined-titanium (pinned by brief)
---

# Entangled Blocks design system

A Bitcoin block treated as a physical product: one machined titanium object, studio lit, opened up on scroll. Everything around it stays quiet, monochrome and precise. Orange means one thing: live, or lit from inside.

## Color

| Token | Value | Use |
|---|---|---|
| `--bg` | #0A0A0A | page ground |
| `--surface` | #141414 | panels, ledger, inputs-adjacent |
| `--text` | #F5F5F5 | primary text, primary button fill |
| `--muted` | #929292 | secondary text |
| `--faint` | #6B6B6B | labels, table heads, unavailable values |
| `--line` | #262626 | hairlines, borders |
| `--accent` | #F7931A | live status, fingerprints, focus rings, the lit cell. Never decoration. |
| `--ok` / `--warn` / `--err` | #8FD18F / #E7B85C / #FF8A7A | verification and form states only |

## Type

Geist Sans for every word; Geist Mono only for data: heights, hashes, addresses, times, prices (tabular numerals). Display 6rem max at -0.042em, weight 500. Headings balanced, sentence case, no eyebrows except the scroll-sequence step names (they label a real sequence).

## Shape and depth

4px radius on controls, 10px on panels and block tiles. Depth comes from the 3D scene and from material gradients on block tiles, not drop shadows. One primary button style (light fill), one ghost style.

## Components

* **Block tile**: generation height in mono, procedural lattice sigil, fingerprint and coin count; the open generation gets an orange border and warm radial light.
* **Ledger**: label/value rows for verification data, links to explorers inline, recompute action in the footer.
* **Sigil**: deterministic isometric 3×3×3 lattice from the fingerprint; one lit cell.
* **Data strip / kv rows**: hairline-divided cells, label above, mono value.

## Motion

One authored moment: the scroll sequence (cube rotates, camera approaches, cells part, orange links appear, camera passes through, cells line up as a chain, hand-off to the explorer). Scroll is never captured. Elsewhere motion only answers actions: new block slides into the rail, closing cube assembles once, hover lifts 2px. Reduced motion: still cube, sequence shown as a list.
