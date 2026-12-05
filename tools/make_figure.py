"""Draws docs/refinement-light.png and docs/refinement-dark.png, the figure of the
README that shows how a click is moved onto the edge (needs numpy and matplotlib).
"""
from pathlib import Path

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

DOCS = Path(__file__).resolve().parent.parent / "docs"
HALF, ROWS = 6, 5
TRUE_EDGE = 20.37
CLICK = 17.6

rng = np.random.default_rng(4)
W, H = 36, 17
xx = np.arange(W)[None, :].repeat(H, 0).astype(float)
img = 70 + 120 / (1 + np.exp(-(xx - TRUE_EDGE) / 0.9)) + rng.normal(0, 7, (H, W))
yc = H // 2

# same steps as refine.js, horizontal case
x0 = int(round(CLICK)) - HALF - 3
x1 = int(round(CLICK)) + HALF + 4
prof = img[yc - ROWS:yc + ROWS + 1, x0:x1].mean(0)
smooth = np.convolve(prof, [0.25, 0.5, 0.25], mode="same")
grad = np.abs(np.gradient(smooth))
lo, hi = 3, len(grad) - 3
k = lo + int(np.argmax(grad[lo:hi]))
a, b, c = grad[k - 1], grad[k], grad[k + 1]
dk = float(np.clip(0.5 * (a - c) / (a - 2 * b + c), -0.5, 0.5))
found = x0 + k + dk
xs = np.arange(x0, x1)

THEMES = {
    "light": dict(bg="#ffffff", fg="#1f2328", muted="#656d76", grid="#d0d7de", prof="#57606a",
                  grad="#9a6700", fit="#cf222e", click="#0969da", found="#1a7f37"),
    "dark": dict(bg="#0d1117", fg="#e6edf3", muted="#8d96a0", grid="#30363d", prof="#adbac7",
                 grad="#d29922", fit="#ff7b72", click="#58a6ff", found="#3fb950"),
}


def draw(name, t):
    plt.rcParams.update({"font.size": 10, "font.family": "DejaVu Sans", "text.color": t["fg"],
                         "axes.labelcolor": t["muted"], "xtick.color": t["muted"], "ytick.color": t["muted"],
                         "axes.edgecolor": t["grid"]})
    fig, (ax0, ax1) = plt.subplots(1, 2, figsize=(9.6, 3.4), gridspec_kw={"width_ratios": [1, 1.25]})
    fig.patch.set_facecolor(t["bg"])
    for ax in (ax0, ax1):
        ax.set_facecolor(t["bg"])
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)

    ax0.imshow(img, cmap="gray", vmin=40, vmax=220, extent=(-0.5, W - 0.5, H - 0.5, -0.5), interpolation="nearest")
    ax0.add_patch(plt.Rectangle((xs[lo] - 0.5, yc - ROWS - 0.5), hi - lo, 2 * ROWS + 1, fill=False,
                                ec=t["grad"], lw=1.2, ls="--"))
    ax0.plot([CLICK], [yc], marker="+", ms=14, mew=2, color=t["click"])
    ax0.plot([found, found], [yc - ROWS - 0.5, yc + ROWS + 0.5], color=t["found"], lw=2)
    ax0.set_xlim(x0 - 2, x1 + 1)
    ax0.set_ylim(H - 0.5, -0.5)
    ax0.set_xticks([]); ax0.set_yticks([])
    ax0.set_title("Pixels around the click", color=t["fg"], fontsize=10.5, loc="left")

    ax1.plot(xs[lo:hi], prof[lo:hi], "o-", color=t["prof"], ms=3, lw=1, label="profile, mean of 11 lines")
    ax1.set_ylabel("intensity")
    ax1.set_xlabel("x (px)")
    g = ax1.twinx()
    g.bar(xs[lo:hi], grad[lo:hi], width=0.6, color=t["grad"], alpha=0.55, label="|gradient|")
    p = np.polyfit([x0 + k - 1, x0 + k, x0 + k + 1], [a, b, c], 2)
    fx = np.linspace(x0 + k - 1.3, x0 + k + 1.3, 60)
    g.plot(fx, np.polyval(p, fx), color=t["fit"], lw=2, label="parabola on the peak")
    g.set_ylim(0, grad[lo:hi].max() * 1.6)
    g.set_yticks([])
    for s in g.spines.values():
        s.set_visible(False)
    ax1.axvline(CLICK, color=t["click"], lw=1.5, ls=":")
    ax1.axvline(found, color=t["found"], lw=2)
    ax1.text(CLICK, ax1.get_ylim()[1], " click", color=t["click"], va="top", ha="right")
    ax1.text(found, ax1.get_ylim()[1], f" edge {found:.2f}", color=t["found"], va="top")
    ax1.set_title(f"Search ±{HALF} px, strongest gradient, parabola", color=t["fg"], fontsize=10.5, loc="left")
    h0, l0 = ax1.get_legend_handles_labels()
    h1, l1 = g.get_legend_handles_labels()
    ax1.legend(h0 + h1, l0 + l1, loc="upper left", frameon=False, fontsize=8.5, labelcolor=t["muted"])
    fig.tight_layout()
    fig.savefig(DOCS / f"refinement-{name}.png", dpi=110, facecolor=t["bg"])
    plt.close(fig)


if __name__ == "__main__":
    DOCS.mkdir(exist_ok=True)
    for name, theme in THEMES.items():
        draw(name, theme)
    print(f"click {CLICK}, edge found at {found:.3f}, true edge {TRUE_EDGE}")
