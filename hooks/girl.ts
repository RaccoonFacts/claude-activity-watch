// Pixel art catgirl for terminal Raster rendering.
// Half-block technique: each Raster cell = 2 vertical pixels.
// Grid is 16px wide × 18px tall → 16 cols × 9 Raster rows.

export const GIRL_W = 16
export const GIRL_H = 9   // Raster rows (9 × 2 = 18 pixel rows)

// 0 = transparent (terminal default bg)
const PALETTE: Record<number, number> = {
  1:  0x1A1A2E,  // outline
  2:  0xFFD0A0,  // skin
  3:  0xD97757,  // hair — Claude orange
  4:  0xB85E37,  // hair shadow
  5:  0x4FC3F7,  // eye iris
  6:  0x0D47A1,  // pupil
  7:  0xFFFFFF,  // white
  8:  0x1E3A8A,  // navy uniform
  9:  0xEC4899,  // bow pink
  10: 0xFFB0C8,  // ear inner
  11: 0xFFB0B0,  // blush
}

// ── Pixel rows ───────────────────────────────────────────────────
// Shared base rows (body/ears/hair never changes between states)
const E0  = [0,0,1,3,3,1,0,0,0,0,1,3,3,1,0,0]   // ear tips
const E1  = [0,1,3,10,3,1,0,0,0,0,1,3,10,3,1,0]  // ear inner
const E2  = [0,1,3,3,3,1,1,1,1,1,1,3,3,3,1,0]    // ear base
const H3  = [1,3,3,3,3,3,3,3,3,3,3,3,3,3,3,1]    // head top
const H4  = [1,3,3,2,2,2,2,2,2,2,2,2,2,3,3,1]    // forehead
const F7  = [1,3,2,2,2,2,11,2,2,11,2,2,2,2,3,1]  // blush
const F8  = [1,3,2,2,2,2,2,7,7,2,2,2,2,2,3,1]    // smile
const F9  = [0,1,3,4,2,2,2,2,2,2,2,2,4,3,1,0]    // jaw
const N10 = [0,0,1,2,2,2,2,2,2,2,2,2,2,1,0,0]    // neck
const B11 = [0,1,9,9,9,9,9,9,9,9,9,9,9,9,1,0]    // bow collar
const U12 = [1,8,8,8,8,8,8,8,8,8,8,8,8,8,8,1]    // uniform
const U13 = [1,8,8,7,7,7,7,7,7,7,7,7,7,8,8,1]    // white shirt
const U14 = [1,8,8,8,8,8,8,8,8,8,8,8,8,8,8,1]    // uniform
const SK6 = [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0]    // skirt top
const SK7 = [0,0,1,8,8,8,8,8,8,8,8,8,8,1,0,0]    // skirt bottom

// Eye variants (rows 5–6)
const EYES_OPEN  = [[1,3,2,5,5,2,2,2,2,2,2,5,5,2,3,1],[1,3,2,5,6,2,2,2,2,2,2,5,6,2,3,1]]
const EYES_BLINK = [[1,3,2,2,2,2,2,2,2,2,2,2,2,2,3,1],[1,3,2,1,1,2,2,2,2,2,2,1,1,2,3,1]]
const EYES_SQUINT= [[1,3,2,2,5,2,2,2,2,2,2,5,2,2,3,1],[1,3,2,2,6,2,2,2,2,2,2,6,2,2,3,1]]
const EYES_STAR  = [[1,3,2,5,5,5,2,2,2,2,5,5,5,2,3,1],[1,3,2,5,7,5,2,2,2,2,5,7,5,2,3,1]]
const EYES_HAPPY = [[1,3,2,2,5,5,2,2,2,2,5,5,2,2,3,1],[1,3,2,5,5,2,2,2,2,2,2,5,5,2,3,1]]
const EYES_WINK  = [[1,3,2,2,5,5,2,2,2,2,1,1,2,2,3,1],[1,3,2,5,5,2,2,2,2,2,2,2,2,2,3,1]]

// Arm variants (row 15)
const ARMS_REST  = [1,8,8,8,1,0,0,0,0,0,0,1,8,8,8,1]
const ARMS_TYPE  = [1,8,8,8,8,8,8,8,8,8,8,8,8,8,8,1]
const ARMS_UP    = [8,1,0,0,0,0,0,8,8,8,0,0,0,0,1,8]
const ARMS_WAVE  = [1,8,8,8,1,0,0,0,0,0,0,0,8,8,8,1]

// ── Encoder ──────────────────────────────────────────────────────
function encode(rows: number[][]): string {
  const W = GIRL_W, H = GIRL_H
  const buf = new Uint32Array(W * H * 3)
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ti = rows[r * 2]?.[c] ?? 0
      const bi = rows[r * 2 + 1]?.[c] ?? 0
      const tc = ti !== 0 ? (PALETTE[ti] ?? 0) : 0
      const bc = bi !== 0 ? (PALETTE[bi] ?? 0) : 0
      const DEFAULT = 0x01000000
      let cp: number, fg: number, bg: number
      if (ti === 0 && bi === 0)       { cp = 0x20;   fg = DEFAULT; bg = DEFAULT }
      else if (ti !== 0 && bi === 0)  { cp = 0x2580; fg = tc;      bg = DEFAULT }
      else if (ti === 0 && bi !== 0)  { cp = 0x2584; fg = bc;      bg = DEFAULT }
      else if (tc === bc)             { cp = 0x2588; fg = tc;      bg = DEFAULT }
      else                            { cp = 0x2580; fg = tc;      bg = bc      }
      const idx = (r * W + c) * 3
      buf[idx] = cp; buf[idx + 1] = fg; buf[idx + 2] = bg
    }
  }
  return new Uint8Array(buf.buffer).toBase64()
}

// ── Frame builder ────────────────────────────────────────────────
function frame(eyes: number[][], arms: number[]): string {
  return encode([E0, E1, E2, H3, H4, eyes[0]!, eyes[1]!, F7, F8, F9, N10, B11, U12, U13, U14, arms, SK6, SK7])
}

// ── Exported frames ──────────────────────────────────────────────
// 4 animation frames per state
export const GIRL_FRAMES: Record<string, string[]> = {
  idle:  [
    frame(EYES_OPEN,  ARMS_REST),
    frame(EYES_OPEN,  ARMS_REST),
    frame(EYES_BLINK, ARMS_REST),  // blink
    frame(EYES_OPEN,  ARMS_REST),
  ],
  tool:  [
    frame(EYES_SQUINT, ARMS_TYPE),
    frame(EYES_SQUINT, ARMS_REST),
    frame(EYES_SQUINT, ARMS_TYPE),
    frame(EYES_SQUINT, ARMS_REST),
  ],
  agent: [
    frame(EYES_STAR, ARMS_UP),
    frame(EYES_STAR, ARMS_REST),
    frame(EYES_STAR, ARMS_UP),
    frame(EYES_STAR, ARMS_REST),
  ],
  done:  [
    frame(EYES_HAPPY, ARMS_WAVE),
    frame(EYES_HAPPY, ARMS_REST),
    frame(EYES_WINK,  ARMS_WAVE),
    frame(EYES_HAPPY, ARMS_REST),
  ],
}
