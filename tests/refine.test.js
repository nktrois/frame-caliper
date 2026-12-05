const test = require("node:test");
const assert = require("node:assert");
const { refineEdge } = require("../refine.js");
const ref = require("./fixtures/python_reference.json");

function stepImage(w, h, edgeX, blur) {
  const gray = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) gray[y * w + x] = 50 + 150 / (1 + Math.exp(-(x - edgeX) / blur));
  }
  return gray;
}

test("matches the original Python implementation", () => {
  const gray = Float32Array.from(ref.gray);
  for (const c of ref.cases) {
    const got = refineEdge(gray, ref.w, ref.h, c.x, c.y, { half: 6, rows: 5 }).x;
    assert.ok(Math.abs(got - c.expected) < 1e-6, `(${c.x}, ${c.y}): ${got} vs ${c.expected}`);
  }
});

test("finds a blurred step to a fraction of a pixel", () => {
  const gray = stepImage(60, 30, 30.3, 1.0);
  for (const x of [26, 28, 31, 34]) {
    const got = refineEdge(gray, 60, 30, x, 15, { half: 6, rows: 3 }).x;
    assert.ok(Math.abs(got - 30.3) < 0.15, `click ${x} -> ${got}`);
  }
});

test("works along an oblique direction", () => {
  const w = 80, h = 80;
  const gray = new Float32Array(w * h);
  const dx = Math.SQRT1_2, dy = Math.SQRT1_2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) gray[y * w + x] = 40 + 160 / (1 + Math.exp(-((x * dx + y * dy) - 50) / 1.2));
  }
  const r = refineEdge(gray, w, h, 33, 34, { half: 6, rows: 3, dx: 1, dy: 1 });
  assert.ok(Math.abs(r.x * dx + r.y * dy - 50) < 0.2, JSON.stringify(r));
});

test("shift is measured along the direction", () => {
  const gray = stepImage(60, 30, 30.3, 1.0);
  const r = refineEdge(gray, 60, 30, 28, 15, { half: 6, rows: 3 });
  assert.ok(Math.abs(r.shift - (r.x - 28)) < 1e-9);
});
