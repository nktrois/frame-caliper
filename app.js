"use strict";

const $ = sel => document.querySelector(sel);

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|ogv)$/i;
const IMAGE_EXT = /\.(png|jpe?g|bmp|gif|webp|tiff?|avif)$/i;
const COLORS = { a: "#22d3ee", b: "#e879f9", line: "#facc15", ref: "#4ade80", trash: "#ef4444" };

const state = {
  source: null,        // { kind: "video" | "images", id, name, duration }
  frames: [],          // { name, t, index, seek } for video, { name, file } for images
  i: 0,
  data: {},            // frame name -> { L: [{x, y}], R: [...], ref: [...] }
  trash: new Set(),
  history: {},         // frame name -> stack of JSON snapshots
  img: null,           // current frame { canvas, gray, w, h, name }
  view: { scale: 1, ox: 0, oy: 0 },
  cursor: null,
};

const prefs = {
  mode: "edges", refine: true, half: 6, rows: 5, rotation: 0,
  refMm: 10, mmPx: null, start: 0, end: null, step: 1, fps: 30,
};

const video = $("#video");
const canvas = $("#view");
const ctx = canvas.getContext("2d");

// ---------------------------------------------------------------- storage

function store(key, value) {
  try { localStorage.setItem("frame-caliper:" + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}

function recall(key) {
  try { return JSON.parse(localStorage.getItem("frame-caliper:" + key)); } catch (e) { return null; }
}

let saveTimer = 0;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    store("prefs", prefs);
    if (state.source) {
      store("session:" + state.source.id, {
        data: state.data, trash: [...state.trash], prefs, saved: Date.now(),
      });
    }
  }, 400);
}

// ---------------------------------------------------------------- frame data

function emptyFrame() { return { L: [], R: [], ref: [] }; }

function frameData(name) {
  if (!state.data[name]) state.data[name] = emptyFrame();
  return state.data[name];
}

function hasPairs(d) { return d && Math.min(d.L.length, d.R.length) > 0; }

function current() { return state.frames[state.i]; }

function snapshot(name) {
  const h = state.history[name] || (state.history[name] = []);
  h.push(JSON.stringify(frameData(name)));
  if (h.length > 200) h.shift();
}

function previousMeasured(k) {
  for (let j = k - 1; j >= 0; j--) {
    const name = state.frames[j].name;
    if (!state.trash.has(name) && hasPairs(state.data[name])) return state.data[name];
  }
  return null;
}

function scaleAt(k) {
  for (let j = Math.min(k, state.frames.length - 1); j >= 0; j--) {
    const name = state.frames[j].name;
    if (state.trash.has(name) && j !== k) continue;
    const d = state.data[name];
    if (d && d.ref.length >= 2) {
      const [r1, r2] = d.ref;
      const refPx = Math.hypot(r2.x - r1.x, r2.y - r1.y);
      if (refPx > 0 && prefs.refMm > 0) return { refPx, mmPerPx: prefs.refMm / refPx, from: name, r1, r2 };
    }
  }
  if (prefs.mmPx > 0) return { refPx: null, mmPerPx: prefs.mmPx, from: "fixed" };
  return null;
}

// Pairs of the frame with refined positions. img may be null (raw clicks only).
function measure(d, img) {
  const out = [];
  if (!d) return out;
  const n = Math.min(d.L.length, d.R.length);
  const refine = prefs.refine && img;
  const opts = { half: prefs.half, rows: prefs.rows };
  for (let i = 0; i < n; i++) {
    const a = d.L[i], b = d.R[i];
    if (prefs.mode === "edges") {
      const y = (a.y + b.y) / 2;
      let xa = a.x, xb = b.x;
      if (refine) {
        xa = refineEdge(img.gray, img.w, img.h, a.x, y, opts).x;
        xb = refineEdge(img.gray, img.w, img.h, b.x, y, opts).x;
      }
      out.push({ ac: a, bc: b, a: { x: xa, y }, b: { x: xb, y }, px: xb - xa, sa: xa - a.x, sb: xb - b.x });
    } else {
      let ra = a, rb = b, sa = 0, sb = 0;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (refine && len > 0) {
        const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
        sa = refineEdge(img.gray, img.w, img.h, a.x, a.y, { ...opts, dx, dy }).shift;
        sb = refineEdge(img.gray, img.w, img.h, b.x, b.y, { ...opts, dx, dy }).shift;
        ra = { x: a.x + sa * dx, y: a.y + sa * dy };
        rb = { x: b.x + sb * dx, y: b.y + sb * dy };
      }
      out.push({ ac: a, bc: b, a: ra, b: rb, px: Math.hypot(rb.x - ra.x, rb.y - ra.y), sa, sb });
    }
  }
  return out;
}

// ---------------------------------------------------------------- loading frames

const cache = new Map();
const CACHE_SIZE = 24;
let queue = Promise.resolve();

function loadFrame(k) {
  const job = queue.then(() => loadFrameNow(k));
  queue = job.catch(() => {});
  return job;
}

