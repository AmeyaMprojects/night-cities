'use strict';
/* =====================================================================
   NIGHT CITIES — engine
   Each city is painted once into three buffers:
     B  the still scene (sky, silhouettes, facades, roofs)
     A  signed light added on top of it (windows, lamps, neon), so any
        light can be switched off again exactly
     L  = B + A, the lit still image
   Every frame the canvas fades toward L; whatever is drawn on top of it
   (traffic, trains, sparkle, steam, rain) leaves a short trail of light.
   Water is rewritten each frame as a rippled reflection of what is above.
   ===================================================================== */

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const hyp = Math.hypot;
function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- the shape of a night ----------
   n = hours since 18:00. The clock runs from dusk (18:30) to dawn (06:45). */
function table(pts) {
  return n => {
    if (n <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (n <= pts[i][0]) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i];
      return va + (vb - va) * (n - a) / (b - a);
    }
    return pts[pts.length - 1][1];
  };
}
const nightOf = h => ((h - 18) % 24 + 24) % 24;
const OCC = {
  res:    table([[0, .45], [1.5, .62], [3.5, .66], [5, .52], [6, .36], [7, .22], [8, .13], [9, .09], [10.5, .1], [11.5, .19], [12.5, .28], [13, .3]]),
  off:    table([[0, .64], [1, .5], [2, .32], [3.5, .21], [5, .14], [8, .09], [11, .1], [12.5, .2], [13, .26]]),
  shop:   table([[0, .95], [3, .9], [4.5, .72], [6, .36], [8, .18], [11, .18], [12.5, .4], [13, .5]]),
  always: () => 1.01,
};
const TRAFFIC  = table([[0, 1], [2, .92], [4, .72], [6, .45], [8, .2], [9, .14], [10.5, .2], [11.5, .42], [12.5, .7], [13, .8]]);
const TWILIGHT = table([[0, .9], [.6, .55], [1.4, .12], [2.2, 0], [10.8, 0], [11.6, .25], [12.4, .62], [13, .85]]);
const DUSK = { zen: [22, 32, 78], mid: [72, 70, 128], hor: [236, 132, 80] };
const DAWN = { zen: [44, 66, 120], mid: [112, 118, 162], hor: [240, 172, 146] };
const lampLevel = n => n < 12.1 ? 1 : clamp(1 - (n - 12.1) / .5, 0, 1);

const C = {
  W: 2, H: 2, S: 1, T: 0, frame: 0, fps: 60,
  hour: 18.5, rate: 1 / 25,            // 25 seconds of real time per hour of night
  haze: false, motion: 1, reduced: false, paused: false, trans: 0,
  P: null, B: null, A: null, L: null, water: null,
  city: null, cityKey: 'mumbai', events: [],
};

/* ---------- the light layer ---------- */
function accAt(i, r, g, b) {
  const A = C.A, B = C.B, L = C.L;
  A[i] += r; A[i + 1] += g; A[i + 2] += b;
  L[i] = B[i] + A[i]; L[i + 1] = B[i + 1] + A[i + 1]; L[i + 2] = B[i + 2] + A[i + 2];
}
function lightRect(x, y, w, h, r, g, b) {
  const W = C.W, x0 = Math.max(0, x), x1 = Math.min(W, x + w), y0 = Math.max(0, y), y1 = Math.min(C.H, y + h);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) accAt((yy * W + xx) << 2, r, g, b);
}

// a set of light pixels that switch (or dim) together: a lamp row, a sign, a crown
class Glow {
  constructor() { this.I = []; this.V = []; this.cur = 0; }
  px(x, y, r, g, b) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= C.W || y >= C.H) return this;
    this.I.push((y * C.W + x) << 2); this.V.push(r, g, b);
    return this;
  }
  glow(x, y, rad, r, g, b) {
    const R = Math.ceil(rad), cx = Math.round(x), cy = Math.round(y);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy) / (rad + .5);
      if (d >= 1) continue;
      const f = (1 - d) * (1 - d);
      this.px(cx + dx, cy + dy, r * f, g * f, b * f);
    }
    return this;
  }
  set(s) {
    const c = this.cur;
    if (s === c) return;
    const I = this.I, V = this.V;
    for (let j = 0, n = I.length; j < n; j++) {
      const v = j * 3;
      accAt(I[j], ((V[v] * s) | 0) - ((V[v] * c) | 0), ((V[v + 1] * s) | 0) - ((V[v + 1] * c) | 0), ((V[v + 2] * s) | 0) - ((V[v + 2] * c) | 0));
    }
    this.cur = s;
  }
}

