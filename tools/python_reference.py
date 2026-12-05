"""Writes tests/fixtures/python_reference.json: a synthetic image and the edge
positions found by the NumPy version of the refinement, used by tests/refine.test.js.

    python tools/python_reference.py tests/fixtures/python_reference.json
"""
import json, sys
import numpy as np

def refine(gray, x, y, half=6, rows=5):
    H, W = gray.shape
    y0, y1 = max(0, int(round(y)) - rows), min(H, int(round(y)) + rows + 1)
    x0, x1 = max(1, int(round(x)) - half - 3), min(W - 1, int(round(x)) + half + 4)
    prof = gray[y0:y1, x0:x1].mean(0)
    prof = np.convolve(prof, [0.25, 0.5, 0.25], mode="same")
    g = np.abs(np.gradient(prof))
    lo, hi = 3, len(g) - 3
    k = lo + int(np.argmax(g[lo:hi]))
    a, b, c = g[k - 1], g[k], g[k + 1]
    d = a - 2 * b + c
    dk = 0.5 * (a - c) / d if d != 0 else 0.0
    return float(x0 + k + np.clip(dk, -0.5, 0.5))

rng = np.random.default_rng(1)
W, H = 80, 50
xx = np.arange(W)[None, :].repeat(H, 0).astype(float)
yy = np.arange(H)[:, None].repeat(W, 1).astype(float)
left = 25.3 + 0.04 * yy
right = 57.8 - 0.03 * yy
img = 60 + 140 / (1 + np.exp(-(xx - left) / 0.8)) - 140 / (1 + np.exp(-(xx - right) / 1.1))
img += rng.normal(0, 3, img.shape)
img = np.round(img, 3)
cases = []
for x, y in [(24, 20), (27, 10), (26.4, 33.6), (56, 25), (59.2, 12.7), (57, 40)]:
    cases.append({"x": x, "y": y, "expected": refine(img, x, y)})
json.dump({"w": W, "h": H, "gray": img.ravel().tolist(), "cases": cases}, open(sys.argv[1], "w"))