async function loadFrameNow(k) {
  const f = state.frames[k];
  const key = f.name + "|" + prefs.rotation;
  if (cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key); cache.set(key, hit);
    return hit;
  }
  let src, sw, sh, bitmap = null;
  if (state.source.kind === "video") {
    await seek(f.seek);
    src = video; sw = video.videoWidth; sh = video.videoHeight;
  } else {
    bitmap = await createImageBitmap(f.file);
    src = bitmap; sw = bitmap.width; sh = bitmap.height;
  }
  const img = rasterize(src, sw, sh, prefs.rotation);
  img.name = f.name;
  if (bitmap) bitmap.close();
  cache.set(key, img);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return img;
}

function rasterize(src, sw, sh, rot) {
  const c = document.createElement("canvas");
  const swap = rot === 90 || rot === 270;
  c.width = swap ? sh : sw;
  c.height = swap ? sw : sh;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.translate(c.width / 2, c.height / 2);
  g.rotate(rot * Math.PI / 180);
  g.drawImage(src, -sw / 2, -sh / 2);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const gray = new Float32Array(c.width * c.height);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
  }
  return { canvas: c, gray, w: c.width, h: c.height };
}

function seek(t) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 1e-6 && video.readyState >= 2) return resolve();
    const timer = setTimeout(() => { done(); reject(new Error("seek timed out")); }, 15000);
    const ok = () => {
      done();
      if (Math.abs(video.currentTime - t) > 0.5 / prefs.fps) reject(new Error("the browser could not seek in this video"));
      else resolve();
    };
    const fail = () => { done(); reject(new Error("the video could not be decoded")); };
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("seeked", ok);
      video.removeEventListener("error", fail);
    };
    video.addEventListener("seeked", ok);
    video.addEventListener("error", fail);
    video.currentTime = t;
  });
}

function guessFps() {
  if (!video.requestVideoFrameCallback) return Promise.resolve(null);
  return new Promise(resolve => {
    const times = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      video.pause();
      video.playbackRate = 1;
      const d = [];
      for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1]) d.push(times[i] - times[i - 1]);
      if (d.length < 2) return resolve(null);
      d.sort((p, q) => p - q);
      // frames are often skipped during playback, so look for the lowest usual
      // rate of which every gap is a whole number of frames
      const rates = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 119.88, 120, 240];
      const exact = rates.find(c => d.every(x => Math.abs(x * c - Math.round(x * c)) < 0.0003 && Math.round(x * c) >= 1));
      if (exact) return resolve(exact);
      if (d.length < 4) return resolve(null);
      let fps = 1 / d[Math.floor(d.length / 2)];
      let best = null;
      for (const c of rates) {
        const err = Math.abs(fps - c) / c;
        if (err < 0.015 && (!best || err < best.err)) best = { c, err };
      }
      if (best) fps = best.c;
      resolve(Math.round(fps * 1000) / 1000);
    };
    const onFrame = (now, meta) => {
      times.push(meta.mediaTime);
      if (times.length >= 16) finish();
      else if (!finished) video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
    video.playbackRate = 0.25;
    video.play().catch(finish);
    setTimeout(finish, 3000);
  });
}

// ---------------------------------------------------------------- opening sources

function baseName(name) { return name.replace(/\.[^.]+$/, ""); }

function frameName(index) { return "frame_" + String(index).padStart(6, "0"); }

async function handleFiles(list) {
  const files = [...list];
  const csv = files.find(f => /\.csv$/i.test(f.name));
  const vid = files.find(f => f.type.startsWith("video/") || VIDEO_EXT.test(f.name));
  const imgs = files.filter(f => f.type.startsWith("image/") || IMAGE_EXT.test(f.name));
  if (vid) await openVideo(vid, vid.name, vid.name + ":" + vid.size);
  else if (imgs.length) await openImages(imgs);
  if (csv) await importCSV(csv);
  if (!vid && !imgs.length && !csv) toast("Unsupported file type.");
}

function resetSession(source) {
  if (video.src && video.src.startsWith("blob:")) URL.revokeObjectURL(video.src);
  state.source = source;
  state.data = {};
  state.trash = new Set();
  state.history = {};
  state.i = 0;
  state.img = null;
  cache.clear();
  $("#session-name").value = baseName(source.name);
  $("#empty").hidden = true;
}