/* ---------- windows ---------- */
function winColor(w, r, g, b) {
  r |= 0; g |= 0; b |= 0;
  if (r === w.cr && g === w.cg && b === w.cb) return;
  lightRect(w.x, w.y, w.w, w.h, r - w.cr, g - w.cg, b - w.cb);
  w.cr = r; w.cg = g; w.cb = b;
}
function winShow(w, on) {
  if (on) winColor(w, w.r, w.g, w.b); else winColor(w, 0, 0, 0);
  if (on !== w.on) { C.city.nlit += on ? 1 : -1; w.on = on; }
}
const winTarget = (c, w, n) => w.thr < OCC[w.type](n) * c.occ[w.type];

/* ---------- light drawn fresh each frame ---------- */
function splat(x, y, r, g, b) {
  const W = C.W, x0 = Math.floor(x), y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= C.H - 1) return;
  const fx = x - x0, fy = y - y0, P = C.P, i = (y0 * W + x0) << 2, j = i + (W << 2);
  let w = (1 - fx) * (1 - fy);
  P[i] += r * w; P[i + 1] += g * w; P[i + 2] += b * w;
  w = fx * (1 - fy);
  P[i + 4] += r * w; P[i + 5] += g * w; P[i + 6] += b * w;
  w = (1 - fx) * fy;
  P[j] += r * w; P[j + 1] += g * w; P[j + 2] += b * w;
  w = fx * fy;
  P[j + 4] += r * w; P[j + 5] += g * w; P[j + 6] += b * w;
}
function dot(x, y, r, g, b) {
  x |= 0; y |= 0;
  if (x < 0 || y < 0 || x >= C.W || y >= C.H) return;
  const P = C.P, i = (y * C.W + x) << 2;
  P[i] += r; P[i + 1] += g; P[i + 2] += b;
}

// the canvas relaxes toward the lit still image; F/256 of each difference survives a frame
function fadeToward(F) {
  const P = C.P, L = C.L, n = P.length;
  for (let k = 0; k < n; k += 4) {
    const a = L[k], b = L[k + 1], c = L[k + 2];
    P[k] = a + (((P[k] - a) * F / 256) | 0);          // truncate toward zero so nothing sticks a step below
    P[k + 1] = b + (((P[k + 1] - b) * F / 256) | 0);
    P[k + 2] = c + (((P[k + 2] - c) * F / 256) | 0);
  }
}

/* ---------- sky ---------- */
function skyUpdate() {
  const c = C.city; if (!c) return;
  const H = C.H, n = nightOf(C.hour), tw = TWILIGHT(n), T = n > 6 ? DAWN : DUSK, pal = c.sky;
  const glow = .72 + .42 * OCC.res(n), hz = C.haze ? pal.haze : null, row = C.skyRow;
  for (let y = 0; y < H; y++) {
    const v = Math.min(1, y / c.yH);
    for (let ch = 0; ch < 3; ch++) {
      let a, b;
      if (v < .55) { const t = v / .55; a = lerp(pal.zen[ch], pal.mid[ch], t); b = lerp(T.zen[ch], T.mid[ch], t); }
      else { const t = Math.pow((v - .55) / .45, 1.6); a = lerp(pal.mid[ch], pal.hor[ch] * glow, t); b = lerp(T.mid[ch], T.hor[ch], t); }
      let o = lerp(a, b, tw);
      if (hz) o = lerp(o, hz[ch] * (.75 + .3 * glow), .22 + .5 * v * v);
      row[y * 3 + ch] = o;
    }
  }
  const I = C.skyI, Y = C.skyY, AL = C.skyA, SC = C.skySc, NZ = C.skyN, B = C.B, L = C.L, A = C.A;
  for (let j = 0, nn = I.length; j < nn; j++) {
    const i = I[j], y3 = Y[j] * 3, a = AL[j] / 255, ia = 1 - a, nz = NZ[j], s3 = j * 3;
    B[i] = row[y3] * ia + SC[s3] * a + nz;
    B[i + 1] = row[y3 + 1] * ia + SC[s3 + 1] * a + nz;
    B[i + 2] = row[y3 + 2] * ia + SC[s3 + 2] * a + nz;
    L[i] = B[i] + A[i]; L[i + 1] = B[i + 1] + A[i + 1]; L[i + 2] = B[i + 2] + A[i + 2];
  }
  if (C.water) {
    const h3 = clamp(Math.round(c.yH), 0, H - 1) * 3;
    C.water.base = [row[h3] * .07 + 2, row[h3 + 1] * .07 + 3, row[h3 + 2] * .08 + 6];
  }
}

