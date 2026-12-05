"""Builds the example files in example/ (needs numpy, Pillow and ffmpeg on the PATH).

sample.mp4: two blocks, the right one sliding away from the left one, next to a
            ruler graduated in millimetres (12 px per mm).
parts.png:  two blocks with a gap between them, and the same ruler.
"""
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / "example"
W, H = 960, 540
SS = 4            # supersampling, so that edges land between pixels
PX_PER_MM = 12
FPS = 30
SECONDS = 6
rng = np.random.default_rng(7)

try:
    FONT = ImageFont.truetype("DejaVuSans.ttf", 11 * SS)
except OSError:
    try:
        FONT = ImageFont.truetype("arial.ttf", 11 * SS)
    except OSError:
        FONT = ImageFont.load_default()


def ruler(d, x0, y0, length_mm):
    s = SS
    d.rectangle([x0 * s, y0 * s, (x0 + length_mm * PX_PER_MM) * s, (y0 + 34) * s], fill=(236, 226, 190))
    for mm in range(length_mm + 1):
        x = (x0 + mm * PX_PER_MM) * s
        tick = 16 if mm % 10 == 0 else 11 if mm % 5 == 0 else 6
        d.rectangle([x - s // 2, y0 * s, x + s // 2, (y0 + tick) * s], fill=(30, 30, 30))
        if mm % 10 == 0:
            d.text((x + 2 * s, (y0 + 18) * s), str(mm // 10), fill=(30, 30, 30), font=FONT)


def finish(big):
    im = big.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
    a = np.asarray(im).astype(float) + rng.normal(0, 2.5, (H, W, 3))
    return np.clip(a, 0, 255).astype(np.uint8)


def gap_mm(t):
    return 4.0 + 6.0 * (t / SECONDS) ** 1.5


def frame(t):
    big = Image.new("RGB", (W * SS, H * SS), (215, 218, 220))
    d = ImageDraw.Draw(big)
    left_edge = 400.3
    right_edge = left_edge + gap_mm(t) * PX_PER_MM
    d.rounded_rectangle([(left_edge - 230) * SS, 120 * SS, left_edge * SS, 380 * SS], 16 * SS, fill=(70, 96, 128))
    d.rounded_rectangle([right_edge * SS, 120 * SS, (right_edge + 230) * SS, 380 * SS], 16 * SS, fill=(150, 90, 60))
    ruler(d, 180, 440, 50)
    return finish(big)


def parts():
    big = Image.new("RGB", (W * SS, H * SS), (215, 218, 220))
    d = ImageDraw.Draw(big)
    d.rounded_rectangle([200.4 * SS, 140 * SS, 420.4 * SS, 360 * SS], 18 * SS, fill=(70, 96, 128))
    d.ellipse([532.7 * SS, 160 * SS, 712.7 * SS, 340 * SS], fill=(150, 90, 60))
    ruler(d, 180, 440, 50)
    return finish(big)


def main():
    OUT.mkdir(exist_ok=True)
    Image.fromarray(parts()).save(OUT / "parts.png", optimize=True)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
           "-preset", "slow", "-movflags", "+faststart", str(OUT / "sample.mp4")]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for k in range(FPS * SECONDS):
        p.stdin.write(frame(k / FPS).tobytes())
    p.stdin.close()
    p.wait()


if __name__ == "__main__":
    main()