async function openVideo(blob, name, id) {
  setBusy(true, "Opening video…");
  const url = URL.createObjectURL(blob);
  resetSession({ kind: "video", id, name, duration: 0 });
  try {
    await new Promise((resolve, reject) => {
      const ok = () => { off(); resolve(); };
      const fail = () => { off(); reject(new Error("decode")); };
      const off = () => { video.removeEventListener("loadeddata", ok); video.removeEventListener("error", fail); };
      video.addEventListener("loadeddata", ok);
      video.addEventListener("error", fail);
      video.src = url;
      video.load();
    });
  } catch (e) {
    setBusy(false);
    $("#source-info").textContent = name + ": this browser cannot decode the video. " +
      "Try another browser, or convert it to H.264 MP4 (see the README).";
    $("#empty").hidden = false;
    state.source = null;
    return;
  }
  state.source.duration = video.duration;
  const fps = await fpsFromFile(blob) || await guessFps();
  prefs.fps = fps || prefs.fps || 30;
  prefs.start = 0;
  prefs.end = Math.floor(video.duration * 1000) / 1000;
  if (!(prefs.step > 0)) prefs.step = 1;
  syncInputs();
  $("#video-range").hidden = false;
  $("#source-info").textContent = `${name}: ${video.videoWidth} × ${video.videoHeight}, ` +
    `${video.duration.toFixed(2)} s, ${fps ? fps + " fps (detected)" : "frame rate unknown, " + prefs.fps + " fps assumed: check it"}`;
  buildVideoFrames();
  setBusy(false);
  offerRestore();
  await go(0, true);
}

async function openImages(files) {
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const id = files.map(f => f.name + ":" + f.size).join("|").slice(0, 400);
  resetSession({ kind: "images", id, name: files.length === 1 ? files[0].name : files[0].name.replace(/\.[^.]+$/, "") + "_set" });
  const seen = {};
  state.frames = files.map(file => {
    let name = baseName(file.name);
    if (seen[name]) name += "_" + (++seen[name]); else seen[name] = 1;
    return { name, file, t: null, index: null };
  });
  $("#video-range").hidden = true;
  $("#source-info").textContent = files.length === 1 ? files[0].name : `${files.length} images`;
  updateSlider();
  offerRestore();
  await go(0, true);
}

function buildVideoFrames(extra) {
  const fps = prefs.fps, dur = state.source.duration;
  const last = Math.max(0, Math.floor(dur * fps - 1e-6));
  const end = Math.min(prefs.end == null ? dur : prefs.end, dur);
  const step = Math.max(prefs.step, 1 / fps);
  const idx = new Set();
  for (let t = prefs.start; t <= end + 1e-9; t += step) idx.add(Math.min(last, Math.round(t * fps)));
  for (const k of extra || []) if (k >= 0 && k <= last) idx.add(k);
  // keep the frames that already have measurements even if they fall outside the new range
  for (const name of Object.keys(state.data)) {
    const m = /^frame_(\d+)$/.exec(name);
    if (m && (hasPairs(state.data[name]) || state.data[name].ref.length)) idx.add(+m[1]);
  }
  for (const name of state.trash) {
    const m = /^frame_(\d+)$/.exec(name);
    if (m) idx.add(+m[1]);
  }
  const keep = current() ? current().name : null;
  state.frames = [...idx].sort((p, q) => p - q).map(index => ({
    name: frameName(index), index, t: index / fps,
    seek: Math.min((index + 0.5) / fps, Math.max(0, dur - 0.0005)),
  }));
  cache.clear();
  const j = state.frames.findIndex(f => f.name === keep);
  state.i = j >= 0 ? j : 0;
  updateSlider();
}

function offerRestore() {
  const s = recall("session:" + state.source.id);
  const box = $("#restore");
  const useful = s && (Object.values(s.data || {}).some(d => d.L.length || d.R.length || d.ref.length) || (s.trash || []).length);
  box.hidden = !useful;
  if (!useful) return;
  box.querySelector("span").textContent =
    `A previous session for this file was found (${new Date(s.saved).toLocaleString()}).`;
  $("#btn-restore").onclick = async () => {
    box.hidden = true;
    state.data = s.data || {};
    state.trash = new Set(s.trash || []);
    const keepRot = prefs.rotation;
    Object.assign(prefs, s.prefs || {});
    if (prefs.rotation !== keepRot) cache.clear();
    syncInputs();
    if (state.source.kind === "video") buildVideoFrames();
    await go(state.i, true);
  };
  $("#btn-restore-no").onclick = () => { box.hidden = true; };
}

async function openExample(kind) {
  // fetched whole, so that seeking does not depend on the web server
  const file = kind === "video" ? "sample.mp4" : "parts.png";
  let blob;
  try {
    const r = await fetch("example/" + file);
    if (!r.ok) throw new Error(r.status);
    blob = await r.blob();
  } catch (e) {
    return toast("The example could not be loaded. When index.html is opened from disk, use the Open button instead.");
  }
  const f = new File([blob], file, { type: kind === "video" ? "video/mp4" : "image/png" });
  if (kind === "video") await openVideo(f, file, "example:" + file);
  else await openImages([f]);
}

// ---------------------------------------------------------------- navigation

let loadToken = 0;

