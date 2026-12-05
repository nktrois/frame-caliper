// Sub-pixel edge finder.
//
// Around a clicked point, a short intensity profile is taken along a direction
// (horizontal for left/right edges), averaged over a few parallel lines and
// lightly smoothed. The edge is the strongest gradient in that profile, located
// to a fraction of a pixel with a parabola through the three samples around it.
//
// Coordinates follow the matplotlib / OpenCV convention: pixel (i, j) has its
// centre at x = i, y = j.

(function (root) {
  function pixel(gray, w, h, x, y) {
    if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
    if (y < 0) y = 0; else if (y > h - 1) y = h - 1;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
    const fx = x - x0, fy = y - y0;
    const a = gray[y0 * w + x0], b = gray[y0 * w + x1];
    const c = gray[y1 * w + x0], d = gray[y1 * w + x1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  // Returns the refined point and how far (in px, along the direction) it moved.
  // half: search half-width in px, rows: the profile is averaged over 2*rows+1 lines.
  function refineEdge(gray, w, h, x, y, opts) {
    const o = opts || {};
    const half = o.half == null ? 6 : o.half;
    const rows = o.rows == null ? 5 : o.rows;
    let dx = o.dx == null ? 1 : o.dx, dy = o.dy == null ? 0 : o.dy;
    const norm = Math.hypot(dx, dy) || 1;
    dx /= norm; dy /= norm;
    const nx = -dy, ny = dx;

    const cx = Math.round(x), cy = Math.round(y);
    const n = 2 * (half + 3) + 1;
    const prof = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = i - (half + 3);
      let sum = 0;
      for (let k = -rows; k <= rows; k++) {
        sum += pixel(gray, w, h, cx + s * dx + k * nx, cy + s * dy + k * ny);
      }
      prof[i] = sum / (2 * rows + 1);
    }

    // [0.25, 0.5, 0.25] smoothing with zero padding, like numpy's mode="same"
    const sm = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sm[i] = 0.5 * prof[i] + 0.25 * (i > 0 ? prof[i - 1] : 0) + 0.25 * (i < n - 1 ? prof[i + 1] : 0);
    }
    const g = new Float64Array(n);
    g[0] = Math.abs(sm[1] - sm[0]);
    g[n - 1] = Math.abs(sm[n - 1] - sm[n - 2]);
    for (let i = 1; i < n - 1; i++) g[i] = Math.abs(sm[i + 1] - sm[i - 1]) / 2;

    // the outer samples are spoilt by the padding, skip them
    const lo = 3, hi = n - 3;
    let k = lo;
    for (let i = lo + 1; i < hi; i++) if (g[i] > g[k]) k = i;
    const a = g[k - 1], b = g[k], c = g[k + 1];
    const den = a - 2 * b + c;
    let dk = den !== 0 ? 0.5 * (a - c) / den : 0;
    dk = Math.max(-0.5, Math.min(0.5, dk));

    const s = k - (half + 3) + dk;
    const rx = cx + s * dx, ry = cy + s * dy;
    return { x: rx, y: ry, shift: (rx - x) * dx + (ry - y) * dy };
  }

  const api = { refineEdge, pixel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(this);
