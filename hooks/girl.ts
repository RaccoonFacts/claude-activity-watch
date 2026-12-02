// Chibi anime girl — 16×20 pixel sprite, 16 cols × 10 Raster rows.
// Half-block: each Raster cell = top pixel (▀ fg) + bottom pixel (bg).
// State-based expressions: idle, tool (working), agent (excited), done (happy).

export const GIRL_W = 16
export const GIRL_H = 10   // Raster rows (10×2 = 20 pixel rows)

// Color palette  (0 = transparent / terminal default bg)
const PALETTE: Record<number, number> = {
  1:  0x151010,  // near-black outline
  2:  0xFFF0E0,  // skin (very pale, like reference)
  3:  0xD97757,  // hair vivid orange (Claude brand orange)
  4:  0xF5A060,  // hair highlight light orange
  5:  0xCC2030,  // iris dark red (matches reference character)
  6:  0x600008,  // pupil deep dark
  7:  0x2A3028,  // dark olive jacket (matches reference)
  8:  0xF0F0F8,  // shirt/white
  9:  0xFFB0C4,  // blush pink
  10: 0xF5E890,  // ahoge cream highlight (matches reference's cream streaks)
  11: 0xAA5030,  // hair shadow deeper orange-brown
}

// ── Shared head rows (0–6, same in every frame) ──────────────────
const H = [
  [0,0,0,0,0,0,1,3,10,1,0,0,0,0,0,0],  // 0  ahoge tip + cream highlight
  [0,0,0,0,0,1,3,10,3,3,1,0,0,0,0,0],  // 1  ahoge spread with cream streak
  [0,0,1,3,3,3,10,3,3,3,3,3,1,0,0,0],  // 2  hair top with cream streak (ref style)
  [0,1,3,3,3,3,2,2,2,3,10,3,3,1,0,0],  // 3  hair + forehead + cream streak right
  [3,3,3,2,2,2,2,2,2,2,2,2,3,3,0,0],   // 4  face wide, hair at sides
  [3,3,2,5,5,5,2,2,5,5,5,2,3,3,0,0],   // 5  big chibi eyes (dark red iris)
  [3,3,2,5,6,5,2,2,5,6,5,2,3,3,0,0],   // 6  pupils
]

// ── Blink head (replaces rows 5–6 of H) ─────────────────────────
const BLINK_H = [
  ...H.slice(0, 5),
  [3,3,2,1,1,1,2,2,1,1,1,2,3,3,0,0],   // 5  closed eyelash line
  [3,3,2,2,2,2,2,2,2,2,2,2,3,3,0,0],   // 6  closed eye
]

// ── Shared body rows (10–19, same across all states) ─────────────
const BODY = [
  [0,3,3,2,2,2,2,2,2,2,2,3,3,0,0,0],   // 10  jaw narrows
  [0,3,1,2,2,2,2,2,2,2,1,3,0,0,0,0],   // 11  lower jaw / neck top
  [3,1,0,1,2,2,2,2,2,2,1,0,1,3,0,0],   // 12  neck + side hair strands
  [3,1,7,7,7,8,8,8,7,7,7,7,1,3,0,0],   // 13  collar / jacket top
  [3,1,7,7,8,8,8,8,8,8,7,7,1,3,0,0],   // 14  shoulders, side hair ends
  [1,3,3,7,7,7,7,7,7,7,7,3,3,1,0,0],   // 15  upper body
  [0,1,7,7,7,7,7,7,7,7,7,7,1,0,0,0],   // 16  body
  [0,1,7,7,7,7,7,7,7,7,7,7,1,0,0,0],   // 17  body
  [0,0,1,7,7,7,7,7,7,7,7,1,0,0,0,0],   // 18  bottom
  [0,0,0,1,1,1,1,1,1,1,1,0,0,0,0,0],   // 19  edge
]

// ── Per-state face rows (7–9) + shared body ───────────────────────

// IDLE — neutral calm
const F_IDLE = [
  [3,3,9,5,5,5,2,2,5,5,5,9,3,3,0,0],   // 7  eye bottom + blush at cheeks
  [3,3,2,2,2,2,2,2,2,2,2,2,3,3,0,0],   // 8  neutral
  [3,3,2,2,2,2,2,2,2,2,2,2,3,3,0,0],   // 9  chin
  ...BODY,
]

// TOOL — working, pouty/annoyed (× marks above eyes, like reference gif)
const F_WORK = [
  [3,1,9,5,5,5,2,2,5,5,5,9,1,3,0,0],   // 7  × mark above each eye (annoyance marks)
  [3,3,2,2,2,2,1,1,2,2,2,2,3,3,0,0],   // 8  small pout line
  [3,3,2,2,2,2,2,2,2,2,2,2,3,3,0,0],   // 9  chin
  ...BODY,
]

// AGENT — excited, wide open mouth "O"
const F_AGENT = [
  [3,3,9,5,5,5,2,2,5,5,5,9,3,3,0,0],   // 7  eye bottom + blush
  [3,3,2,2,2,8,8,8,8,2,2,2,3,3,0,0],   // 8  open mouth wide
  [3,3,2,2,2,8,1,1,8,2,2,2,3,3,0,0],   // 9  open mouth bottom outline
  ...BODY,
]

// DONE — happy, wide smile
const F_DONE = [
  [3,3,9,5,5,5,2,2,5,5,5,9,3,3,0,0],   // 7  eye bottom + blush
  [3,3,2,2,8,8,8,8,8,8,2,2,3,3,0,0],   // 8  happy smile wide
  [3,3,2,2,1,2,2,2,2,2,1,2,3,3,0,0],   // 9  smile curve up at corners
  ...BODY,
]

// ── Encoder (unchanged) ──────────────────────────────────────────
function encode(rows: number[][]): string {
  const W = GIRL_W, H = GIRL_H
  const buf = new Uint32Array(W * H * 3)
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ti = rows[r * 2]?.[c] ?? 0
      const bi = rows[r * 2 + 1]?.[c] ?? 0
      const tc = ti !== 0 ? (PALETTE[ti] ?? 0) : 0
      const bc = bi !== 0 ? (PALETTE[bi] ?? 0) : 0
      const D = 0x01000000
      let cp: number, fg: number, bg: number
      if (ti === 0 && bi === 0)       { cp = 0x20;   fg = D;  bg = D  }
      else if (ti !== 0 && bi === 0)  { cp = 0x2580; fg = tc; bg = D  }
      else if (ti === 0 && bi !== 0)  { cp = 0x2584; fg = bc; bg = D  }
      else if (tc === bc)             { cp = 0x2588; fg = tc; bg = D  }
      else                            { cp = 0x2580; fg = tc; bg = bc }
      const idx = (r * W + c) * 3
      buf[idx] = cp; buf[idx + 1] = fg; buf[idx + 2] = bg
    }
  }
  return new Uint8Array(buf.buffer).toBase64()
}

function build(body: number[][]): string {
  return encode([...H, ...body])
}

// ── Exports ───────────────────────────────────────────────────────
export const STATE_FRAMES: { idle: string; tool: string; agent: string; done: string } = {
  idle:  build(F_IDLE),
  tool:  build(F_WORK),
  agent: build(F_AGENT),
  done:  build(F_DONE),
}

export const BLINK_FRAME: string = (() => {
  const rows = [...BLINK_H, ...F_IDLE]
  return encode(rows)
})()