async function go(k, refit) {
  if (!state.frames.length) return;
  k = Math.max(0, Math.min(state.frames.length - 1, k));
  state.i = k;
  $("#slider").value = k;
  const token = ++loadToken;
  const slow = setTimeout(() => setBusy(true), 150);
  try {
    const img = await loadFrame(k);
    if (token !== loadToken) return;
    const prev = state.img;
    state.img = img;
    if (refit || !prev || prev.w !== img.w || prev.h !== img.h) fit();
  } catch (e) {
    if (token !== loadToken) return;
    state.img = null;
    if (e && e.name === "SecurityError") {
      toast("The browser blocks reading this file's pixels. Open index.html through a web server (GitHub Pages, or python -m http.server) to use the examples.");
    } else toast("Could not read this frame: " + (e && e.message ? e.message : e));
  } finally {
    clearTimeout(slow);
    if (token === loadToken) setBusy(false);
  }
  render();
}

function step(delta) {
  const k = state.i + delta;
  if (k >= 0 && k < state.frames.length) go(k);
}

function updateSlider() {
  const s = $("#slider");
  s.max = Math.max(0, state.frames.length - 1);
  s.value = state.i;
}

// ---------------------------------------------------------------- view

function stageSize() {
  const r = $("#stage").getBoundingClientRect();
  return { w: r.width, h: r.height };
}

function resizeCanvas() {
  const { w, h } = stageSize();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  render();
}

function fit() {
  if (!state.img) return;
  const { w, h } = stageSize();
  const s = Math.min(w / state.img.w, h / state.img.h) * 0.96;
  state.view = { scale: s, ox: (w - state.img.w * s) / 2, oy: (h - state.img.h * s) / 2 };
}

function zoomAt(factor, sx, sy) {
  const v = state.view;
  const s = Math.max(0.02, Math.min(80, v.scale * factor));
  v.ox = sx - (sx - v.ox) * s / v.scale;
  v.oy = sy - (sy - v.oy) * s / v.scale;
  v.scale = s;
  render();
}

function toImage(sx, sy) {
  const v = state.view;
  return { x: (sx - v.ox) / v.scale - 0.5, y: (sy - v.oy) / v.scale - 0.5 };
}

// ---------------------------------------------------------------- drawing

function render() {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const img = state.img;
  if (img && current() && img.name === current().name) {
    const v = state.view;
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.ox, dpr * v.oy);
    ctx.imageSmoothingEnabled = v.scale < 3;
    ctx.drawImage(img.canvas, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = p => ({ x: (p.x + 0.5) * v.scale + v.ox, y: (p.y + 0.5) * v.scale + v.oy });
    drawOverlay(ctx, T, 1);
    if (state.trash.has(current().name)) {
      const { w, h } = stageSize();
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.trash;
      ctx.globalAlpha = 0.85;
      ctx.font = "bold 44px system-ui, sans-serif";
      ctx.fillText("TRASHED", w / 2, h / 2);
      ctx.font = "16px system-ui, sans-serif";
      ctx.fillText("press X to restore this frame", w / 2, h / 2 + 30);
      ctx.restore();
    }
  }
  updatePanel();
}

function outlinedText(g, text, x, y, u) {
  g.lineWidth = 3 * u;
  g.strokeStyle = "rgba(0,0,0,0.75)";
  g.strokeText(text, x, y);
  g.fillText(text, x, y);
}

function drawOverlay(g, T, u) {
  const f = current();
  const d = state.data[f.name] || emptyFrame();
  const sc = scaleAt(state.i);
  g.save();
  g.lineCap = "round";
  g.font = `${12 * u}px system-ui, sans-serif`;
  g.textBaseline = "middle";

  if (!hasPairs(d)) {
    const prev = previousMeasured(state.i);
    if (prev) {
      g.globalAlpha = 0.35;
      drawPairs(g, T, u, measure(prev, null), null, false);
      g.globalAlpha = 1;
    }
  }
  drawPairs(g, T, u, measure(d, state.img), sc, true);

  const n = Math.min(d.L.length, d.R.length);
  for (const [list, color] of [[d.L, COLORS.a], [d.R, COLORS.b]]) {
    for (let k = n; k < list.length; k++) {
      const p = T(list[k]);
      g.strokeStyle = color;
      g.lineWidth = 2.5 * u;
      g.beginPath(); g.arc(p.x, p.y, 9 * u, 0, 2 * Math.PI); g.stroke();
    }
  }

  g.strokeStyle = g.fillStyle = COLORS.ref;
  g.lineWidth = 2 * u;
  for (const r of d.ref) {
    const p = T(r);
    g.beginPath();
    g.moveTo(p.x - 9 * u, p.y); g.lineTo(p.x + 9 * u, p.y);
    g.moveTo(p.x, p.y - 9 * u); g.lineTo(p.x, p.y + 9 * u);
    g.stroke();
  }
  if (d.ref.length >= 2) {
    const p = T(d.ref[0]), q = T(d.ref[1]);
    g.lineWidth = 1 * u;
    g.setLineDash([6 * u, 4 * u]);
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    g.setLineDash([]);
    const px = Math.hypot(d.ref[1].x - d.ref[0].x, d.ref[1].y - d.ref[0].y);
    outlinedText(g, `${prefs.refMm} mm = ${px.toFixed(2)} px`, (p.x + q.x) / 2 + 10 * u, (p.y + q.y) / 2 - 12 * u, u);
  }
  g.restore();
}

