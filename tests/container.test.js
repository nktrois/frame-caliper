const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { fpsFromBuffer, fpsFromFile } = require("../container.js");

const read = name => {
  const b = fs.readFileSync(path.join(__dirname, "..", name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};

test("frame rate read from MP4 and MOV files", () => {
  assert.strictEqual(fpsFromBuffer(read("example/sample.mp4")), 30);
  assert.strictEqual(fpsFromBuffer(read("tests/fixtures/ntsc.mp4")), 29.97);
  assert.strictEqual(fpsFromBuffer(read("tests/fixtures/pal.mov")), 25);
});

test("other containers give null", () => {
  assert.strictEqual(fpsFromBuffer(read("tests/fixtures/pal.webm")), null);
  assert.strictEqual(fpsFromBuffer(read("example/parts.png")), null);
});

test("only the moov box is read from a blob", async () => {
  const buf = read("example/sample.mp4");
  let bytes = 0;
  const blob = {
    size: buf.byteLength,
    slice: (a, b) => ({ arrayBuffer: async () => { bytes += Math.min(b, buf.byteLength) - a; return buf.slice(a, b); } }),
  };
  assert.strictEqual(await fpsFromFile(blob), 30);
  assert.ok(bytes < buf.byteLength / 4);
});
