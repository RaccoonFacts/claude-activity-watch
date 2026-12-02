// Multi-state animation registry for Tamagotchi-style character.
// All states currently share the base frames as placeholders.
// After generating GIFs with ComfyUI, run gif_to_raster.py for each state
// and replace the corresponding FRAMES array below.

export { GIF_FRAMES as IDLE_FRAMES, GIRL_W, GIRL_H, TICK_DIVISOR } from './girl'
import { GIF_FRAMES } from './girl'

// Replace each of these with real raster frames once generated:
//   idle    → gentle bob / sleeping / eyes half-closed
//   tool    → focused look, slight lean, working vibe
//   agent   → excited bouncing, big eyes, energetic
//   done    → big smile, arms up, celebration pose
//   dance_a → shuffle dance / head bob
//   dance_b → spin / twirl
//   dance_c → wiggly arms / silly vibe

export const ANIMATIONS = {
  idle:    GIF_FRAMES,  // TODO: replace after ComfyUI generation
  tool:    GIF_FRAMES,  // TODO: replace after ComfyUI generation
  agent:   GIF_FRAMES,  // TODO: replace after ComfyUI generation
  done:    GIF_FRAMES,  // TODO: replace after ComfyUI generation
  dance_a: GIF_FRAMES,  // TODO: replace after ComfyUI generation
  dance_b: GIF_FRAMES,  // TODO: replace after ComfyUI generation
  dance_c: GIF_FRAMES,  // TODO: replace after ComfyUI generation
} as const

export type AnimState = keyof typeof ANIMATIONS