function drawPairs(g, T, u, pairs, sc, labels) {
  for (const m of pairs) {
    const a = T(m.a), b = T(m.b);
    g.strokeStyle = COLORS.line;
    g.lineWidth = 1 * u;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    // marks across the measured direction
    let nx = 0, ny = 1;
    if (prefs.mode === "points") {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      nx = -(b.y - a.y) / len; ny = (b.x - a.x) / len;
    }
    const half = (prefs.mode === "edges" ? 15 : 11) * u;
    for (const [p, color] of [[a, COLORS.a], [b, COLORS.b]]) {
      g.strokeStyle = color;
      g.lineWidth = 3 * u;
      g.beginPath();
      g.moveTo(p.x - nx * half, p.y - ny * half);
      g.lineTo(p.x + nx * half, p.y + ny * half);
      g.stroke();
    }
    if (labels) {
      g.fillStyle = COLORS.line;
      let text = `${m.px.toFixed(2)} px`;
      if (sc) text += ` · ${(m.px * sc.mmPerPx).toFixed(4)} mm`;
      const right = Math.max(a.x, b.x);
      const y = prefs.mode === "edges" ? b.y : (a.y + b.y) / 2;
      outlinedText(g, text, right + 10 * u, y, u);
    }
  }
}

// ---------------------------------------------------------------- side panel

function fmt(v, n) { return v == null || !isFinite(v) ? "" : v.toFixed(n); }

