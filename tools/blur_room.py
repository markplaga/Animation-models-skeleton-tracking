"""Makes assets/room/loft.webp from a sharp 360-degree photo: out of focus, like the background of a close-up.
Bright spots open into soft discs. Doing it once here saves phones the work on every frame.
Usage: python3 tools/blur_room.py sharp.webp assets/room/loft.webp   (needs numpy and pillow)"""
import sys
import numpy as np
from PIL import Image
img = np.asarray(Image.open(sys.argv[1]).convert("RGB"), np.float32) / 255
h, w, _ = img.shape
lin = img ** 2.2 * (1 + 9 * img.max(2, keepdims=True) ** 5)  # give clipped lights some of their strength back
R, N = .0125, 260  # radius in radians, samples
rows, cols = np.arange(h), np.arange(w); wide = 1 / np.maximum(.12, np.cos((rows + .5) / h * np.pi - np.pi / 2))
out = np.zeros_like(lin)
for i in range(N):
    a, r = i * 2.399963, np.sqrt((i + .5) / N) * R
    y = np.clip(np.round(rows + np.sin(a) * r / np.pi * h), 0, h - 1).astype(int)
    x = np.round(cols[None] + (np.cos(a) * r / (2 * np.pi) * w * wide)[:, None]).astype(int) % w
    out += lin[y[:, None], x]
out = np.clip(out / N, 0, 1) ** (1 / 2.2) * 255 + np.random.default_rng(1).uniform(-.5, .5, lin.shape)
Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8)).save(sys.argv[2], quality=90, method=6)
