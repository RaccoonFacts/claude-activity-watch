"""
Convert GIF files for each animation state → girl_states.ts
Run after generating GIFs with ComfyUI.

Usage:
  python gif_to_states.py --idle idle.gif --tool tool.gif --agent agent.gif \
                          --done done.gif --dance_a dance_a.gif \
                          --dance_b dance_b.gif --dance_c dance_c.gif

Any state you omit keeps the base idle frames as a placeholder.
The idle GIF is ALWAYS required (it sets the base dimensions).
"""
import sys
import struct
import base64
import argparse
from PIL import Image

TARGET_W        = 32
TARGET_H_RASTER = 16
TARGET_H_PX     = TARGET_H_RASTER * 2

OUT_GIRL_STATES = "hooks/girl_states.ts"
OUT_GIRL        = "hooks/girl.ts"   # only written for --idle

D = 0x01000000  # transparent sentinel


def extract_frames(path: str):
    gif = Image.open(path)
    frames, delays = [], []
    bg = Image.new('RGBA', gif.size, (0, 0, 0, 0))
    for i in range(gif.n_frames):
        gif.seek(i)
        delays.append(gif.info.get('duration', 80))
        frame = gif.convert('RGBA')
        composite = bg.copy()
        composite.paste(frame, (0, 0), frame)
        frames.append(composite.copy())
        disposal = getattr(gif, 'disposal_method', 0)
        if disposal == 2:
            bg = Image.new('RGBA', gif.size, (0, 0, 0, 0))
        elif disposal != 3:
            bg = composite
    return frames, delays


def encode_frame(img_rgba, w, h_raster):
    def to_rgb(px):
        a = px[3] if len(px) > 3 else 255
        if a < 128:
            return 0
        r, g, b = px[0], px[1], px[2]
        # treat near-white as transparent (white MP4 background)
        if r >= 240 and g >= 240 and b >= 240:
            return 0
        return (r << 16) | (g << 8) | b

    buf = []
    for r in range(h_raster):
        for c in range(w):
            tc = to_rgb(img_rgba.getpixel((c, r * 2)))
            bc = to_rgb(img_rgba.getpixel((c, r * 2 + 1)))
            if tc == 0 and bc == 0:
                cp, fg, bg = 0x20,   D,  D
            elif tc != 0 and bc == 0:
                cp, fg, bg = 0x2580, tc, D
            elif tc == 0 and bc != 0:
                cp, fg, bg = 0x2584, bc, D
            elif tc == bc:
                cp, fg, bg = 0x2588, tc, D
            else:
                cp, fg, bg = 0x2580, tc, bc
            buf.extend([cp, fg, bg])

    raw = bytearray()
    for v in buf:
        raw.extend(struct.pack('<I', v))
    return base64.b64encode(bytes(raw)).decode('ascii')


def clear_white(img_rgba: Image.Image, threshold: int = 230) -> Image.Image:
    """Clear all near-white pixels (exterior + enclosed interior regions).
    Two-pass: flood-fill from all border pixels, then scan remaining white."""
    from collections import deque
    w, h = img_rgba.size
    px = img_rgba.load()
    # Pass 1: flood-fill from border
    visited = [[False] * h for _ in range(w)]
    queue: deque = deque()
    for x in range(w):
        for y in [0, h - 1]:
            r, g, b, a = px[x, y]
            if r >= threshold and g >= threshold and b >= threshold:
                queue.append((x, y))
    for y in range(h):
        for x in [0, w - 1]:
            r, g, b, a = px[x, y]
            if r >= threshold and g >= threshold and b >= threshold:
                queue.append((x, y))
    while queue:
        x, y = queue.popleft()
        if x < 0 or x >= w or y < 0 or y >= h or visited[x][y]:
            continue
        visited[x][y] = True
        r, g, b, a = px[x, y]
        if r >= threshold and g >= threshold and b >= threshold:
            px[x, y] = (r, g, b, 0)
            for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                queue.append((x + dx, y + dy))
    # Pass 2: clear any remaining interior white (between legs etc.)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r >= threshold and g >= threshold and b >= threshold:
                px[x, y] = (r, g, b, 0)
    return img_rgba