/* ---------- water: a rippled, banded mirror of what is above ---------- */
function reflect(Q) {
  const w = C.water; if (!w) return;
  const W = C.W, P = C.P, top = w.top, bot = w.bot, T = C.T * C.motion, KD = w.KD, st = w.stretch;
  const br = w.base[0], bg = w.base[1], bb = w.base[2], span = Math.max(1, w.y1 - w.y0);
  for (let y = w.y0; y < w.y1; y++) {
    const fy = (y - w.y0) / span;
    const off = Math.round(w.amp * (.35 + fy * 1.4) * (Math.sin(y * .83 + T * 1.9) + .6 * Math.sin(y * .29 - T * 1.3)));
    const band = 1 - w.band + w.band * (.5 + .5 * Math.sin(y * 1.7 + T * 2.6 + 2 * Math.sin(y * .13 + T * .7)));
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const t = top[x];
      if (y < t || y >= bot[x]) continue;
      const d = y - t;
      let sy = t - 1 - ((d * st) | 0); if (sy < 0) sy = 0;
      let sx = x + off; sx = sx < 0 ? 0 : sx >= W ? W - 1 : sx;
      const si = (sy * W + sx) << 2, di = (row + x) << 2, f = KD[d] * band;
      P[di] += (br + P[si] * f - P[di]) * Q;
      P[di + 1] += (bg + P[si + 1] * f - P[di + 1]) * Q;
      P[di + 2] += (bb + P[si + 2] * f - P[di + 2]) * Q;
    }
  }
}

/* ---------- traffic: lights streaming along a resampled path ---------- */
const HEAD = [255, 232, 196], TAIL = [255, 36, 22];
class Lane {
  constructor(pts, o) {
    const X = [], Y = [], K = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0, k0 = 1] = pts[i], [x1, y1, k1 = 1] = pts[i + 1];
      const n = Math.max(1, Math.ceil(hyp(x1 - x0, y1 - y0)));
      for (let j = 0; j < n; j++) { const t = j / n; X.push(lerp(x0, x1, t)); Y.push(lerp(y0, y1, t)); K.push(lerp(k0, k1, t)); }
    }
    const e = pts[pts.length - 1]; X.push(e[0]); Y.push(e[1]); K.push(e[2] ?? 1);
    this.X = Float32Array.from(X); this.Y = Float32Array.from(Y); this.K = Float32Array.from(K);
    this.len = X.length - 1;
    Object.assign(this, { head: true, max: 20, speed: 30, gap: 6, kinds: [{ w: 1 }], dim: .5, glow: 0, after: false, stop: -1, red: false, bias: 1, wet: 0 }, o);
    this.cars = []; this.wsum = this.kinds.reduce((s, k) => s + k.w, 0);
  }
  kind() { let r = Math.random() * this.wsum; for (const k of this.kinds) if ((r -= k.w) <= 0) return k; return this.kinds[0]; }
  add(s) { const k = this.kind(); return { s, v: this.speed * (k.v || 1) * (.8 + .4 * Math.random()), k, ph: Math.random() * 6.28 }; }
  fill(level) {
    const n = Math.round(this.max * level * this.bias), ss = [];
    for (let i = 0; i < n; i++) ss.push(Math.random() * this.len);
    ss.sort((a, b) => b - a);
    this.cars = ss.map(s => this.add(s));
  }
  step(dt, level) {
    const cars = this.cars, K = this.K, mo = C.motion;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], k = K[Math.min(this.len, c.s | 0)];
      let ns = c.s + c.v * k * dt * mo;
      if (i > 0) { const lim = cars[i - 1].s - this.gap * k; if (ns > lim) ns = Math.max(c.s, lim); }
      if (this.red && c.s <= this.stop && ns > this.stop) ns = this.stop;
      c.s = ns;
    }
    while (cars.length && cars[0].s >= this.len) cars.shift();
    const want = Math.round(this.max * level * this.bias), last = cars[cars.length - 1];
    if (cars.length < want && (!last || last.s > this.gap * K[0] * 2.2) && Math.random() < dt * 4) cars.push(this.add(0));
  }
  draw() {
    const X = this.X, Y = this.Y, K = this.K, base = this.head ? HEAD : TAIL, T = C.T, wet = this.wet;
    for (const c of this.cars) {
      const i = c.s | 0, f = c.s - i, j = Math.min(i + 1, this.len), kd = c.k;
      const x = X[i] + (X[j] - X[i]) * f, k = K[i];
      let y = Y[i] + (Y[j] - Y[i]) * f;
      if (kd.wob) y += Math.sin(T * 9 + c.ph) * kd.wob * k;
      const col = kd.col || base, a = (kd.b || 1) * this.dim, r = col[0] * a, g = col[1] * a, b = col[2] * a;
      splat(x, y, r, g, b);
      if (k > 1.15 || kd.twin) splat(x + 1.4 * k, y, r * .8, g * .8, b * .8);
      if (this.glow) { const q = this.glow, d = k; splat(x - d, y, r * q, g * q, b * q); splat(x + d * 2, y, r * q, g * q, b * q); splat(x, y - d, r * q, g * q, b * q); splat(x, y + d, r * q, g * q, b * q); }
      if (kd.pip) splat(x + .7 * k, y - 1.3 * k, kd.pip[0] * a * .8, kd.pip[1] * a * .8, kd.pip[2] * a * .8);
      if (wet) { splat(x, y + wet * k, r * .22, g * .22, b * .22); splat(x, y + wet * k * 1.9, r * .1, g * .1, b * .1); }
    }
  }
}

