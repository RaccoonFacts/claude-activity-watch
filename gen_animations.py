"""
gen_animations.py — Queue Wan 2.2 i2v jobs in ComfyUI for each new mood state.

Usage:
  python gen_animations.py --ref chibi_ref.png --out ./gen_output

Reads: wan22_i2v.json (the fetched template, expected next to this script)
Outputs: one MP4 per state under ./gen_output/
Then prints the full mp4_to_states.py command to run next.
"""
import sys
import os
import json
import time
import shutil
import argparse
import requests
import subprocess

COMFY_URL = os.environ.get("COMFYUI_URL", "127.0.0.1:8188")
if not COMFY_URL.startswith("http"):
    COMFY_URL = f"http://{COMFY_URL}"

TEMPLATE_PATH = os.path.join(os.path.dirname(__file__), "wan22_i2v.json")

STATES = {
    "waving":      "cute chibi anime girl waving hello with both hands, big bright smile, excited cheerful expression, eyes sparkling, bouncing slightly, transparent background",
    "eating":      "cute chibi anime girl eating a snack or boba tea, chewing contentedly, happy satisfied expression, eyes closed in bliss, sitting comfortably, transparent background",
    "meditation":  "cute chibi anime girl sitting in lotus meditation pose, eyes gently closed, serene calm expression, soft gentle aura glow around her, slow breathing, floating slightly, transparent background",
    "sleeping":    "cute chibi anime girl sleeping soundly, eyes closed, small smile, floating ZZZ letters above head, gentle breathing motion, curled up slightly, transparent background",
    "typing_fast": "cute chibi anime girl typing rapidly on a tiny keyboard with intense focus, fingers flying at lightning speed, determined furrowed brow, leaning forward with urgency, transparent background",
    "angry":       "cute chibi anime girl angry and frustrated, steam puffing from head, fists clenched at sides, red-cheeked, shaking with exasperation, chibi rage face, transparent background",
    "shocked":     "cute chibi anime girl shocked and surprised, eyes going super wide, hands raised in shock, jaw dropped, stumbling back slightly, completely startled expression, transparent background",
    "laughing":    "cute chibi anime girl laughing uncontrollably, eyes squeezed shut in joy, holding stomach with both hands, shoulders shaking from laughter, tears of joy, transparent background",
    "celebrating": "cute chibi anime girl celebrating a huge victory, arms raised triumphantly overhead, jumping in the air, giant smile, confetti and sparkles falling around her, transparent background",
    "crying":      "cute chibi anime girl crying with patience, big anime tears rolling down cheeks, brave pouty face, wiping tears with sleeve, still determined but emotional, transparent background",
}

NEGATIVE = "色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，整体发灰，最差质量，低质量，丑陋的，残缺的，多余的手指"


def queue_job(workflow: dict, client_id: str) -> str:
    resp = requests.post(f"{COMFY_URL}/prompt", json={"prompt": workflow, "client_id": client_id})
    resp.raise_for_status()
    return resp.json()["prompt_id"]


def wait_for_job(prompt_id: str, timeout: int = 300) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        resp = requests.get(f"{COMFY_URL}/history/{prompt_id}")
        resp.raise_for_status()
        hist = resp.json()
        if prompt_id in hist:
            return hist[prompt_id]
        time.sleep(3)
    raise TimeoutError(f"Job {prompt_id} did not finish in {timeout}s")


def upload_image(path: str) -> str:
    with open(path, "rb") as f:
        resp = requests.post(
            f"{COMFY_URL}/upload/image",
            files={"image": (os.path.basename(path), f, "image/png")},
        )
    resp.raise_for_status()
    return resp.json()["name"]


def patch_workflow(workflow: dict, ref_name: str, prompt: str, seed: int) -> dict:
    wf = json.loads(json.dumps(workflow))
    for node in wf.values():
        if not isinstance(node, dict):
            continue
        inputs = node.get("inputs", {})
        if node.get("class_type") == "LoadImage":
            inputs["image"] = ref_name
        if "text" in inputs and "standing still" in str(inputs["text"]):
            inputs["text"] = prompt
        if "text" in inputs and "色调艳丽" in str(inputs["text"]):
            inputs["text"] = NEGATIVE
        for k, v in inputs.items():
            if k == "noise_seed" and isinstance(v, int):
                inputs[k] = seed
    return wf


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref",  default="chibi_ref.png", help="Reference image (name in ComfyUI input folder, or local path to upload)")
    ap.add_argument("--out",  default="./gen_output",  help="Output directory for MP4s")
    ap.add_argument("--only", nargs="*", metavar="STATE", help="Only generate these states")
    args = ap.parse_args()

    os.makedirs(args.out, exist_ok=True)

    # Load template
    if not os.path.exists(TEMPLATE_PATH):
        print(f"ERROR: {TEMPLATE_PATH} not found — run mp4_to_states.py fetch first", file=sys.stderr)
        sys.exit(1)
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as f:
        template = json.load(f)

    # Upload ref image if it's a local file not yet in ComfyUI
    if os.path.exists(args.ref):
        print(f"Uploading {args.ref}...", file=sys.stderr)
        ref_name = upload_image(args.ref)
    else:
        ref_name = args.ref
    print(f"Using reference: {ref_name}", file=sys.stderr)

    client_id = "gen_animations_py"
    states_to_run = {k: v for k, v in STATES.items() if args.only is None or k in args.only}
    outputs: dict[str, str] = {}
    import random

    for state, prompt in states_to_run.items():
        out_path = os.path.join(args.out, f"{state}.mp4")
        if os.path.exists(out_path):
            print(f"[skip] {state} — already exists", file=sys.stderr)
            outputs[state] = out_path
            continue

        print(f"\n[queue] {state}", file=sys.stderr)
        wf = patch_workflow(template, ref_name, prompt, random.randint(0, 2**31))
        pid = queue_job(wf, client_id)
        print(f"  prompt_id={pid}", file=sys.stderr)

        result = wait_for_job(pid, timeout=600)
        # find output video
        video_path = None
        for node_id, node_out in result.get("outputs", {}).items():
            for media in node_out.get("videos", []):
                video_path = media["filename"]
                subfolder  = media.get("subfolder", "")
                break
        if video_path is None:
            print(f"  ERROR: no video output for {state}", file=sys.stderr)
            continue

        # fetch file from ComfyUI
        url = f"{COMFY_URL}/view?filename={video_path}"
        if subfolder:
            url += f"&subfolder={subfolder}"
        url += "&type=output"
        r = requests.get(url)
        r.raise_for_status()
        with open(out_path, "wb") as f:
            f.write(r.content)
        print(f"  saved → {out_path}", file=sys.stderr)
        outputs[state] = out_path

    # Print the conversion command
    print("\n\n── All done! Now run mp4_to_states.py ──")
    extra_args = " \\\n  ".join(f"{s}={p}" for s, p in outputs.items())
    print(f"python mp4_to_states.py --idle idle.mp4 --tool tool.mp4 --agent agent.mp4 --done done.mp4 --dance_a dance_a.mp4 --dance_b dance_b.mp4 --dance_c dance_c.mp4 \\\n  --extra {extra_args}")


if __name__ == "__main__":
    main()