function updatePanel() {
  const f = current();
  const status = $("#status");
  if (!f) { status.textContent = ""; return; }
  const d = state.data[f.name] || emptyFrame();
  const pairs = measure(d, state.img && state.img.name === f.name ? state.img : null);
  const sc = scaleAt(state.i);

  const tbody = $("#table tbody");
  tbody.textContent = "";
  pairs.forEach((m, k) => {
    const tr = document.createElement("tr");
    const shift = prefs.refine ? `${m.sa >= 0 ? "+" : ""}${m.sa.toFixed(2)} / ${m.sb >= 0 ? "+" : ""}${m.sb.toFixed(2)}` : "off";
    for (const s of [k + 1, m.px.toFixed(3), sc ? (m.px * sc.mmPerPx).toFixed(4) : "", shift]) {
      const td = document.createElement("td");
      td.textContent = s;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  if (!pairs.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.className = "muted";
    td.textContent = prefs.mode === "edges" ? "Left click a left edge, right click the right edge." : "Click two points.";
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  let measured = 0;
  for (const fr of state.frames) if (!state.trash.has(fr.name) && hasPairs(state.data[fr.name])) measured++;
  $("#summary").textContent = `${measured} of ${state.frames.length} frames measured` +
    (state.trash.size ? `, ${state.trash.size} trashed` : "");

  const si = $("#scale-info");
  if (!sc) si.textContent = "No scale yet: distances in pixels only.";
  else if (sc.from === "fixed") si.textContent = `Fixed scale: ${sc.mmPerPx} mm/px.`;
  else si.textContent = `${sc.mmPerPx.toFixed(6)} mm/px (${sc.refPx.toFixed(2)} px for ${prefs.refMm} mm` +
    (sc.from === f.name ? ", this frame)" : `, from ${sc.from})`);

  const t = f.t != null ? ` · t = ${f.t.toFixed(3)} s` : "";
  status.textContent = `${state.i + 1} / ${state.frames.length} · ${f.name}${t} · ` +
    `${pairs.length} pair${pairs.length === 1 ? "" : "s"} · refs ${Math.min(d.ref.length, 2)}/2 · ` +
    `refinement ${prefs.refine ? "on" : "off"}` + (state.trash.has(f.name) ? " · TRASHED" : "");

  const c = state.cursor;
  $("#cursor").textContent = c && state.img
    ? `x ${c.x.toFixed(1)}  y ${c.y.toFixed(1)}  ·  ${Math.round(state.view.scale * 100)} %` : "";
}

// ---------------------------------------------------------------- editing

function addPoint(p, kind) {
  const f = current();
  if (!f || !state.img) return;
  const d = frameData(f.name);
  snapshot(f.name);
  if (kind === "ref") {
    if (d.ref.length >= 2) d.ref = [];
    d.ref.push(p);
  } else if (prefs.mode === "points") {
    (d.L.length <= d.R.length ? d.L : d.R).push(p);
  } else if (kind === "right") d.R.push(p);
  else d.L.push(p);
  saveSoon();
  render();
}

function undo() {
  const f = current();
  if (!f) return;
  const h = state.history[f.name];
  if (!h || !h.length) return toast("Nothing to undo on this frame.");
  state.data[f.name] = JSON.parse(h.pop());
  saveSoon();
  render();
}

function clearFrame() {
  const f = current();
  if (!f) return;
  snapshot(f.name);
  state.data[f.name] = emptyFrame();
  saveSoon();
  render();
}

function copyPrevious() {
  const f = current();
  if (!f) return;
  const prev = previousMeasured(state.i);
  if (!prev) return toast("No earlier frame with measurements.");
  snapshot(f.name);
  state.data[f.name] = JSON.parse(JSON.stringify(prev));
  saveSoon();
  render();
}

function toggleTrash() {
  const f = current();
  if (!f) return;
  if (state.trash.has(f.name)) {
    state.trash.delete(f.name);
    render();
  } else {
    state.trash.add(f.name);
    if (state.i < state.frames.length - 1) go(state.i + 1);
    else render();
  }
  saveSoon();
}

function setRotation(rot) {
  if (rot === prefs.rotation) return;
  const any = Object.values(state.data).some(d => d.L.length || d.R.length || d.ref.length);
  if (any && !confirm("Points are stored in the rotated image. Rotating now will put them in the wrong place. Rotate anyway?")) {
    syncInputs();
    return;
  }
  prefs.rotation = rot;
  cache.clear();
  syncInputs();
  saveSoon();
  if (state.frames.length) go(state.i, true);
}

// ---------------------------------------------------------------- CSV

const COLUMNS = [
  "frame", "t_s", "frame_index", "status", "pair", "mode", "refine", "search_px", "average_lines", "rotation",
  "xA_click", "yA_click", "xB_click", "yB_click", "xA", "yA", "xB", "yB", "dist_px",
  "ref1_x", "ref1_y", "ref2_x", "ref2_y", "ref_mm", "ref_px", "mm_per_px", "scale_from", "dist_mm",
];

function r(v, n) { return v == null || !isFinite(v) ? null : +v.toFixed(n); }

async function exportCSV() {
  if (!state.source) return toast("Open a file first.");
  const rows = [];
  let unpaired = 0;
  setBusy(true, "Computing…");
  try {
    for (let k = 0; k < state.frames.length; k++) {
      const f = state.frames[k];
      const base = { frame: f.name, t_s: r(f.t, 4), frame_index: f.index };
      if (state.trash.has(f.name)) { rows.push({ ...base, status: "trashed" }); continue; }
      const d = state.data[f.name];
      if (!d || (!hasPairs(d) && d.ref.length < 2)) continue;
      unpaired += Math.abs(d.L.length - d.R.length);
      const img = prefs.refine && hasPairs(d) ? await loadFrame(k) : null;
      const pairs = measure(d, img);
      const sc = scaleAt(k);
      const own = d.ref.length >= 2 ? d.ref : [];
      Object.assign(base, {
        mode: prefs.mode, refine: prefs.refine ? 1 : 0, search_px: prefs.half, average_lines: prefs.rows,
        rotation: prefs.rotation,
        ref1_x: own[0] && r(own[0].x, 3), ref1_y: own[0] && r(own[0].y, 3),
        ref2_x: own[1] && r(own[1].x, 3), ref2_y: own[1] && r(own[1].y, 3),
        ref_mm: sc && sc.from !== "fixed" ? prefs.refMm : null,
        ref_px: sc && r(sc.refPx, 3), mm_per_px: sc && r(sc.mmPerPx, 8), scale_from: sc ? sc.from : null,
      });
      if (!pairs.length) { rows.push({ ...base, status: "reference" }); continue; }
      pairs.forEach((m, j) => rows.push({
        ...base, status: "ok", pair: j + 1,
        xA_click: r(m.ac.x, 3), yA_click: r(m.ac.y, 3), xB_click: r(m.bc.x, 3), yB_click: r(m.bc.y, 3),
        xA: r(m.a.x, 3), yA: r(m.a.y, 3), xB: r(m.b.x, 3), yB: r(m.b.y, 3),
        dist_px: r(m.px, 3), dist_mm: sc ? r(m.px * sc.mmPerPx, 6) : null,
      }));
    }
  } catch (e) {
    setBusy(false);
    return toast("Export failed: " + (e && e.message ? e.message : e));
  }
  setBusy(false);
  if (!rows.length) return toast("Nothing to export yet.");
  download(toCSV(COLUMNS, rows), sessionName() + ".csv", "text/csv");
  render();
  toast(`${rows.filter(x => x.status === "ok").length} measurements exported` +
    (unpaired ? `, ${unpaired} unpaired click(s) left out` : "") + ".");
}

async function importCSV(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length || !("frame" in rows[0])) return toast("This CSV has no 'frame' column.");
  if (!state.source) return toast("Open the video or images first, then import the CSV.");
  const num = v => (v === "" || v == null ? NaN : +v);
  const touched = new Set();
  const extra = [];
  for (const row of rows) {
    const name = row.frame;
    if (!touched.has(name)) {
      touched.add(name);
      state.data[name] = emptyFrame();
      state.trash.delete(name);
      delete state.history[name];
      if (row.frame_index !== "" && row.frame_index != null) extra.push(+row.frame_index);
    }
    if (row.status === "trashed") { state.trash.add(name); continue; }
    const d = state.data[name];
    const xa = num(row.xA_click), ya = num(row.yA_click), xb = num(row.xB_click), yb = num(row.yB_click);
    if (isFinite(xa) && isFinite(ya) && isFinite(xb) && isFinite(yb)) {
      d.L.push({ x: xa, y: ya });
      d.R.push({ x: xb, y: yb });
    }
    const r1x = num(row.ref1_x), r1y = num(row.ref1_y), r2x = num(row.ref2_x), r2y = num(row.ref2_y);
    if (!d.ref.length && [r1x, r1y, r2x, r2y].every(isFinite)) d.ref = [{ x: r1x, y: r1y }, { x: r2x, y: r2y }];
  }
  const first = rows.find(x => x.status === "ok" || x.status === "reference");
  if (first) {
    if (first.mode === "edges" || first.mode === "points") prefs.mode = first.mode;
    if (first.refine !== "") prefs.refine = first.refine === "1" || first.refine === "true";
    if (+first.search_px > 0) prefs.half = +first.search_px;
    if (first.average_lines !== "") prefs.rows = +first.average_lines;
    if (+first.ref_mm > 0) prefs.refMm = +first.ref_mm;
    const rot = +first.rotation;
    if ([0, 90, 180, 270].includes(rot) && rot !== prefs.rotation) { prefs.rotation = rot; cache.clear(); }
  }
  syncInputs();
  if (state.source.kind === "video") buildVideoFrames(extra);
  const names = new Set(state.frames.map(f => f.name));
  const missing = [...touched].filter(n => !names.has(n)).length;
  saveSoon();
  await go(state.i, true);
  toast(`${touched.size} frames imported` + (missing ? `, ${missing} not found in the current source` : "") + ".");
}

function sessionName() {
  return ($("#session-name").value.trim() || "measurements").replace(/[\\/:*?"<>|]+/g, "_");
}

function download(content, name, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function savePNG() {
  const img = state.img;
  if (!img) return toast("Open a file first.");
  const c = document.createElement("canvas");
  c.width = img.w; c.height = img.h;
  const g = c.getContext("2d");
  g.drawImage(img.canvas, 0, 0);
  const u = Math.max(1, Math.min(img.w, img.h) / 700);
  drawOverlay(g, p => ({ x: p.x + 0.5, y: p.y + 0.5 }), u);
  c.toBlob(b => download(b, `${sessionName()}_${img.name}.png`, "image/png"), "image/png");
}

// ---------------------------------------------------------------- UI glue

function syncInputs() {
  document.querySelector(`input[name=mode][value=${prefs.mode}]`).checked = true;
  document.querySelector(`input[name=rot][value="${prefs.rotation}"]`).checked = true;
  $("#refine").checked = prefs.refine;
  $("#half").value = prefs.half;
  $("#rows").value = prefs.rows;
  $("#ref-mm").value = prefs.refMm;
  $("#mm-px").value = prefs.mmPx > 0 ? prefs.mmPx : "";
  $("#t-start").value = prefs.start;
  $("#t-end").value = prefs.end == null ? "" : prefs.end;
  $("#t-step").value = prefs.step;
  $("#fps").value = prefs.fps;
}

let toastTimer = 0;
function toast(msg) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4500);
}

function setBusy(on, text) {
  const el = $("#busy");
  el.textContent = text || "Loading…";
  el.hidden = !on;
}

function bindInputs() {
  $("#file-input").addEventListener("change", e => { if (e.target.files.length) handleFiles(e.target.files); e.target.value = ""; });
  $("#csv-input").addEventListener("change", e => { if (e.target.files[0]) importCSV(e.target.files[0]); e.target.value = ""; });
  $("#btn-example").onclick = () => openExample("video");
  $("#btn-example-img").onclick = () => openExample("image");
  $("#btn-export").onclick = exportCSV;
  $("#btn-png").onclick = savePNG;
  $("#btn-prev").onclick = () => step(-1);
  $("#btn-next").onclick = () => step(1);
  $("#slider").addEventListener("input", e => go(+e.target.value));

  document.querySelectorAll("input[name=mode]").forEach(el => el.addEventListener("change", () => {
    prefs.mode = el.value; saveSoon(); render(); el.blur();
  }));
  document.querySelectorAll("input[name=rot]").forEach(el => el.addEventListener("change", () => {
    setRotation(+el.value); el.blur();
  }));
  $("#refine").addEventListener("change", e => { prefs.refine = e.target.checked; saveSoon(); render(); e.target.blur(); });
  const numeric = (sel, key, min) => $(sel).addEventListener("input", e => {
    const v = parseFloat(e.target.value);
    prefs[key] = isFinite(v) && v >= min ? v : (key === "mmPx" ? null : prefs[key]);
    saveSoon(); render();
  });
  numeric("#half", "half", 1);
  numeric("#rows", "rows", 0);
  numeric("#ref-mm", "refMm", 0);
  numeric("#mm-px", "mmPx", 0);

  $("#btn-range").onclick = () => {
    if (!state.source || state.source.kind !== "video") return;
    const v = sel => parseFloat($(sel).value);
    prefs.fps = v("#fps") > 0 ? v("#fps") : prefs.fps;
    prefs.start = Math.max(0, v("#t-start") || 0);
    prefs.end = isFinite(v("#t-end")) ? v("#t-end") : null;
    prefs.step = v("#t-step") > 0 ? v("#t-step") : 1 / prefs.fps;
    buildVideoFrames();
    saveSoon();
    go(state.i);
    toast(`${state.frames.length} frames to measure.`);
  };
  $("#btn-step-frame").onclick = () => {
    const fps = parseFloat($("#fps").value) || prefs.fps;
    $("#t-step").value = +(1 / fps).toFixed(6);
  };
}

function bindCanvas() {
  let down = null;
  canvas.addEventListener("contextmenu", e => e.preventDefault());
  canvas.addEventListener("pointerdown", e => {
    canvas.setPointerCapture(e.pointerId);
    down = { x: e.offsetX, y: e.offsetY, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey,
      ox: state.view.ox, oy: state.view.oy, panning: e.button === 1 };
    if (e.button === 1) e.preventDefault();
  });
  canvas.addEventListener("pointermove", e => {
    state.cursor = state.img ? toImage(e.offsetX, e.offsetY) : null;
    if (down) {
      const dx = e.offsetX - down.x, dy = e.offsetY - down.y;
      if (!down.panning && Math.hypot(dx, dy) > 4) down.panning = true;
      if (down.panning) {
        state.view.ox = down.ox + dx;
        state.view.oy = down.oy + dy;
        canvas.style.cursor = "grabbing";
        render();
        return;
      }
    }
    updatePanel();
  });
  canvas.addEventListener("pointerup", e => {
    canvas.style.cursor = "";
    if (!down) return;
    const d = down;
    down = null;
    if (d.panning || !state.img) return;
    const p = toImage(d.x, d.y);
    if (p.x < -0.5 || p.y < -0.5 || p.x > state.img.w - 0.5 || p.y > state.img.h - 0.5) return;
    if (d.shift && d.button === 0) addPoint(p, "ref");
    else if (d.button === 2 || (d.button === 0 && d.ctrl)) addPoint(p, "right");
    else if (d.button === 0) addPoint(p, "left");
  });
  canvas.addEventListener("pointerleave", () => { state.cursor = null; updatePanel(); });
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    if (!state.img) return;
    const k = e.deltaMode === 1 ? 40 : 1;
    zoomAt(Math.pow(1.0015, -e.deltaY * k), e.offsetX, e.offsetY);
  }, { passive: false });

  const stage = $("#stage");
  stage.addEventListener("dragover", e => { e.preventDefault(); stage.classList.add("drop"); });
  stage.addEventListener("dragleave", () => stage.classList.remove("drop"));
  stage.addEventListener("drop", e => {
    e.preventDefault();
    stage.classList.remove("drop");
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  });
}

function bindKeys() {
  document.addEventListener("keydown", e => {
    const t = e.target;
    if (t.matches("input[type=text], input[type=number], textarea, select")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key === " " ? "space" : e.key.toLowerCase();
    const actions = {
      space: () => step(1), n: () => step(1), arrowright: () => step(1),
      b: () => step(-1), arrowleft: () => step(-1),
      home: () => go(0), end: () => go(state.frames.length - 1),
      p: copyPrevious, u: undo, c: clearFrame, x: toggleTrash, delete: toggleTrash,
      a: () => { prefs.refine = !prefs.refine; syncInputs(); saveSoon(); render(); },
      m: () => { prefs.mode = prefs.mode === "edges" ? "points" : "edges"; syncInputs(); saveSoon(); render(); },
      r: () => setRotation((prefs.rotation + 90) % 360),
      s: exportCSV,
      f: () => { fit(); render(); },
      0: () => { fit(); render(); },
      1: () => {
        const { w, h } = stageSize();
        zoomAt(1 / state.view.scale, w / 2, h / 2);
      },
      "+": () => { const { w, h } = stageSize(); zoomAt(1.25, w / 2, h / 2); },
      "=": () => { const { w, h } = stageSize(); zoomAt(1.25, w / 2, h / 2); },
      "-": () => { const { w, h } = stageSize(); zoomAt(0.8, w / 2, h / 2); },
    };
    const fn = actions[key];
    if (!fn) return;
    e.preventDefault();
    if (state.source || key === "a" || key === "m") fn();
  });
}

function init() {
  Object.assign(prefs, recall("prefs") || {});
  prefs.start = 0; prefs.end = null;
  syncInputs();
  bindInputs();
  bindCanvas();
  bindKeys();
  new ResizeObserver(resizeCanvas).observe($("#stage"));
  resizeCanvas();
}

init();
