// Pixel art dancing catgirl — 16×20 pixel sprite, 16 cols × 10 Raster rows.
// Half-block: each Raster cell = top pixel (▀ fg) + bottom pixel (bg).
// 4 dance frames: neutral → right arm up / foot kick → both arms up → left arm up / foot kick

export const GIRL_W = 16
export const GIRL_H = 10   // Raster rows (10×2 = 20 pixel rows)

// Color palette  (0 = transparent / terminal default bg)
const PALETTE: Record<number, number> = {
  1:  0x1A1A2E,  // outline / dark
  2:  0xFFD0A0,  // skin
  3:  0xFF7043,  // hair  — vivid Claude orange
  4:  0xFFB0C8,  // cat ear inner — pink
  5:  0x22C55E,  // eye green
  6:  0x14532D,  // pupil dark green
  7:  0xFFF3E0,  // cream — shirt / socks (not stark white)
  8:  0x1D4ED8,  // blue dress
  9:  0xEF4444,  // red — bow / shoes
  10: 0xFFB0B0,  // blush
  11: 0xBFDBFE,  // dress highlight
}

// ── Shared head rows (0–6, same in every frame) ──────────────────
const H = [
  [0,0,1,3,3,1,0,0,0,0,1,3,3,1,0,0],  // 0  cat ears
  [0,1,3,4,3,1,0,0,0,0,1,3,4,3,1,0],  // 1  ear inner pink
  [0,1,3,3,3,1,1,1,1,1,1,3,3,3,1,0],  // 2  ear base + head top
  [1,3,3,3,3,3,3,3,3,3,3,3,3,3,3,1],  // 3  hair/head wide
  [1,3,3,2,2,2,2,2,2,2,2,2,2,3,3,1],  // 4  forehead
  [1,3,2,5,5,2,2,2,2,2,2,5,5,2,3,1],  // 5  eyes open
  [1,3,2,5,6,2,2,2,2,2,2,5,6,2,3,1],  // 6  pupils
]

// ── Per-frame body rows (7–19, 13 rows each) ─────────────────────

// FRAME 0 — Neutral: arms wide at sides, both feet flat
const F0 = [
  [1,3,2,2,2,2,10,2,2,10,2,2,2,2,3,1], // 7  blush
  [1,3,2,2,2,2,2,9,9,2,2,2,2,2,3,1],   // 8  open mouth (red)
  [0,1,3,3,2,2,2,2,2,2,2,2,3,3,1,0],   // 9  jaw
  [0,0,1,2,2,2,2,2,2,2,2,2,2,1,0,0],   // 10 neck
  [0,0,1,9,9,9,9,9,9,9,9,9,9,1,0,0],   // 11 red bow collar
  [0,1,7,7,7,7,7,7,7,7,7,7,7,7,1,0],   // 12 white shirt
  [7,2,8,8,8,8,8,8,8,8,8,8,8,8,2,7],   // 13 arms wide out (sleeve=7 hand=2)
  [1,2,8,8,8,8,8,8,8,8,8,8,8,8,2,1],   // 14 arm lower
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 15 skirt
  [0,0,1,8,8,8,8,8,8,8,8,8,8,1,0,0],   // 16 skirt
  [0,0,0,1,8,8,8,8,8,8,8,8,1,0,0,0],   // 17 hip
  [0,0,0,1,7,7,1,0,0,0,1,7,7,1,0,0],   // 18 socks — both feet flat
  [0,0,0,1,9,9,1,0,0,0,1,9,9,1,0,0],   // 19 red shoes — both flat
]