/* ---------- a plane crossing, any city ---------- */
function aircraft() {
  let pl = null, next = 6 + Math.random() * 16;
  return {
    step(dt) {
      if (!pl) {
        if ((next -= dt) > 0) return;
        const d = Math.random() < .5 ? 1 : -1;
        pl = { x: d > 0 ? -20 : C.W + 20, y: C.H * (.05 + .2 * Math.random()), d, v: (12 + 10 * Math.random()) * C.S, vy: (Math.random() - .5) * 2 * C.S };
        C.events.push({ t: 'plane', x: C.W / 2 });
        return;
      }
      pl.x += pl.d * pl.v * dt * C.motion; pl.y += pl.vy * dt * C.motion;
      if (pl.x < -30 || pl.x > C.W + 30) { pl = null; next = 25 + Math.random() * 40; }
    },
    draw() {
      if (!pl) return;
      const s = C.S, a = C.reduced ? .6 : 1;
      splat(pl.x, pl.y, 30, 30, 28);
      splat(pl.x - 2.5 * s, pl.y + .6 * s, 60 * a, 6, 6);
      splat(pl.x + 2.5 * s, pl.y + .6 * s, 6, 60 * a, 14);
      if ((C.T % 1.3) < .07) splat(pl.x, pl.y - .6 * s, 255 * a, 255 * a, 255 * a);
    }
  };
}

/* ---------- building and running a city ---------- */
const Cities = {};

