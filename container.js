"use strict";

// Frame rate read from an MP4 / MOV file: sample count and durations of the
// first video track (moov > trak > mdia > mdhd, stts). Returns null for other
// containers or when the boxes are missing.

const COMMON_RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 119.88, 120, 240];

function fourcc(view, at) {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

function boxSize(view, at, end) {
  let size = view.getUint32(at), head = 8;
  if (size === 1) {
    size = Number(view.getBigUint64(at + 8));
    head = 16;
  } else if (size === 0) {
    size = end - at;
  }
  return { size, head };
}

function children(view, start, end) {
  const out = [];
  let at = start;
  while (at + 8 <= end) {
    const { size, head } = boxSize(view, at, end);
    if (size < head || at + size > end) break;
    out.push({ type: fourcc(view, at + 4), start: at + head, end: at + size });
    at += size;
  }
  return out;
}

function child(view, box, type) {
  return children(view, box.start, box.end).find(b => b.type === type) || null;
}

function videoTiming(view, moov) {
  for (const trak of children(view, moov.start, moov.end)) {
    if (trak.type !== "trak") continue;
    const mdia = child(view, trak, "mdia");
    const hdlr = mdia && child(view, mdia, "hdlr");
    if (!hdlr || fourcc(view, hdlr.start + 8) !== "vide") continue;
    const mdhd = child(view, mdia, "mdhd");
    const minf = child(view, mdia, "minf");
    const stbl = minf && child(view, minf, "stbl");
    const stts = stbl && child(view, stbl, "stts");
    if (!mdhd || !stts) continue;
    const timescale = view.getUint32(mdhd.start + (view.getUint8(mdhd.start) === 1 ? 20 : 12));
    const n = view.getUint32(stts.start + 4);
    const entries = [];
    for (let i = 0; i < n; i++) {
      const at = stts.start + 8 + 8 * i;
      if (at + 8 > stts.end) break;
      entries.push({ count: view.getUint32(at), delta: view.getUint32(at + 4) });
    }
    if (timescale > 0 && entries.length) return { timescale, entries };
  }
  return null;
}

// Phones record at a slightly variable rate and drop a frame now and then.
// The gaps far from the usual one are left out of the average.
function rateFromTiming(timing) {
  if (!timing) return null;
  const byDelta = new Map();
  for (const e of timing.entries) byDelta.set(e.delta, (byDelta.get(e.delta) || 0) + e.count);
  let usual = 0, most = 0;
  for (const [delta, count] of byDelta) if (count > most) { usual = delta; most = count; }
  if (!usual) return null;
  let frames = 0, ticks = 0;
  for (const [delta, count] of byDelta) {
    if (delta < usual * 0.75 || delta > usual * 1.25) continue;
    frames += count;
    ticks += count * delta;
  }
  const fps = frames * timing.timescale / ticks;
  let best = null;
  for (const c of COMMON_RATES) {
    const err = Math.abs(fps - c) / c;
    if (err < 0.0002 && (!best || err < best.err)) best = { c, err };
  }
  return best ? best.c : Math.round(fps * 1000) / 1000;
}

// buffer: ArrayBuffer holding a whole moov box or a whole file
function fpsFromBuffer(buffer) {
  const view = new DataView(buffer);
  const moov = children(view, 0, view.byteLength).find(b => b.type === "moov");
  return moov ? rateFromTiming(videoTiming(view, moov)) : null;
}

// blob: File or Blob. Only the box headers and the moov box are read.
async function fpsFromFile(blob) {
  try {
    let at = 0;
    while (at + 8 <= blob.size) {
      const head = new DataView(await blob.slice(at, at + 16).arrayBuffer());
      const { size } = boxSize(head, 0, blob.size - at);
      if (size < 8) return null;
      if (fourcc(head, 4) === "moov") {
        if (size > 256 * 1024 * 1024) return null;
        return fpsFromBuffer(await blob.slice(at, at + size).arrayBuffer());
      }
      at += size;
    }
  } catch (e) {
    return null;
  }
  return null;
}

if (typeof module !== "undefined") module.exports = { fpsFromBuffer, fpsFromFile };