// FRAME 1 — Right arm UP (cols 14–15, rows 8–12), right foot kick
const F1 = [
  [1,3,2,2,2,2,10,2,2,10,2,2,2,2,3,1], // 7  blush
  [1,3,2,2,2,2,2,9,9,2,2,2,2,2,7,2],   // 8  mouth + right arm starts (sleeve=7)
  [0,1,3,3,2,2,2,2,2,2,2,2,3,3,7,2],   // 9  jaw + arm
  [0,0,1,2,2,2,2,2,2,2,2,2,2,1,7,2],   // 10 neck + arm
  [0,0,1,9,9,9,9,9,9,9,9,9,9,1,7,2],   // 11 collar + arm
  [0,1,7,7,7,7,7,7,7,7,7,7,7,7,2,0],   // 12 shirt + hand (col14=2, arm ends)
  [7,2,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 13 left arm wide, right arm done
  [1,2,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 14 left arm lower
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 15 skirt
  [0,0,1,8,8,8,8,8,8,8,8,8,8,1,0,0],   // 16 skirt
  [0,0,0,1,8,8,8,8,8,8,8,1,0,0,0,0],   // 17 hip (right side open: leg raised)
  [0,0,0,1,7,7,1,0,0,0,0,0,1,7,9,0],   // 18 left sock flat + right foot raised
  [0,0,0,1,9,9,1,0,0,0,0,0,0,1,0,0],   // 19 left shoe flat, right shoe up
]

// FRAME 2 — Both arms UP (cols 0–1 and 14–15, rows 7–12), feet together / bounce
const F2 = [
  [2,7,3,2,2,2,10,2,2,10,2,2,2,3,7,2], // 7  blush + both arms (hand=2 sleeve=7)
  [2,7,3,2,2,2,2,9,9,2,2,2,2,3,7,2],   // 8  mouth + both arms
  [2,7,3,3,2,2,2,2,2,2,2,2,3,3,7,2],   // 9  jaw + arms
  [2,7,1,2,2,2,2,2,2,2,2,2,2,1,7,2],   // 10 neck + arms
  [2,7,1,9,9,9,9,9,9,9,9,9,9,1,7,2],   // 11 collar + arms
  [2,7,7,7,7,7,7,7,7,7,7,7,7,7,7,2],   // 12 shirt merges with arms / hands
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 13 dress (arms done)
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 14 dress
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 15 skirt
  [0,0,1,8,8,8,8,8,8,8,8,8,8,1,0,0],   // 16 skirt
  [0,0,0,1,8,8,8,8,8,8,8,8,1,0,0,0],   // 17 hip
  [0,0,0,0,1,7,7,1,1,7,7,1,0,0,0,0],   // 18 socks together (bounce up)
  [0,0,0,0,1,9,9,1,1,9,9,1,0,0,0,0],   // 19 shoes together
]

// FRAME 3 — Left arm UP (cols 0–1, rows 8–12), left foot kick (mirror of F1)
const F3 = [
  [1,3,2,2,2,2,10,2,2,10,2,2,2,2,3,1], // 7  blush
  [2,7,3,2,2,2,2,9,9,2,2,2,2,2,3,1],   // 8  mouth + left arm starts (col0=hand col1=sleeve)
  [2,7,3,3,2,2,2,2,2,2,2,2,3,3,1,0],   // 9  jaw + left arm
  [2,7,1,2,2,2,2,2,2,2,2,2,2,1,0,0],   // 10 neck + left arm
  [2,7,1,9,9,9,9,9,9,9,9,9,9,1,0,0],   // 11 collar + left arm
  [2,7,7,7,7,7,7,7,7,7,7,7,7,7,1,0],   // 12 shirt + hand at col0 (arm ends)
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,2,7],   // 13 right arm wide, left done
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,2,1],   // 14 right arm lower
  [0,1,8,8,8,8,8,8,8,8,8,8,8,8,1,0],   // 15 skirt
  [0,0,1,8,8,8,8,8,8,8,8,8,8,1,0,0],   // 16 skirt
  [0,0,0,0,1,8,8,8,8,8,8,8,1,0,0,0],   // 17 hip (left side open: leg raised)
  [0,7,9,0,0,0,0,0,0,0,1,7,7,1,0,0],   // 18 left foot raised at col1-2 + right sock
  [0,0,0,0,0,0,0,0,0,0,1,9,9,1,0,0],   // 19 right shoe flat, left shoe up
]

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

// ── Exported dance frames ─────────────────────────────────────────
// Loop: neutral → right arm up → both up → left arm up → repeat
export const DANCE_FRAMES: string[] = [
  build(F0),  // 0 neutral
  build(F1),  // 1 right arm up / right foot kick
  build(F2),  // 2 both arms up / bounce
  build(F3),  // 3 left arm up / left foot kick
]

// Extra: blink variant of frame 0 (swaps eye rows)
const BLINK_HEAD = [
  ...H.slice(0, 5),
  [1,3,2,2,2,2,2,2,2,2,2,2,2,2,3,1],  // 5 eyes closed
  [1,3,2,1,1,2,2,2,2,2,2,1,1,2,3,1],  // 6 lash line
]
export const BLINK_FRAME: string = encode([...BLINK_HEAD, ...F0])