function buildCity(key) {
  const W = C.W, H = C.H, S = C.S, def = Cities[key];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const K = {
    ctx, R: mulberry(def.seed), W, H, S, u: v => Math.max(1, Math.round(v * S)), haze: C.haze,
    windows: [], lanes: [], fx: [], blinkers: [], signs: [], lamps: new Glow(),
    water: null, yH: H * .6, fog: [40, 36, 46], occ: { res: 1, off: 1, shop: 1, always: 1 }, traffic: 1, stars: 20, F: 196,
  };
  def.build(K);
  K.fx.push(aircraft());

  if (K.water) {                                   // water is not sky: give it a body
    ctx.fillStyle = '#05070b';
    for (let x = 0; x < W; x++) ctx.fillRect(x, K.water.top[x], 1, K.water.bot[x] - K.water.top[x]);
  }
  const img = ctx.getImageData(0, 0, W, H).data, N = W * H;
  let ns = 0;
  for (let p = 3; p < img.length; p += 4) if (img[p] < 255) ns++;
  const B = new Uint8ClampedArray(N * 4), I = new Int32Array(ns), Y = new Uint16Array(ns), AL = new Uint8Array(ns), SC = new Uint8Array(ns * 3), NZ = new Int8Array(ns);
  for (let p = 0, i = 0, j = 0; p < N; p++, i += 4) {
    B[i + 3] = 255;
    const a = img[i + 3];
    if (a === 255) { B[i] = img[i]; B[i + 1] = img[i + 1]; B[i + 2] = img[i + 2]; continue; }
    I[j] = i; Y[j] = (p / W) | 0; AL[j] = a;
    SC[j * 3] = img[i]; SC[j * 3 + 1] = img[i + 1]; SC[j * 3 + 2] = img[i + 2];
    NZ[j] = ((Math.random() * 5) | 0) - 2; j++;
  }
  Object.assign(C, { B, A: new Int16Array(N * 4), L: new Uint8ClampedArray(B), skyI: I, skyY: Y, skyA: AL, skySc: SC, skyN: NZ, skyRow: new Float32Array(H * 3) });

  if (K.water) {
    const w = K.water; let y0 = H, y1 = 0;
    for (let x = 0; x < W; x++) { y0 = Math.min(y0, w.top[x]); y1 = Math.max(y1, w.bot[x]); }
    w.y0 = y0; w.y1 = y1; w.base = [4, 5, 8];
    w.KD = new Float32Array(H + 1);
    for (let d = 0; d <= H; d++) w.KD[d] = w.k0 * (.42 + .58 * Math.exp(-d / (H * .12)));
    C.water = w;
  } else C.water = null;

  // a few stars where the sky is clear
  const twinkles = [];
  for (let s = 0; s < K.stars; s++) {
    const x = Math.floor(K.R() * W), y = Math.floor(K.R() * K.yH * .55), p = (y * W + x) * 4;
    if (img[p + 3] !== 0) continue;
    const v = 40 + K.R() * 70;
    twinkles.push(new Glow().px(x, y, v, v, v * 1.15));
  }

  const c = C.city = {
    key, def, yH: K.yH, sky: def.sky, occ: K.occ, traffic: K.traffic, F: K.F,
    windows: K.windows, tv: K.windows.filter(w => w.tv), lanes: K.lanes, fx: K.fx,
    blinkers: K.blinkers, signs: K.signs, lamps: K.lamps, twinkles, nlit: 0, ncars: 0, lastHour: null,
  };
  skyUpdate();
  settle();
  for (const f of c.fx) f.init && f.init();
}

// put every light where it belongs for the current hour, at once
function settle() {
  const c = C.city, n = nightOf(C.hour);
  for (const w of c.windows) winShow(w, winTarget(c, w, n));
  c.lamps.set(lampLevel(n));
  const lvl = TRAFFIC(n) * c.traffic;
  for (const L of c.lanes) L.fill(lvl);
  c.lastHour = Math.floor(C.hour);
}

function jumpTo(h) {
  C.hour = ((h % 24) + 24) % 24;
  if (!C.city) return;
  skyUpdate(); settle(); C.trans = 1;
}

function stepCity(dt) {
  const c = C.city, n = nightOf(C.hour);
  const ws = c.windows, nw = ws.length, m = Math.ceil(nw * .0035);
  for (let k = 0; k < m; k++) {
    const w = ws[(Math.random() * nw) | 0], t = winTarget(c, w, n);
    if (t !== w.on && Math.random() < .6) winShow(w, t);
  }
  if (C.frame % 5 === 0) for (const w of c.tv) if (w.on) {
    const s = C.reduced ? .7 : .35 + .65 * Math.random();
    winColor(w, 70 * s, 104 * s, 220 * s);
  }
  c.lamps.set(lampLevel(n));
  for (const b of c.blinkers) b.g.set(((C.T + b.ph) % b.per) < b.duty ? 1 : 0);
  const tw = 1 - TWILIGHT(n);
  for (let k = C.frame % 6; k < c.twinkles.length; k += 6) c.twinkles[k].set(Math.round((C.reduced ? .8 : .35 + .65 * Math.random()) * tw * 8) / 8);
  const lvl = TRAFFIC(n) * c.traffic; let cars = 0;
  for (const L of c.lanes) { L.step(dt, lvl); cars += L.cars.length; }
  c.ncars = cars;
  for (const f of c.fx) f.step && f.step(dt, n);
  const hr = Math.floor(C.hour);
  if (hr !== c.lastHour) { C.events.push({ t: 'hour', h: hr }); c.lastHour = hr; }
}

function drawCity() {
  const c = C.city;
  for (const L of c.lanes) if (!L.after) L.draw();
  for (const f of c.fx) f.draw && f.draw();
}
function drawAfter() {
  const c = C.city;
  for (const L of c.lanes) if (L.after) L.draw();
  for (const f of c.fx) f.after && f.after();
}