def process_gif(path: str) -> tuple[list[str], int]:
    frames, delays = extract_frames(path)
    encoded = []
    for i, frame in enumerate(frames):
        frame = clear_white(frame)
        scaled = frame.resize((TARGET_W, TARGET_H_PX), Image.LANCZOS)
        encoded.append(encode_frame(scaled, TARGET_W, TARGET_H_RASTER))
        print(f"  frame {i:02d}/{len(frames)-1}", file=sys.stderr, end='\r')
    print(file=sys.stderr)
    avg_delay   = max(1, sum(delays) // len(delays))
    tick_div    = max(1, round(avg_delay / 220))
    return encoded, tick_div


def frames_to_ts(var_name: str, frames: list[str]) -> list[str]:
    lines = [f"const {var_name}: string[] = ["]
    for i, enc in enumerate(frames):
        comma = "," if i < len(frames) - 1 else ""
        lines.append(f'  "{enc}"{comma}')
    lines.append("]")
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--idle',    required=True,  help='GIF for idle state (base)')
    ap.add_argument('--tool',    default=None,   help='GIF for tool-call state')
    ap.add_argument('--agent',   default=None,   help='GIF for agent-spawn state')
    ap.add_argument('--done',    default=None,   help='GIF for done/celebration state')
    ap.add_argument('--dance_a', default=None,   help='GIF for random dance variant A')
    ap.add_argument('--dance_b', default=None,   help='GIF for random dance variant B')
    ap.add_argument('--dance_c', default=None,   help='GIF for random dance variant C')
    ap.add_argument('--extra',   nargs='*', metavar='NAME=PATH',
        help='Extra states: sleeping=sleeping.gif waving=waving.gif ...')
    args = ap.parse_args()

    core_states = {
        'idle':    args.idle,
        'tool':    args.tool,
        'agent':   args.agent,
        'done':    args.done,
        'dance_a': args.dance_a,
        'dance_b': args.dance_b,
        'dance_c': args.dance_c,
    }

    extra_states: dict[str, str] = {}
    if args.extra:
        for item in args.extra:
            name, path = item.split('=', 1)
            extra_states[name] = path

    # Always encode idle first (it's required)
    print(f"Processing idle: {args.idle}", file=sys.stderr)
    idle_frames, idle_tick_div = process_gif(args.idle)

    # Encode core states
    encoded: dict[str, list[str]] = {'idle': idle_frames}
    tick_divisors: dict[str, int] = {'idle': idle_tick_div}
    for state, path in core_states.items():
        if state == 'idle' or path is None:
            continue
        print(f"Processing {state}: {path}", file=sys.stderr)
        frames, td = process_gif(path)
        encoded[state] = frames
        tick_divisors[state] = td

    # Encode extra states
    for state, path in extra_states.items():
        print(f"Processing {state}: {path}", file=sys.stderr)
        frames, td = process_gif(path)
        encoded[state] = frames
        tick_divisors[state] = td

    # Build girl_states.ts
    lines: list[str] = [
        "// Auto-generated by gif_to_states.py — do not hand-edit",
        f"// idle: {len(idle_frames)} frames  |  {TARGET_W}×{TARGET_H_PX}px ({TARGET_W}×{TARGET_H_RASTER} Raster)",
        "",
        f"export const GIRL_W = {TARGET_W}",
        f"export const GIRL_H = {TARGET_H_RASTER}",
        f"export const TICK_DIVISOR = {idle_tick_div}",
        "",
    ]

    # Emit core state frame arrays
    for state in ['idle', 'tool', 'agent', 'done', 'dance_a', 'dance_b', 'dance_c']:
        var = f"FRAMES_{state.upper()}"
        if state in encoded:
            lines += frames_to_ts(var, encoded[state])
        else:
            lines += [f"const {var} = FRAMES_IDLE  // placeholder — generate this GIF next"]
        lines.append("")

    # Emit extra state frame arrays
    for state in extra_states:
        var = f"FRAMES_{state.upper()}"
        if state in encoded:
            lines += frames_to_ts(var, encoded[state])
        else:
            lines += [f"const {var} = FRAMES_IDLE  // placeholder — generate this GIF next"]
        lines.append("")

    # ANIMATIONS map
    anim_entries = [
        "  idle:    FRAMES_IDLE,",
        "  tool:    FRAMES_TOOL,",
        "  agent:   FRAMES_AGENT,",
        "  done:    FRAMES_DONE,",
        "  dance_a: FRAMES_DANCE_A,",
        "  dance_b: FRAMES_DANCE_B,",
        "  dance_c: FRAMES_DANCE_C,",
    ]
    for state in extra_states:
        var = f"FRAMES_{state.upper()}"
        anim_entries.append(f"  {state}:{' ' * max(1, 8 - len(state))}{var},")

    lines += [
        "export const ANIMATIONS = {",
        *anim_entries,
        "} as const",
        "",
        "export type AnimState = keyof typeof ANIMATIONS",
        "",
    ]

    ts = "\n".join(lines)
    with open(OUT_GIRL_STATES, "w", encoding="utf-8") as f:
        f.write(ts)
    print(f"Written {OUT_GIRL_STATES}  ({len(ts):,} chars)", file=sys.stderr)

    # Also rewrite girl.ts (idle base) so the import chain is consistent
    girl_lines = [
        "// Auto-generated from gif_to_states.py — do not hand-edit",
        f"// Source: {len(idle_frames)} idle frames → {TARGET_W}×{TARGET_H_PX}px ({TARGET_W}×{TARGET_H_RASTER} Raster)",
        "",
        f"export const GIRL_W = {TARGET_W}",
        f"export const GIRL_H = {TARGET_H_RASTER}",
        f"export const TICK_DIVISOR = {idle_tick_div}",
        "",
        f"/** All {len(idle_frames)} idle frames, Raster-encoded */",
        "export const GIF_FRAMES: string[] = [",
    ]
    for i, enc in enumerate(idle_frames):
        comma = "," if i < len(idle_frames) - 1 else ""
        girl_lines.append(f'  "{enc}"{comma}')
    girl_lines += ["]", ""]
    girl_ts = "\n".join(girl_lines)
    with open(OUT_GIRL, "w", encoding="utf-8") as f:
        f.write(girl_ts)
    print(f"Written {OUT_GIRL}  ({len(girl_ts):,} chars)", file=sys.stderr)
    print("Done.")


if __name__ == '__main__':
    main()
