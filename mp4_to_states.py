"""
mp4_to_states.py — Convert MP4 files directly to girl_states.ts, skipping GIF.

Eliminates GIF palette dithering for crisper output.

Usage:
  python mp4_to_states.py --idle idle.mp4 --tool tool.mp4 ...
"""
import sys, os, struct, base64, argparse
from collections import deque
import cv2
from PIL import Image, ImageFilter

TARGET_W        = 16
TARGET_H_RASTER = 8
TARGET_H_PX     = TARGET_H_RASTER * 2
MAX_FRAMES      = 8
FPS_TICK_MS     = 220   # plugin tick interval

OUT_GIRL_STATES = "hooks/girl_states.ts"
OUT_GIRL        = "hooks/girl.ts"

D = 0x01000000  # transparent sentinel


def remove_white_bg(img_rgba, threshold=245):
    """Flood-fill from all border pixels to remove exterior white background."""
    w, h = img_rgba.size
    px = img_rgba.load()
    visited = [[False] * h for _ in range(w)]
    queue = deque()
    # Seed from all border pixels, not just corners
    border = (
        [(x, 0) for x in range(w)] +
        [(x, h-1) for x in range(w)] +
        [(0, y) for y in range(h)] +
        [(w-1, y) for y in range(h)]
    )
    for x, y in border:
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
            px[x, y] = (255, 255, 255, 0)
            for dx, dy in [(-1,0),(1,0),(0,-1),(0,1)]:
                queue.append((x+dx, y+dy))
    return img_rgba


def clear_interior_white(img_rgba, threshold=230):
    """Clear any remaining white/near-white pixels (enclosed regions missed by flood-fill).
    Anime/chibi sprites have solid white backgrounds — interior white is always background."""
    px = img_rgba.load()
    w, h = img_rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r >= threshold and g >= threshold and b >= threshold:
                px[x, y] = (r, g, b, 0)
    return img_rgba


def encode_frame(img_rgba):
    w, h = TARGET_W, TARGET_H_RASTER
    buf = []
    for row in range(h):
        for col in range(w):
            def px_color(c, r):
                p = img_rgba.getpixel((c, r))
                a = p[3] if len(p) > 3 else 255
                if a < 64:
                    return 0
                red, grn, blu = p[0], p[1], p[2]
                # near-white catch for any residual background
                if red >= 245 and grn >= 245 and blu >= 245:
                    return 0
                return (red << 16) | (grn << 8) | blu

            tc = px_color(col, row * 2)
            bc = px_color(col, row * 2 + 1)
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


def process_mp4(path):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    all_raw = []
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        all_raw.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    cap.release()

    if not all_raw:
        print(f"ERROR: no frames from {path}", file=sys.stderr)
        sys.exit(1)

    # subsample evenly
    step = max(1, len(all_raw) // MAX_FRAMES)
    sampled = all_raw[::step][:MAX_FRAMES]

    encoded = []
    for i, raw in enumerate(sampled):
        img = Image.fromarray(raw).convert('RGBA')
        # crop to top 55% — head/face reads best at small terminal sizes
        w, h = img.size
        img = img.crop((0, 0, w, int(h * 0.55)))
        img = remove_white_bg(img)
        img = clear_interior_white(img)
        # two-stage resize for crispness
        mid_w, mid_h = TARGET_W * 4, TARGET_H_PX * 4
        img = img.resize((mid_w, mid_h), Image.LANCZOS)
        img = img.filter(ImageFilter.UnsharpMask(radius=1, percent=200, threshold=2))
        img = img.resize((TARGET_W, TARGET_H_PX), Image.LANCZOS)
        encoded.append(encode_frame(img))
        print(f"  frame {i+1}/{len(sampled)}", file=sys.stderr, end='\r')
    print(file=sys.stderr)

    avg_delay  = int(1000 / fps)
    tick_div   = max(1, round(avg_delay / FPS_TICK_MS))
    return encoded, tick_div


def frames_to_ts(var_name, frames):
    lines = [f"const {var_name}: string[] = ["]
    for i, enc in enumerate(frames):
        comma = "," if i < len(frames) - 1 else ""
        lines.append(f'  "{enc}"{comma}')
    lines.append("]")
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--idle',    required=True)
    ap.add_argument('--tool',    default=None)
    ap.add_argument('--agent',   default=None)
    ap.add_argument('--done',    default=None)
    ap.add_argument('--dance_a', default=None)
    ap.add_argument('--dance_b', default=None)
    ap.add_argument('--dance_c', default=None)
    ap.add_argument('--extra',   nargs='*', metavar='NAME=PATH',
        help='Extra states: sleeping=sleeping.mp4 waving=waving.mp4 ...')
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

    encoded: dict[str, list[str]] = {}
    tick_div = 1
    for state, path in core_states.items():
        if path is None:
            continue
        print(f"Processing {state}: {path}", file=sys.stderr)
        frames, td = process_mp4(path)
        encoded[state] = frames
        if state == 'idle':
            tick_div = td

    for state, path in extra_states.items():
        print(f"Processing {state}: {path}", file=sys.stderr)
        frames, td = process_mp4(path)
        encoded[state] = frames

    idle_frames = encoded['idle']

    # girl_states.ts
    lines = [
        "// Auto-generated by mp4_to_states.py — do not hand-edit",
        f"// {MAX_FRAMES} frames/state | {TARGET_W}x{TARGET_H_PX}px ({TARGET_W}x{TARGET_H_RASTER} Raster)",
        "",
        f"export const GIRL_W = {TARGET_W}",
        f"export const GIRL_H = {TARGET_H_RASTER}",
        f"export const TICK_DIVISOR = {tick_div}",
        "",
    ]
    for state in ['idle', 'tool', 'agent', 'done', 'dance_a', 'dance_b', 'dance_c']:
        var = f"FRAMES_{state.upper()}"
        if state in encoded:
            lines += frames_to_ts(var, encoded[state])
        else:
            lines += [f"const {var} = FRAMES_IDLE  // placeholder"]
        lines.append("")

    for state in extra_states:
        var = f"FRAMES_{state.upper()}"
        if state in encoded:
            lines += frames_to_ts(var, encoded[state])
        else:
            lines += [f"const {var} = FRAMES_IDLE  // placeholder"]
        lines.append("")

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

    # girl.ts (idle base)
    girl_lines = [
        "// Auto-generated by mp4_to_states.py — do not hand-edit",
        f"export const GIRL_W = {TARGET_W}",
        f"export const GIRL_H = {TARGET_H_RASTER}",
        f"export const TICK_DIVISOR = {tick_div}",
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
