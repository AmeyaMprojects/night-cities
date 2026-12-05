'use strict';
/* =====================================================================
   NIGHT CITIES — the four cities
   Each build() paints silhouettes, facades and roofs with the 2D canvas
   (that becomes the still scene) and records the lights that live on top
   of it: windows, lamps, signs, lanes of traffic, and moving things.
   Everything is generated; nothing is traced from a photograph.
   ===================================================================== */

const rgb = (c, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function pick(R, pal) {
  let s = 0; for (const p of pal) s += p[0];
  let r = R() * s; for (const p of pal) if ((r -= p[0]) <= 0) return p[1];
  return pal[0][1];
}
// a surface colour pushed back into the night air by distance (and haze)
const tone = (K, col, depth) => rgb(mixc(col, K.fog, clamp(depth * (K.haze ? .85 : .5), 0, .92)));
const fogK = (K, depth) => 1 - depth * (K.haze ? .5 : .18);

function pushWin(K, x, y, w, h, col, k, type, thr) {
  const j = (.55 + .45 * K.R()) * k;
  K.windows.push({
    x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)),
    r: col[0] * j | 0, g: col[1] * j | 0, b: col[2] * j | 0, cr: 0, cg: 0, cb: 0,
    thr: thr ?? K.R(), type, on: false, tv: type === 'res' && K.R() < .025,
  });
}

// a regular grid of windows on a facade; offices go dark floor by floor
function windows(K, x, y, w, h, o) {
  const R = K.R, cw = Math.max(2, Math.round(o.cw)), ch = Math.max(2, Math.round(o.ch));
  const ww = Math.max(1, Math.min(cw - 1, Math.round(o.ww))), wh = Math.max(1, Math.min(ch - 1, Math.round(o.wh)));
  const mx = o.mx ?? Math.max(1, cw * .5), my = o.my ?? Math.max(1, ch * .6);
  const cols = Math.floor((w - 2 * mx + (cw - ww)) / cw), rows = Math.floor((h - 2 * my + (ch - wh)) / ch);
  if (cols < 1 || rows < 1) return;
  const x0 = Math.round(x + (w - (cols * cw - (cw - ww))) / 2), y0 = Math.round(y + my);
  const k = (o.k ?? 1) * fogK(K, o.depth ?? 0), type = o.type ?? 'res', bias = R() * .3 - .15, bcol = pick(R, o.pal);
  for (let r = 0; r < rows; r++) {
    const floor = R();
    for (let c = 0; c < cols; c++) {
      if (R() < (o.dark ?? .08)) continue;
      const col = R() < .6 ? bcol : pick(R, o.pal);
      const thr = clamp(type === 'off' ? floor * .55 + R() * .45 + bias : R() + bias, 0, 1);
      pushWin(K, x0 + c * cw, y0 + r * ch, ww, wh, col, k, type, thr);
    }
  }
}

function block(K, x, top, w, bottom, col, depth, win) {
  const X = Math.round(x), Y = Math.round(top);
  K.ctx.fillStyle = tone(K, col, depth);
  K.ctx.fillRect(X, Y, Math.round(x + w) - X, Math.round(bottom) - Y);
  if (win) windows(K, x, top, w, bottom - top, { depth, ...win });
}

function blink(K, x, y, col, rad, per = 2.4, duty = 1.1) {
  return { g: new Glow().glow(x, y, rad, col[0], col[1], col[2]), per, duty, ph: K.R() * .4 };
}

// a sign: glyph cells of an invented script, as neon tubes or as a lit box
function sign(K, x, y, cells, gs, col, box, horiz) {
  const g = new Glow(), R = K.R, ctx = K.ctx;
  x = Math.round(x); y = Math.round(y);
  const glyphs = []; for (let i = 0; i < cells; i++) glyphs.push((R() * 512 | 0) | 16);
  const long = cells * (gs + 1) + 3, w = horiz ? long : gs + 2, h = horiz ? gs + 2 : long;
  ctx.fillStyle = 'rgb(12,10,14)'; ctx.fillRect(x, y, w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v;
    if (i === 0 || j === 0 || i === w - 1 || j === h - 1) v = box ? .5 : .85;
    else {
      const a = horiz ? i - 2 : j - 2, b = horiz ? j - 1 : i - 1, cell = Math.floor(a / (gs + 1)), ca = a - cell * (gs + 1);
      if (a < 0 || cell >= cells || ca >= gs) v = box ? .7 : .05;
      else {
        const bx = Math.min(2, (b * 3 / gs) | 0), by = Math.min(2, (ca * 3 / gs) | 0);
        const ink = glyphs[cell] >> (horiz ? by + 3 * bx : bx + 3 * by) & 1;
        v = box ? (ink ? .1 : .7) : (ink ? 1 : .05);
      }
    }
    g.px(x + i, y + j, col[0] * v, col[1] * v, col[2] * v);
  }
  for (let j = -2; j < h + 2; j++) for (let i = -2; i < w + 2; i++) {          // halo on the wall around it
    if (i >= 0 && j >= 0 && i < w && j < h) continue;
    const d = Math.max(i < 0 ? -i : i >= w ? i - w + 1 : 0, j < 0 ? -j : j >= h ? j - h + 1 : 0);
    const v = .13 * (1 - (d - 1) / 2);
    g.px(x + i, y + j, col[0] * v, col[1] * v, col[2] * v);
  }
  const s = { g, x, y, w, h, until: R() < .45 ? 99 : 4 + R() * 7, flick: R() < .3, off: 0 };
  K.signs.push(s);
  return s;
}

function rainFx(K, col) {
  const drops = [], n = Math.round(420 * K.W * K.H / 1e6);
  for (let i = 0; i < n; i++) drops.push({ x: K.R() * K.W, y: K.R() * K.H, v: (260 + K.R() * 140) * K.S, l: (5 + K.R() * 5) * K.S });
  return {
    step(dt) {
      const m = C.motion * (C.reduced ? .35 : 1);
      for (const d of drops) {
        d.y += d.v * dt * m; d.x += d.v * .16 * dt * m;
        if (d.y > C.H) { d.y -= C.H + 10; d.x = Math.random() * C.W; }
        if (d.x > C.W) d.x -= C.W;
      }
    },
    after() {
      for (const d of drops) for (let k = 0; k < 3; k++) splat(d.x - k * d.l * .05, d.y - k * d.l * .33, col[0], col[1], col[2]);
    }
  };
}

/* ============================== MUMBAI ============================== */
Cities.mumbai = {
  name: 'Mumbai', seed: 0x4d55, key: 'mumbai',
  caption: 'Back Bay at night. The Queen’s Necklace curves toward the point; black-and-yellow taxis and autos run the sea road.',
  label: 'Mumbai at night: a curved necklace of golden streetlights along a bay, mid-rise blocks with warm and tubelight windows, a hill of towers, a cable-stayed bridge far out on the water.',
  sky: { zen: [7, 9, 26], mid: [24, 22, 50], hor: [106, 66, 56], haze: [98, 86, 90] },
  build(K) {
    const { ctx, R, W, H, S, u } = K;
    K.fog = [46, 38, 46]; K.occ = { res: 1.12, off: .95, shop: 1, always: 1 }; K.stars = 22;
    const PAL = [[.36, [255, 160, 70]], [.38, [196, 255, 226]], [.2, [255, 212, 150]], [.06, [255, 120, 200]]];
    const yH = Math.round(H * .56), xEnd = W * .8, yN = H * .95;
    K.yH = yH;
    const shore = x => x >= xEnd ? yH : yH + (yN - yH) * Math.pow(1 - Math.max(0, x) / xEnd, 2.4);
    const ps = x => x >= xEnd ? .5 : lerp(1.55, .5, Math.pow(clamp(x / xEnd, 0, 1), .7));
    const roadW = x => 7 * S * ps(x);

    // the far city, rising behind the bay
    for (let x = W * .1; x < xEnd + W * .02;) {
      const w = (7 + R() * 14) * S, mid = Math.exp(-Math.pow((x / W - .55) / .2, 2));
      const h = H * (.04 + R() * .09 + mid * R() * .16);
      block(K, x, yH - h, w, yH + 1, [20, 20, 30], .9, { cw: 3 * S + 1, ch: 4 * S + 1, ww: 1, wh: 1, pal: PAL, k: .6, type: R() < .5 ? 'res' : 'off', dark: .3 });
      if (h > H * .17) K.blinkers.push(blink(K, x + w / 2, yH - h - 1, [255, 30, 20], 1.3 * S));
      x += w + R() * 3 * S;
    }
    // the low city between the far towers and the sea road
    ctx.fillStyle = tone(K, [16, 15, 20], .5);
    ctx.beginPath(); ctx.moveTo(0, yH);
    for (let x = 0; x <= xEnd + W * .03; x += 3) ctx.lineTo(x, Math.max(yH, shore(x) - roadW(x)) + 1);
    ctx.lineTo(xEnd + W * .03, yH); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 260 * S; i++) {
      const x = R() * xEnd, y1 = shore(x) - roadW(x) - 2;
      if (y1 > yH + 2) pushWin(K, x, lerp(yH + 1, y1, R()), 1, 1, pick(R, PAL), .55, 'res');
    }
    // the point: a cluster of taller towers where the curve ends
    for (let x = xEnd - W * .075; x < xEnd + W * .012;) {
      const w = (9 + R() * 10) * S * .7, h = H * (.07 + R() * .12);
      block(K, x, yH - h, w, yH + 1, [22, 22, 32], .65, { cw: 3 * S + 1, ch: 4 * S + 1, ww: 1.5 * S, wh: 1, pal: PAL, k: .8, type: 'off', dark: .15 });
      x += w + R() * 3 * S;
    }

    // the hill at the near end, crowned with towers
    const hx = W * .28, hTop = H * .4, hEnd = shore(hx) - roadW(hx);
    const hill = x => hTop + (hEnd - hTop) * Math.pow(clamp(x / hx, 0, 1), 1.7);
    for (let x = -u(4); x < hx * .82;) {
      const w = (13 + R() * 12) * S * 1.2, h = H * (.08 + R() * .15), yb = hill(x + w / 2) + u(8);
      block(K, x, yb - h, w, yb, [22, 22, 30], .5, { cw: 5 * S, ch: 6 * S, ww: 3 * S, wh: 3 * S, pal: PAL, k: .9, type: 'res', dark: .12 });
      if (R() < .4) K.blinkers.push(blink(K, x + w / 2, yb - h - 1, [255, 34, 24], 1.2 * S, 2.8, 1.3));
      x += w + (6 + R() * 22) * S;
    }
    ctx.fillStyle = tone(K, [15, 21, 19], .3);
    ctx.beginPath(); ctx.moveTo(0, hill(0));
    for (let x = 0; x <= hx; x += 3) ctx.lineTo(x, hill(x));
    for (let x = hx; x >= -2; x -= 3) ctx.lineTo(x, shore(x) - roadW(x) + 1);
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 320 * S; i++) {                     // houses among the trees on the slope
      const x = R() * hx, y0 = hill(x) + 3, y1 = shore(x) - roadW(x) - 3;
      if (y1 > y0) pushWin(K, x, lerp(y0, y1, R()), u(1.4), u(1.4), pick(R, PAL), .8, 'res');
    }

    // the row along the sea road: art deco blocks and taller ones behind
    const rows = [[], []];
    for (let x = hx * .8; x < xEnd - W * .04;) {
      const sc = ps(x) * .85, w = (14 + R() * 16) * S * sc;
      rows[1].push({ x, w, yb: shore(x) - roadW(x) - (5 + R() * 6) * S * sc, h: (30 + R() * 44) * S * sc, sc });
      x += w + R() * 3 * S * sc;
    }
    for (let x = hx * .93; x < xEnd - W * .06;) {
      const sc = ps(x), w = (13 + R() * 13) * S * sc;
      rows[0].push({ x, w, yb: shore(x) - roadW(x), h: (20 + R() * 22) * S * sc, sc });
      x += w + R() * 1.5 * S * sc;
    }
    const strings = [];
    rows.forEach((row, ri) => {
      for (let i = row.length - 1; i >= 0; i--) {
        const b = row[i], sc = b.sc, depth = ri ? .35 : .15;
        block(K, b.x, b.yb - b.h, b.w, b.yb, ri ? [24, 22, 28] : [30, 26, 28], depth, {
          cw: 4.2 * S * sc, ch: 5.2 * S * sc, ww: 2.4 * S * sc, wh: 2.4 * S * sc, pal: PAL, k: 1, type: R() < .8 ? 'res' : 'off', dark: .1,
        });
        ctx.fillStyle = tone(K, [30, 26, 28], depth);                       // a stepped deco parapet
        ctx.fillRect(Math.round(b.x + b.w * .25), Math.round(b.yb - b.h - 2 * S * sc), Math.round(b.w * .5), Math.max(1, Math.round(2 * S * sc)));
        if (!ri && R() < .16) strings.push([b.x + 1, b.yb - b.h, b.yb, sc], [b.x + b.w - 1, b.yb - b.h, b.yb, sc]);
      }
    });

    // the sea road and its wall
    ctx.fillStyle = tone(K, [24, 22, 24], .2);
    ctx.beginPath();
    for (let x = -2; x <= xEnd + W * .03; x += 3) ctx.lineTo(x, shore(x) - roadW(x));
    for (let x = xEnd + W * .03; x >= -2; x -= 3) ctx.lineTo(x, shore(x) + 1);
    ctx.closePath(); ctx.fill();
    // the necklace
    for (let x = 0; x < xEnd + W * .02;) {
      const sc = ps(x);
      K.lamps.glow(x, shore(x) - 1.3 * S * sc, (1.1 + 1.5 * sc) * S, 255, 192, 98);
      x += 7.5 * S * sc;
    }
    const pts = f => { const a = []; for (let x = -6; x <= xEnd + W * .025; x += 4) a.push([x, shore(x) - roadW(x) * f, ps(x)]); return a; };
    const n = Math.round(80 * W / 1280);
    K.lanes.push(new Lane(pts(.72), { head: false, max: n, speed: 34 * S, gap: 5 * S, kinds: [
      { w: .45 }, { w: .32, pip: [255, 196, 30] }, { w: .2, b: .6, wob: .35, v: .7 }, { w: .05, twin: true }] }));
    K.lanes.push(new Lane(pts(.36).reverse(), { head: true, max: n, speed: 34 * S, gap: 5 * S, kinds: [
      { w: .45 }, { w: .32, pip: [255, 196, 30] }, { w: .2, col: [196, 255, 80], b: .6, wob: .35, v: .7 }, { w: .05, twin: true, col: [255, 214, 150] }] }));

    // the sea link, far out: two inverted-Y pylons and their fans of stays
    const sx0 = W * .835, sx1 = W * 1.01, dy = yH - u(3);
    ctx.fillStyle = ctx.strokeStyle = tone(K, [44, 44, 54], .6);
    ctx.fillRect(Math.round(sx0), dy, Math.round(sx1 - sx0), Math.max(1, u(1.2)));
    ctx.lineWidth = Math.max(1, .9 * S);
    for (const px of [W * .875, W * .948]) {
      const ph = 24 * S, top = dy - ph;
      ctx.beginPath(); ctx.moveTo(px - 3 * S, dy); ctx.lineTo(px, top + ph * .45); ctx.lineTo(px + 3 * S, dy);
      ctx.moveTo(px, top + ph * .45); ctx.lineTo(px, top); ctx.stroke();
      ctx.save(); ctx.globalAlpha = .5; ctx.lineWidth = Math.max(.6, .5 * S);
      for (let k = 1; k <= 7; k++) for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(px, top + k * ph * .045); ctx.lineTo(px + s * k * 3.6 * S, dy); ctx.stroke(); }
      ctx.restore();
      for (let k = 1; k < 6; k++) K.lamps.glow(px, top + k * ph * .09, .7 * S, 200, 210, 255);
      K.blinkers.push(blink(K, px, top - 1, [255, 40, 30], 1.2 * S));
    }
    for (let x = sx0; x < sx1; x += Math.max(2, 3 * S)) K.lamps.px(x, dy - 1, 170, 150, 100);
    K.lanes.push(new Lane([[sx0, dy - 1, .4], [sx1, dy - 1, .4]], { head: true, max: 8, speed: 30 * S, gap: 4 * S, dim: .35 }));

    // fairy lights strung down a few facades, chasing
    if (strings.length) {
      const cols = [[255, 50, 40], [60, 255, 90], [80, 120, 255], [255, 210, 40]], gl = cols.map(() => new Glow());
      for (const [x, y0, y1, sc] of strings) { let i = 0; for (let y = y0; y < y1; y += Math.max(1.5, 2 * S * sc), i++) { const c = cols[i % 4]; gl[i % 4].px(x, y, c[0] * .8, c[1] * .8, c[2] * .8); } }
      let t = 0, ph = 0;
      K.fx.push({ step(dt, n) {
        const lv = lampLevel(n);
        if (C.reduced) { gl.forEach(g => g.set(.7 * lv)); return; }
        if ((t += dt) > .35) { t = 0; ph = (ph + 1) % 4; }
        gl.forEach((g, k) => g.set((k === ph || k === (ph + 2) % 4 ? 1 : .15) * lv));
      } });
    }

    // fishing boats riding at anchor in the bay
    const boats = [];
    for (let i = 0; i < 6; i++) boats.push({ x: W * (.45 + R() * .55), y: yH + u(4) + R() * (H - yH) * .5, v: (R() - .5) * 1.2 * S, c: R() < .5 ? [255, 220, 160] : [190, 255, 210], ph: R() * 6 });
    K.fx.push({
      step(dt) { for (const b of boats) { b.x += b.v * dt * C.motion; if (b.x < W * .42) b.v = Math.abs(b.v); if (b.x > W - 2) b.v = -Math.abs(b.v); } },
      after() { for (const b of boats) { const f = .45 + .2 * Math.sin(C.T * 1.3 + b.ph); splat(b.x, b.y, b.c[0] * f, b.c[1] * f, b.c[2] * f); splat(b.x, b.y + 2.5 * S, b.c[0] * .1, b.c[1] * .1, b.c[2] * .1); } },
    });

    if (K.haze) K.fx.push(rainFx(K, [16, 18, 24]));

    const top = new Int16Array(W), bot = new Int16Array(W);
    for (let x = 0; x < W; x++) { top[x] = Math.ceil(shore(x)) + 2; bot[x] = H; }
    K.water = { top, bot, stretch: .85, k0: K.haze ? .45 : .62, amp: (K.haze ? 2.4 : 1.6) * S, band: .4 };
  }
};

/* =============================== TOKYO ============================== */
Cities.tokyo = {
  name: 'Tokyo', seed: 0x70c, key: 'tokyo',
  caption: 'Neon climbs the facades, trains run the viaduct, and every so often the crossing empties into a scramble.',
  label: 'Tokyo at night: dense towers with blinking red aircraft lights, vertical pink and cyan signs, a viaduct with lit trains, and a wet street crossing where crowds scramble.',
  sky: { zen: [8, 6, 22], mid: [26, 16, 48], hor: [96, 46, 108], haze: [92, 72, 108] },
  build(K) {
    const { ctx, R, W, H, S, u } = K;
    const yV = Math.round(H * .62), vh = Math.max(5, u(13)), yS = Math.round(H * .76);
    K.yH = yV; K.fog = [40, 30, 58]; K.occ = { res: .9, off: 1.3, shop: 1.1, always: 1 }; K.stars = 6; K.F = 192;
    const PAL = [[.55, [206, 230, 255]], [.27, [240, 244, 232]], [.18, [255, 214, 160]]];
    const NEON = [[255, 50, 160], [40, 228, 255], [255, 220, 70], [255, 70, 70], [140, 255, 120], [245, 245, 255], [180, 110, 255]];
    const SHOP = [[.4, [255, 250, 235]], [.3, [255, 222, 170]], [.2, [210, 236, 255]], [.1, [255, 190, 230]]];
    const gs = Math.max(3, u(7));

    // the far forest of towers, each with its red light
    for (let x = -u(6); x < W;) {
      const w = (14 + R() * 24) * S, top = Math.max(H * .07, yV - H * (.16 + R() * .36));
      block(K, x, top, w, yV, [18, 18, 30], .85, { cw: 3.4 * S + .6, ch: 4.2 * S + .6, ww: 1.8 * S, wh: 1, pal: PAL, k: .55, type: 'off', dark: .45 });
      if (top < H * .36) {
        K.blinkers.push(blink(K, x + w / 2, top - 1, [255, 30, 24], 1.3 * S, 2.6, 1.2));
        if (w > 26 * S) { K.blinkers.push(blink(K, x + 1, top - 1, [255, 30, 24], S, 2.6, 1.2)); K.blinkers.push(blink(K, x + w - 1, top - 1, [255, 30, 24], S, 2.6, 1.2)); }
      }
      if (R() < .2) {
        const ah = u(8 + R() * 14);
        ctx.fillStyle = tone(K, [18, 18, 30], .85); ctx.fillRect(Math.round(x + w / 2), Math.round(top - ah), 1, ah);
        K.blinkers.push(blink(K, x + w / 2, top - ah - 1, [255, 40, 30], S, 1.7, .5));
      }
      x += w + R() * 4 * S;
    }
    // middle towers, some with rooftop screens and hanging signs
    const screens = [];
    for (let x = -u(10); x < W;) {
      const w = (24 + R() * 30) * S, top = yV - H * (.1 + R() * .2);
      block(K, x, top, w, yV, [16, 16, 26], .5, { cw: 5 * S, ch: 6 * S, ww: 3 * S, wh: 3 * S, pal: PAL, k: .9, type: R() < .7 ? 'off' : 'res', dark: .12 });
      if (R() < .3 && w > 30 * S) {
        const sw = Math.round(w - u(6)), sh = u(16 + R() * 6), sx = Math.round(x + u(3)), sy = Math.round(top - sh - u(4));
        ctx.fillStyle = tone(K, [14, 14, 22], .5);
        ctx.fillRect(sx + u(3), sy + sh, 1, u(4)); ctx.fillRect(sx + sw - u(3), sy + sh, 1, u(4)); ctx.fillRect(sx - 1, sy - 1, sw + 2, sh + 2);
        screens.push(screen(K, sx, sy, sw, sh));
      }
      if (R() < .45) sign(K, R() < .5 ? x + u(2) : x + w - gs - u(4), top + u(6), 4 + (R() * 5 | 0), gs, NEON[R() * NEON.length | 0], R() < .35);
      x += w + R() * 6 * S;
    }

    // low buildings at street level, behind and below the viaduct
    for (let x = -u(4); x < W;) {
      const w = (18 + R() * 26) * S, top = yV - H * (.01 + R() * .07), sf = Math.max(4, u(11));
      block(K, x, top, w, yS - sf, [20, 18, 26], .25, { cw: 5 * S, ch: 6 * S, ww: 3 * S, wh: 3 * S, pal: PAL, k: .7, type: 'res', dark: .5 });
      ctx.fillStyle = tone(K, [16, 14, 20], .1); ctx.fillRect(Math.round(x), yS - sf, Math.ceil(w), sf);
      const kon = R() < .12;
      pushWin(K, x + u(2), yS - sf + u(3), w - u(4), sf - u(4), kon ? [215, 240, 255] : pick(R, SHOP), kon ? 1.1 : 1, kon ? 'always' : 'shop');
      if (R() < .65) sign(K, x + u(3), yS - sf - gs - u(4), Math.max(2, Math.floor((w - u(8)) / (gs + 1))), gs, NEON[R() * NEON.length | 0], R() < .6, true);
      x += w;
    }
    // the viaduct, its piers and the gantries for the overhead wires
    ctx.fillStyle = tone(K, [48, 48, 58], .15); ctx.fillRect(0, yV, W, vh);
    ctx.fillStyle = tone(K, [86, 86, 96], .15); ctx.fillRect(0, yV, W, Math.max(1, u(1)));
    for (let x = R() * u(30); x < W; x += u(80)) {
      ctx.fillStyle = tone(K, [40, 40, 48], .15); ctx.fillRect(Math.round(x), yV + vh, u(8), yS - yV - vh);
      K.lamps.glow(x + u(3.5), yV + vh + u(2), 1.6 * S, 200, 225, 255);
    }
    ctx.fillStyle = tone(K, [30, 30, 38], .2);
    for (let x = R() * u(20); x < W; x += u(44)) { ctx.fillRect(Math.round(x), yV - u(12), 1, u(12)); ctx.fillRect(Math.round(x - u(3)), yV - u(12), u(7), 1); }

    // near buildings framing the street, signs stacked down their inner edges
    for (const [x0, x1, side] of [[-u(2), W * .085, 1], [W * .085, W * .165, 1], [W * .835, W * .915, -1], [W * .915, W + u(2), -1]]) {
      const top = H * (.02 + R() * .14);
      block(K, x0, top, x1 - x0, yS, [14, 13, 20], 0, { cw: 8 * S, ch: 9 * S, ww: 4 * S, wh: 3 * S, pal: PAL, k: .75, type: 'res', dark: .45 });
      const sw = Math.max(5, u(10));
      for (let y = top + u(10 + R() * 20); y < yV - u(20);) {
        const cells = 4 + (R() * 6 | 0), s = sign(K, side > 0 ? x1 - sw * .6 : x0 - sw * .4, y, cells, sw - 2, NEON[R() * NEON.length | 0], R() < .35);
        y += s.h + u(6 + R() * 16);
      }
    }
    ctx.fillStyle = '#07070b'; ctx.fillRect(0, yS, W, H - yS);

    // rooftop screens cycle through their pictures
    let st = 0, cur = 0;
    K.fx.push({ step(dt, n) {
      if ((st += dt) > 3.2) { st = 0; cur = (cur + 1) % 3; }
      const on = n < 11.6 ? 1 : 0;
      for (const sc of screens) sc.forEach((g, k) => g.set(k === (cur + sc.ph) % 3 ? on : 0));
    } });
    // signs switch off through the small hours; some buzz and blink
    K.fx.push({ step(dt, n) {
      const dawn = n > 11.6;
      for (const s of K.signs) {
        let v = !dawn && n < s.until ? 1 : 0;
        if (v && s.flick && !C.reduced) {
          if (s.off > 0) { s.off -= dt; v = 0; }
          else if (Math.random() < dt * .5) s.off = .05 + Math.random() * .25;
        }
        s.g.set(v);
      }
    } });

    // trains on the viaduct: none between the last train and the first
    const tracks = [{ y: yV - u(2.5), d: 1, k: 1, next: 1.5 }, { y: yV - u(5), d: -1, k: .55, next: 5 }], trains = [];
    K.fx.push({
      step(dt, n) {
        const service = n < 6.6 || n > 10.9;
        for (const tr of tracks) {
          if ((tr.next -= dt) < 0) {
            tr.next = 7 + Math.random() * 12;
            if (service) {
              const cars = 6 + (Math.random() * 5 | 0), cl = u(34), gl = Math.max(1, u(3)), len = cars * (cl + gl);
              trains.push({ ...tr, x: tr.d > 0 ? -u(4) : W + u(4), cars, cl, gl, len, v: (110 + 40 * Math.random()) * S });
              C.events.push({ t: 'train', x: tr.d > 0 ? 0 : W, k: tr.k });
            }
          }
        }
        for (let i = trains.length - 1; i >= 0; i--) {
          const t = trains[i]; t.x += t.d * t.v * dt * C.motion;
          if (t.d > 0 ? t.x - t.len > W + 4 : t.x + t.len < -4) trains.splice(i, 1);
        }
      },
      draw() {
        const step = Math.max(1.6, 2.5 * S);
        for (const t of trains) {
          const a = .75 * t.k;
          splat(t.x, t.y + .5, 255 * t.k, 248 * t.k, 220 * t.k);
          for (let c = 0; c < t.cars; c++) {
            const x0 = t.x - t.d * (c * (t.cl + t.gl) + u(2));
            for (let i = 0; i < t.cl - u(3); i += step) {
              const x = x0 - t.d * i; if (x < -2 || x > W + 2) continue;
              splat(x, t.y, 200 * a, 255 * a, 222 * a);
              splat(x, t.y + 1.3 * S, 60 * t.k, 70 * t.k, 64 * t.k); splat(x, t.y - 1.3 * S, 24 * t.k, 28 * t.k, 26 * t.k);
            }
          }
          splat(t.x - t.d * t.len, t.y + .5, 200 * t.k, 20, 16);
        }
      }
    });

    // the crossing: cars, then everyone at once
    const zx0 = W * .37, zx1 = W * .63, sh = H - yS, sy0 = yS + Math.max(2, u(3)), sy1 = H - Math.max(2, u(3));
    const laneL = new Lane([[W + 8, yS + sh * .38, 2], [-8, yS + sh * .38, 2]], { head: false, max: Math.round(22 * W / 1280), speed: 26 * S, gap: 7 * S, after: true, wet: 3 * S, stop: W + 8 - (zx1 + u(5)), dim: 1.8, glow: .45,
      kinds: [{ w: .7 }, { w: .2, pip: [120, 255, 150] }, { w: .1, twin: true }] });
    const laneR = new Lane([[-8, yS + sh * .64, 2.4], [W + 8, yS + sh * .64, 2.4]], { head: true, max: Math.round(22 * W / 1280), speed: 22 * S, gap: 7 * S, after: true, wet: 3 * S, stop: zx0 - u(5) + 8, dim: 1.8, glow: .45,
      kinds: [{ w: .6 }, { w: .25, col: [205, 228, 255] }, { w: .15, pip: [120, 255, 150] }] });
    K.lanes.push(laneL, laneR);
    const PED = [[200, 200, 200], [255, 140, 190], [130, 210, 255], [255, 220, 160], [190, 255, 200]];
    const phases = [['car', 14], ['amber', 2.5], ['walk', 10], ['clear', 2.5]];
    let pi = 0, pt = 0, chirp = 0, peds = [];
    const spawnPeds = n => {
      const count = Math.round((25 + 120 * TRAFFIC(n)) * W / 1280);
      peds = [];
      for (let i = 0; i < count; i++) {
        const far = Math.random() < .5, x = lerp(zx0 - u(14), zx1 + u(14), Math.random());
        peds.push({ x, y: far ? sy0 - Math.random() * u(2) : sy1 + Math.random() * u(2), tx: lerp(zx0 - u(14), zx1 + u(14), Math.random()), ty: far ? sy1 : sy0,
          v: (13 + Math.random() * 10) * S, wait: Math.random() * 1.6, col: PED[Math.random() * PED.length | 0], ph: Math.random() * 6, go: false });
      }
    };
    K.fx.push({
      step(dt, n) {
        pt += dt;
        if (pt > phases[pi][1]) {
          pt = 0; pi = (pi + 1) % phases.length;
          const ph = phases[pi][0];
          laneL.red = laneR.red = ph !== 'car';
          if (ph === 'amber') spawnPeds(n);
          if (ph === 'walk') { peds.forEach(p => { p.go = true; }); C.events.push({ t: 'walk', x: W / 2 }); chirp = 0; }
        }
        if (phases[pi][0] === 'walk' && (chirp -= dt) < 0) { chirp = 1.1; C.events.push({ t: 'chirp', x: W / 2 }); }
        for (let i = peds.length - 1; i >= 0; i--) {
          const p = peds[i]; if (!p.go || (p.wait -= dt) > 0) continue;
          const dx = p.tx - p.x, dy = p.ty - p.y, d = hyp(dx, dy), s = p.v * dt * C.motion;
          if (d < s) { peds.splice(i, 1); continue; }
          p.x += dx / d * s; p.y += dy / d * s;
        }
      },
      after() {
        const bar = Math.max(1, u(2)), step = Math.max(3, u(5));
        for (let y = yS + u(5); y < H - u(4); y += step) for (let b = 0; b < bar; b++) for (let x = zx0 | 0; x < zx1; x += 1) dot(x, y + b, 17, 17, 19);
        for (const p of peds) {
          const bob = p.go ? Math.sin(C.T * 11 + p.ph) * .3 : 0, c = p.col;
          splat(p.x, p.y + bob, c[0] * 1.1, c[1] * 1.1, c[2] * 1.1);
          splat(p.x, p.y + bob - S, c[0] * .35, c[1] * .35, c[2] * .35);
          splat(p.x, p.y + 2.2 * S, c[0] * .22, c[1] * .22, c[2] * .22);
        }
      }
    });

    if (K.haze) K.fx.push(rainFx(K, [12, 12, 18]));
    const top = new Int16Array(W).fill(yS), bot = new Int16Array(W).fill(H);
    K.water = { top, bot, stretch: .45, k0: .28, amp: 2.6 * S, band: .55 };
  }
};

// a rooftop screen: three pictures it cycles through
function screen(K, x, y, w, h) {
  const R = K.R, NE = [[255, 60, 170], [40, 220, 255], [255, 210, 70], [150, 100, 255], [90, 255, 160]];
  const a = NE[R() * 5 | 0], b = NE[R() * 5 | 0], c = NE[R() * 5 | 0], fr = [new Glow(), new Glow(), new Glow()];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const t = j / h, v0 = mixc(a, b, t);
    fr[0].px(x + i, y + j, v0[0] * .62, v0[1] * .62, v0[2] * .62);
    const st = ((i + j * .6) / Math.max(4, w / 5) | 0) % 2 ? c : a;
    fr[1].px(x + i, y + j, st[0] * .55, st[1] * .55, st[2] * .55);
    const txt = (j % Math.max(3, h / 4 | 0) < Math.max(1, h / 10 | 0)) && i > w * .12 && i < w * (.5 + .4 * ((j * 7) % 5) / 5);
    const v2 = txt ? .12 : .62;
    fr[2].px(x + i, y + j, 240 * v2, 240 * v2, 235 * v2);
  }
  fr.ph = R() * 3 | 0;
  return fr;
}

/* ============================= NEW YORK ============================= */
Cities.nyc = {
  name: 'New York', seed: 0x9c, key: 'nyc',
  caption: 'Across the river: setback towers and their lit crowns, cabs pouring down the river drive, steam off the rooftops.',
  label: 'New York at night: a tall grid of skyscrapers with art deco spires and lit crowns, a suspension bridge strung with cable lights, yellow cabs along the waterfront, steam rising, reflections in the river.',
  sky: { zen: [8, 10, 26], mid: [26, 26, 50], hor: [120, 76, 54], haze: [92, 84, 86] },
  build(K) {
    const { ctx, R, W, H, S, u } = K;
    const yW = Math.round(H * .74), yR = yW - Math.max(3, u(5));
    K.yH = yW; K.fog = [42, 36, 42]; K.occ = { res: 1, off: 1.15, shop: 1, always: 1 }; K.stars = 8;
    const PAL = [[.36, [255, 206, 136]], [.34, [232, 240, 255]], [.16, [200, 255, 220]], [.14, [176, 204, 255]]];
    const WIN = { pal: PAL };

    for (let x = -u(6); x < W;) {                                    // far towers
      const w = (10 + R() * 22) * S, top = yR - H * (.12 + R() * .26);
      block(K, x, top, w, yR, [18, 18, 28], .9, { ...WIN, cw: 3 * S + .6, ch: 4 * S + .6, ww: 1.6 * S, wh: 1, k: .55, type: 'off', dark: .3 });
      x += w + R() * 2 * S;
    }
    const tall = [];
    decoTower(K, W * .6, yR - H * .62, Math.max(14, 44 * S), yR, PAL, tall);
    mastTower(K, W * .33, yR - H * .56, Math.max(14, 42 * S), yR, PAL, tall);
    slimTower(K, W * .86, yR - H * .6, Math.max(9, 24 * S), yR, PAL, tall);
    for (let x = -u(10); x < W;) {                                   // the middle of the grid
      const w = (16 + R() * 22) * S, top = yR - H * (.13 + R() * .22);
      block(K, x, top, w, yR, [20, 20, 30], .5, { ...WIN, cw: 4.5 * S, ch: 5.5 * S, ww: 2.6 * S, wh: 2.2 * S, k: .9, type: R() < .75 ? 'off' : 'res', dark: .12 });
      if (top < yR - H * .3 && R() < .5) K.blinkers.push(blink(K, x + w / 2, top - 1, [255, 30, 24], 1.2 * S));
      x += w + R() * 3 * S;
    }
    const vents = [];
    for (let x = -u(8); x < W;) {                                    // the waterfront row
      const w = (20 + R() * 26) * S, top = yR - H * (.03 + R() * .09);
      block(K, x, top, w, yR, [24, 22, 28], .15, { ...WIN, cw: 5.4 * S, ch: 6.2 * S, ww: 3 * S, wh: 3 * S, k: 1, type: 'res', dark: .12 });
      if (R() < .35) {                                               // a water tank on legs
        const tx = Math.round(x + w * (.2 + R() * .5)), tw = u(6), th = u(6);
        ctx.fillStyle = tone(K, [16, 14, 16], .15);
        ctx.fillRect(tx, Math.round(top - th - u(3)), tw, th);
        ctx.fillRect(tx + 1, Math.round(top - u(3)), 1, u(3)); ctx.fillRect(tx + tw - 2, Math.round(top - u(3)), 1, u(3));
        ctx.beginPath(); ctx.moveTo(tx - 1, top - th - u(3)); ctx.lineTo(tx + tw / 2, top - th - u(6)); ctx.lineTo(tx + tw + 1, top - th - u(3)); ctx.fill();
      }
      if (R() < .2) vents.push({ x: x + w * R(), y: top - 1, rate: 2 + R() * 2 });
      x += w + R() * 2 * S;
    }
    vents.push({ x: W * (.55 + R() * .1), y: yR - 1, rate: 3 }, { x: W * (.75 + R() * .15), y: yR - 1, rate: 2.5 });

    // the river drive
    ctx.fillStyle = tone(K, [22, 20, 22], .1); ctx.fillRect(0, yR, W, yW - yR + 1);
    for (let x = R() * u(18); x < W; x += u(18)) K.lamps.glow(x, yR - u(1), 1.2 * S, 255, 170, 80);
    const n = Math.round(90 * W / 1280), cab = [{ w: .55 }, { w: .35, pip: [255, 200, 40] }, { w: .1, twin: true }];
    K.lanes.push(new Lane([[-8, yR + (yW - yR) * .3, 1], [W + 8, yR + (yW - yR) * .3, 1]], { head: false, max: n, speed: 46 * S, gap: 5 * S, kinds: cab }));
    K.lanes.push(new Lane([[W + 8, yR + (yW - yR) * .75, 1], [-8, yR + (yW - yR) * .75, 1]], { head: true, max: n, speed: 46 * S, gap: 5 * S, kinds: cab }));

    // the suspension bridge, coming toward us from the left
    const D = x => lerp(H * .585, yR - u(6), clamp((x + W * .02) / (W * .58), 0, 1));
    const fr = x => clamp((x + W * .02) / (W * .58), 0, 1);
    const thick = x => lerp(Math.max(3, 6 * S), Math.max(2, 3 * S), fr(x)), deckEnd = W * .56;
    const towers = [{ x: W * .13, top: H * .2, w: Math.max(9, 22 * S), base: yW + Math.round((H - yW) * .36) },
                    { x: W * .38, top: H * .43, w: Math.max(5, 11 * S), base: yW + Math.round((H - yW) * .1) }];
    for (const t of towers) {
      const x0 = Math.round(t.x - t.w / 2), th = t.base - t.top, aw = t.w * .26, ab = D(t.x) + thick(t.x), at = t.top + th * .2;
      ctx.beginPath(); ctx.rect(x0, t.top, Math.round(t.w), t.base - t.top);
      for (const ax of [t.x - t.w * .22, t.x + t.w * .22]) {
        ctx.moveTo(ax - aw / 2, ab); ctx.lineTo(ax - aw / 2, at + aw);
        ctx.quadraticCurveTo(ax - aw / 2, at, ax, at - aw * .3); ctx.quadraticCurveTo(ax + aw / 2, at, ax + aw / 2, at + aw);
        ctx.lineTo(ax + aw / 2, ab); ctx.closePath();
      }
      const gr = ctx.createLinearGradient(0, t.top, 0, t.base);
      gr.addColorStop(0, tone(K, [34, 30, 32], .1)); gr.addColorStop(.75, tone(K, [78, 64, 50], .1)); gr.addColorStop(1, tone(K, [52, 44, 38], .1));
      ctx.fillStyle = gr; ctx.fill('evenodd');
      ctx.fillStyle = tone(K, [40, 36, 36], .1); ctx.fillRect(x0 - 1, t.top - 1, Math.round(t.w) + 2, Math.max(1, u(2)));
    }
    // deck
    ctx.fillStyle = tone(K, [34, 32, 34], .1); ctx.beginPath();
    for (let x = -4; x <= deckEnd; x += 3) ctx.lineTo(x, D(x));
    for (let x = deckEnd; x >= -4; x -= 3) ctx.lineTo(x, D(x) + thick(x));
    ctx.closePath(); ctx.fill();
    for (let x = 0; x < deckEnd; x += Math.max(2, 4 * S * lerp(1.4, .6, fr(x)))) K.lamps.px(x, D(x) - .5, 230, 200, 140);
    // main cables, their suspenders and the necklace of lights along them
    const T1 = towers[0], T2 = towers[1], quad = (p0, c, p2, cb) => { for (let t = 0; t <= 1.0001; t += .004) { const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t; cb(a * p0[0] + b * c[0] + d * p2[0], a * p0[1] + b * c[1] + d * p2[1]); } };
    const sagC = (p0, p2, low) => [(p0[0] + p2[0]) / 2, 2 * low - .5 * (p0[1] + p2[1])];
    const cables = [];
    for (const off of [-.32, .32]) {
      const a = [T1.x + off * T1.w, T1.top + u(2)], b = [T2.x + off * T2.w, T2.top + u(1)];
      const A0 = [-W * .05, D(-W * .05) - u(6)], E = [deckEnd, D(deckEnd)];
      cables.push([A0, [lerp(A0[0], a[0], .6), D(a[0]) - u(16)], a], [a, sagC(a, b, D((a[0] + b[0]) / 2) - u(5)), b], [b, [lerp(b[0], E[0], .45), D(lerp(b[0], E[0], .45)) - u(3)], E]);
    }
    ctx.save(); ctx.strokeStyle = tone(K, [70, 66, 66], .1); ctx.lineWidth = Math.max(.8, .9 * S);
    for (const [p0, c, p2] of cables) { ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c[0], c[1], p2[0], p2[1]); ctx.stroke(); }
    ctx.globalAlpha = .28; ctx.lineWidth = Math.max(.5, .5 * S);
    for (const [p0, c, p2] of cables) { let lx = -99; quad(p0, c, p2, (x, y) => { if (x - lx < Math.max(2, 4 * S * lerp(1.4, .6, fr(x)))) return; lx = x; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, D(x)); ctx.stroke(); }); }
    ctx.restore();
    for (const [p0, c, p2] of cables) { let lx = -99, ly = -99; quad(p0, c, p2, (x, y) => { const sp = Math.max(2.5, 6 * S * lerp(1.4, .6, fr(x))); if (hyp(x - lx, y - ly) < sp) return; lx = x; ly = y; K.lamps.glow(x, y, .8 * S * lerp(1.4, .7, fr(x)), 255, 236, 190); }); }
    K.blinkers.push(blink(K, T1.x, T1.top - u(2), [255, 36, 26], 1.4 * S), blink(K, T2.x, T2.top - u(1), [255, 36, 26], S));
    const dpts = f => { const a = []; for (let x = -8; x <= deckEnd; x += 4) a.push([x, D(x) + thick(x) * f, lerp(1.5, .6, fr(x))]); return a; };
    K.lanes.push(new Lane(dpts(.32), { head: false, max: Math.round(40 * W / 1280), speed: 40 * S, gap: 6 * S, kinds: cab }));
    K.lanes.push(new Lane(dpts(.72).reverse(), { head: true, max: Math.round(40 * W / 1280), speed: 40 * S, gap: 6 * S, kinds: cab }));
    for (const t of tall) K.blinkers.push(blink(K, t[0], t[1], [255, 34, 24], 1.3 * S, 2.2, 1));

    // steam drifting off the rooftops and up from the street
    const parts = [];
    K.fx.push({
      step(dt) {
        const m = C.motion;
        for (const v of vents) {
          v.acc = (v.acc || 0) + dt * v.rate * m;
          while (v.acc > 1 && parts.length < 180) { v.acc--; parts.push({ x: v.x + (Math.random() - .5) * 2 * S, y: v.y, vx: (5 + Math.random() * 4) * S, vy: -(6 + Math.random() * 5) * S, life: 0, max: 4 + Math.random() * 3 }); }
          if (v.acc > 1) v.acc = 0;
        }
        for (let i = parts.length - 1; i >= 0; i--) {
          const p = parts[i]; p.life += dt;
          if (p.life > p.max) { parts.splice(i, 1); continue; }
          p.x += p.vx * dt * m * (.5 + p.life / p.max); p.y += p.vy * dt * m; p.vy *= .995;
        }
      },
      draw() {
        for (const p of parts) {
          const f = p.life / p.max, a = (f < .12 ? f / .12 : 1 - f) * 1.4, r = (1 + p.life * 1.6) * S;
          for (let k = 0; k < 5; k++) splat(p.x + Math.cos(k * 1.26 + p.life) * r * .6, p.y + Math.sin(k * 1.26 + p.life) * r * .5, 15 * a, 14 * a, 14 * a);
        }
      }
    });

    const top = new Int16Array(W).fill(yW), bot = new Int16Array(W).fill(H);
    for (const t of towers) for (let x = Math.round(t.x - t.w / 2); x < t.x + t.w / 2; x++) if (x >= 0 && x < W) top[x] = t.base;
    K.water = { top, bot, stretch: .8, k0: .52, amp: 1.8 * S, band: .35 };
  }
};

// deco tower: setbacks, then a crown of nested arches traced in light, then a needle
function decoTower(K, cx, top, w, bottom, PAL, tall) {
  const { ctx, S, u } = K, h = bottom - top;
  let yPrev = bottom;
  for (const [f, ty] of [[1, top + h * .26], [.74, top + h * .17], [.52, top + h * .11]]) {
    block(K, cx - w * f / 2, ty, w * f, yPrev, [20, 20, 30], .3, { pal: PAL, cw: 4 * S + .5, ch: 5 * S + .5, ww: 2 * S, wh: 2 * S, k: .85, type: 'off', dark: .12 });
    yPrev = ty;
  }
  const cb = yPrev, ct = top + h * .03, n = 5, rl = w * (.46 - 4 * .07) / 2, step = (cb - ct - rl) / (n - 1);
  ctx.fillStyle = tone(K, [24, 24, 32], .3);
  for (let i = 0; i < n; i++) {
    const r = w * (.46 - i * .07) / 2, cy = cb - i * step;
    ctx.beginPath(); ctx.moveTo(cx - r, cb + 1); ctx.lineTo(cx - r, cy); ctx.arc(cx, cy, r, Math.PI, 2 * Math.PI); ctx.lineTo(cx + r, cb + 1); ctx.fill();
  }
  for (let i = 0; i < n; i++) {
    const r = w * (.46 - i * .07) / 2, cy = cb - i * step;
    for (let a = Math.PI; a <= 2 * Math.PI + .001; a += 1.3 / r) K.lamps.px(cx + r * Math.cos(a), cy + r * Math.sin(a), 235, 238, 255);
    for (let a = Math.PI + .35; a < 2 * Math.PI - .3; a += .5) for (const q of [.72, .55]) K.lamps.px(cx + r * q * Math.cos(a), cy + r * q * Math.sin(a), 190, 196, 220);
  }
  const ny = ct - h * .09;
  ctx.fillStyle = tone(K, [40, 40, 50], .3); ctx.fillRect(Math.round(cx), Math.round(ny), Math.max(1, u(1)), Math.round(ct - ny) + 2);
  tall.push([cx, ny - 1]);
}
// a 1930s setback tower with a mast; its top floodlit in tonight's colour
function mastTower(K, cx, top, w, bottom, PAL, tall) {
  const { ctx, S, u, R } = K, h = bottom - top, flood = [[255, 248, 230], [120, 175, 255], [255, 96, 90], [255, 214, 120]][R() * 4 | 0];
  let yPrev = bottom; const tiers = [[1, top + h * .3], [.8, top + h * .16], [.6, top + h * .1], [.4, top + h * .06]];
  tiers.forEach(([f, ty], i) => {
    block(K, cx - w * f / 2, ty, w * f, yPrev, [20, 20, 30], .3, i < 2 ? { pal: PAL, cw: 4 * S + .5, ch: 5 * S + .5, ww: 2 * S, wh: 2 * S, k: .85, type: 'off', dark: .12 } : null);
    if (i >= 1) for (let y = Math.round(ty); y < yPrev; y++) for (let x = Math.round(cx - w * f / 2); x < cx + w * f / 2; x++) {
      const v = .5 * (1 - (y - ty) / (yPrev - ty)) * (i === 1 ? .5 : 1);
      K.lamps.px(x, y, flood[0] * v, flood[1] * v, flood[2] * v);
    }
    yPrev = ty;
  });
  const my = top - h * .12;
  ctx.fillStyle = tone(K, [40, 40, 50], .3); ctx.fillRect(Math.round(cx - u(1)), Math.round(my), Math.max(1, u(2)), Math.round(top + h * .06 - my));
  tall.push([cx, my - 1]);
}
// a slim modern tower, tapering, its edges drawn in light
function slimTower(K, cx, top, w, bottom, PAL, tall) {
  const { ctx, S } = K, tw = w * .55;
  ctx.fillStyle = tone(K, [18, 20, 30], .35);
  ctx.beginPath(); ctx.moveTo(cx - w / 2, bottom); ctx.lineTo(cx - tw / 2, top); ctx.lineTo(cx + tw / 2, top); ctx.lineTo(cx + w / 2, bottom); ctx.fill();
  windows(K, cx - tw / 2, top + 4, tw, bottom - top - 4, { pal: PAL, cw: 3.5 * S + .5, ch: 5 * S + .5, ww: 2 * S, wh: 1.5 * S, k: .7, type: 'off', dark: .25, depth: .35 });
  for (let y = top; y < bottom; y += 2) { const f = (y - top) / (bottom - top), hw = lerp(tw, w, f) / 2, v = .55 * (1 - f * .7); K.lamps.px(cx - hw, y, 200 * v, 220 * v, 255 * v); K.lamps.px(cx + hw, y, 200 * v, 220 * v, 255 * v); }
  for (let x = cx - tw / 2; x < cx + tw / 2; x++) K.lamps.px(x, top, 210, 230, 255);
  tall.push([cx, top - 2]);
}

/* =============================== PARIS ============================== */
Cities.paris = {
  name: 'Paris', seed: 0xfa, key: 'paris',
  caption: 'Along the river: stone blocks under zinc roofs, lamps on the quays, boats drifting past — and on the hour, the iron tower glitters.',
  label: 'Paris at night: low uniform stone blocks with warm windows and mansard roofs, a river with lamplit quays and passing boats, and an iron lattice tower lit gold that sparkles on the hour.',
  sky: { zen: [9, 10, 30], mid: [30, 26, 54], hor: [112, 76, 82], haze: [92, 86, 98] },
  build(K) {
    const { ctx, R, W, H, S, u } = K;
    const yB = Math.round(H * .63), yQ = Math.round(H * .84);
    K.yH = yB - H * .04; K.fog = [48, 40, 52]; K.occ = { res: 1, off: .75, shop: .9, always: 1 }; K.stars = 26; K.traffic = .8;
    const PAL = [[.55, [255, 190, 112]], [.3, [255, 216, 156]], [.15, [222, 230, 255]]];
    const fl = Math.max(3, u(8.5)), roadW = Math.max(3, u(6)), rowBase = yB - roadW;

    // roofs climbing away behind the river front, and two floodlit domes among them
    for (let x = -u(5); x < W;) {
      const w = (30 + R() * 50) * S, lift = u(14 + R() * 16);
      haus(K, x, w, rowBase - lift, 6, fl, .6, PAL, .7);
      x += w + (R() < .2 ? u(4) : 0);
    }
    for (const dx of [.2, .47]) dome(K, W * dx + (R() - .5) * W * .04, rowBase - 6 * fl - u(26), Math.max(6, u(16)));

    // the iron tower
    const tw = tower(K, W * .76, rowBase - u(4), Math.round(Math.max(H * .14, rowBase - W * .72)));

    // the river front: one long, nearly uniform cornice line
    for (let x = -u(10); x < W;) {
      const w = (60 + R() * 60) * S, f = R() < .12 ? 5 : R() < .1 ? 7 : 6;
      haus(K, x, w, rowBase, f, fl, .08, PAL, 1);
      x += w;
      if (R() < .3) { K.lamps.glow(x + u(3), rowBase - u(4), 1.4 * S, 255, 190, 110); x += u(6); }
    }
    // the far quay: plane trees and lamps
    ctx.fillStyle = tone(K, [22, 20, 22], .1); ctx.fillRect(0, rowBase, W, yB - rowBase + 1);
    for (let x = R() * u(20); x < W; x += u(34)) {
      const gr = ctx.createRadialGradient(x, rowBase - u(2), 1, x, rowBase - u(7), u(10));
      gr.addColorStop(0, tone(K, [86, 70, 34], .1)); gr.addColorStop(.6, tone(K, [22, 26, 18], .1)); gr.addColorStop(1, tone(K, [14, 16, 14], .1));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, rowBase - u(8), u(11), u(7), 0, 0, Math.PI * 2); ctx.fill();
      K.lamps.glow(x + u(17), rowBase - u(3), 1.5 * S, 255, 200, 120);
    }
    const n = Math.round(45 * W / 1280), kinds = [{ w: .6 }, { w: .25, b: .7, v: 1.3 }, { w: .15, pip: [90, 255, 140] }];
    K.lanes.push(new Lane([[W + 8, rowBase + roadW * .4, .8], [-8, rowBase + roadW * .4, .8]], { head: false, max: n, speed: 30 * S, gap: 5 * S, kinds }));
    K.lanes.push(new Lane([[-8, rowBase + roadW * .75, .8], [W + 8, rowBase + roadW * .75, .8]], { head: true, max: n, speed: 30 * S, gap: 5 * S, kinds }));

    // a stone bridge upstream, its lamps on the parapet
    const bx1 = W * .3, bT = yB - u(14), dk = Math.max(2, u(4));
    ctx.beginPath(); ctx.rect(-2, bT, bx1 + 2, yB - bT);
    const na = 4, span = bx1 / na;
    for (let i = 0; i < na; i++) {
      const ax = span * (i + .5), rx = span * .38, ry = yB - bT - dk;
      ctx.moveTo(ax - rx, yB); ctx.ellipse(ax, yB, rx, ry, 0, Math.PI, 2 * Math.PI); ctx.closePath();
    }
    const bg = ctx.createLinearGradient(0, bT, 0, yB);
    bg.addColorStop(0, tone(K, [70, 60, 46], .2)); bg.addColorStop(1, tone(K, [40, 34, 30], .2));
    ctx.fillStyle = bg; ctx.fill('evenodd');
    ctx.fillStyle = tone(K, [30, 28, 28], .2);
    for (let x = u(6); x < bx1; x += u(16)) { ctx.fillRect(Math.round(x), bT - u(6), 1, u(6)); K.lamps.glow(x, bT - u(6), 1.5 * S, 255, 206, 130); }
    K.lanes.push(new Lane([[-6, bT + 1, .7], [bx1 + 2, bT + 1, .7]], { head: false, max: 10, speed: 26 * S, gap: 5 * S, kinds, dim: .4 }));

    // the near quay
    const qg = ctx.createLinearGradient(0, yQ, 0, yQ + u(8));
    qg.addColorStop(0, tone(K, [92, 76, 56], 0)); qg.addColorStop(1, tone(K, [40, 34, 30], 0));
    ctx.fillStyle = qg; ctx.fillRect(0, yQ, W, u(8));
    ctx.fillStyle = 'rgb(14,13,16)'; ctx.fillRect(0, yQ + u(8), W, H - yQ - u(8));
    for (let x = R() * u(30); x < W; x += u(64)) K.lamps.glow(x, yQ + u(2), 3 * S, 255, 196, 120);
    const ny0 = yQ + u(8), nh = H - ny0;
    K.lanes.push(new Lane([[-8, ny0 + nh * .35, 1.5], [W + 8, ny0 + nh * .35, 1.5]], { head: false, max: Math.round(16 * W / 1280), speed: 34 * S, gap: 7 * S, kinds }));
    K.lanes.push(new Lane([[W + 8, ny0 + nh * .62, 1.6], [-8, ny0 + nh * .62, 1.6]], { head: true, max: Math.round(16 * W / 1280), speed: 34 * S, gap: 7 * S, kinds }));

    K.fx.push(tw);
    // boats on the river: rows of warm windows sliding past, and their reflections
    const boats = []; let nextBoat = 2;
    K.fx.push({
      step(dt, n) {
        if ((nextBoat -= dt) < 0) {
          nextBoat = 16 + Math.random() * 20;
          if (n < 5.5 && boats.length < 3) {
            const f = .2 + Math.random() * .6, y = lerp(yB + u(4), yQ - u(6), f), sc = lerp(.6, 1.3, f), d = Math.random() < .5 ? 1 : -1, len = u(90) * sc;
            boats.push({ x: d > 0 ? -len : W + len, y, sc, d, len, v: u(15) * sc });
            C.events.push({ t: 'boat', x: d > 0 ? 0 : W });
          }
        }
        for (let i = boats.length - 1; i >= 0; i--) { const b = boats[i]; b.x += b.d * b.v * dt * C.motion; if (b.d > 0 ? b.x - b.len > W : b.x + b.len < 0) boats.splice(i, 1); }
      },
      after() {
        for (const b of boats) {
          const sc = b.sc, st = Math.max(1.4, 2.2 * S * sc);
          for (let i = 0; i < b.len; i += st) {
            const x = b.x - b.d * i, wob = Math.sin(C.T * 3 + x * .3) * S;
            splat(x, b.y - 3 * S * sc, 150, 120, 75);
            splat(x, b.y - 5 * S * sc, 40, 34, 26);
            splat(x + wob, b.y + 3 * S * sc, 34, 26, 16);
            splat(x - wob, b.y + 5 * S * sc, 16, 12, 8);
          }
          splat(b.x, b.y - 4 * S * sc, 255, 250, 230);
          splat(b.x - b.d * b.len, b.y - 2 * S * sc, 200, 30, 20);
          splat(b.x - b.d * b.len * .5, b.y - 8 * S * sc, 160, 160, 150);
        }
      }
    });
    if (K.haze) K.fx.push(rainFx(K, [10, 10, 14]));

    const top = new Int16Array(W).fill(yB), bot = new Int16Array(W).fill(yQ);
    K.water = { top, bot, stretch: .9, k0: .56, amp: 2.2 * S, band: .38 };
  }
};

// a stone block: six storeys, French windows, balconies on the 2nd and 5th, a zinc mansard with dormers and chimneys
function haus(K, x, w, base, floors, fl, depth, PAL, k) {
  const { ctx, u, R } = K;
  const ft = base - floors * fl, mh = Math.round(fl * 1.5), inset = Math.round(fl * .55);
  const gr = ctx.createLinearGradient(0, ft, 0, base);
  gr.addColorStop(0, tone(K, [36, 32, 34], depth)); gr.addColorStop(1, tone(K, [70, 58, 46], depth));
  ctx.fillStyle = gr; ctx.fillRect(Math.round(x), Math.round(ft), Math.ceil(w), Math.round(base - ft));
  ctx.fillStyle = tone(K, [56, 50, 46], depth); ctx.fillRect(Math.round(x), Math.round(ft), Math.ceil(w), 1);   // cornice
  ctx.fillStyle = tone(K, [28, 30, 40], depth);
  ctx.beginPath(); ctx.moveTo(x, ft); ctx.lineTo(x + inset, ft - mh); ctx.lineTo(x + w - inset, ft - mh); ctx.lineTo(x + w, ft); ctx.fill();
  for (let cx = x + inset + R() * u(8); cx < x + w - inset - u(3); cx += u(12 + R() * 18)) {
    ctx.fillRect(Math.round(cx), Math.round(ft - mh - u(4)), u(3), u(4) + 1);
    ctx.fillRect(Math.round(cx), Math.round(ft - mh - u(5)), 1, 1); ctx.fillRect(Math.round(cx + u(2)), Math.round(ft - mh - u(5)), 1, 1);
  }
  const cw = Math.max(3, Math.round(fl * .85)), ww = Math.max(1, Math.round(cw * .42)), wh = Math.max(2, Math.round(fl * .55));
  const cols = Math.floor((w - u(4)) / cw), x0 = Math.round(x + (w - cols * cw) / 2 + (cw - ww) / 2), kk = k * fogK(K, depth);
  const bcol = pick(R, PAL), shopc = [255, 214, 150];
  for (let f = 1; f < floors; f++) {
    const y = ft + (f - 1) * fl + Math.round(fl * .3);
    for (let c = 0; c < cols; c++) if (R() > .05) pushWin(K, x0 + c * cw, y, ww, wh, R() < .65 ? bcol : pick(R, PAL), kk, 'res');
    if (f === 2 || f === 5) { ctx.fillStyle = tone(K, [16, 14, 16], depth); ctx.fillRect(Math.round(x + u(2)), Math.round(y + wh), Math.round(w - u(4)), Math.max(1, u(1))); }
  }
  for (let c = 0; c + 1 < cols; c += 2) if (R() < .7) pushWin(K, x0 + c * cw, base - Math.round(fl * .78), cw + ww, Math.round(fl * .6), shopc, kk * .9, 'shop');
  for (let c = 1; c < cols - 1; c += 2) {
    const dx = x0 + c * cw, dy = ft - mh + Math.round(mh * .35);
    ctx.fillStyle = tone(K, [34, 36, 46], depth);
    ctx.beginPath(); ctx.moveTo(dx - 1, dy); ctx.lineTo(dx + ww / 2, dy - Math.max(1, u(2))); ctx.lineTo(dx + ww + 1, dy); ctx.fill();
    pushWin(K, dx, dy, ww, Math.max(1, Math.round(mh * .4)), pick(R, PAL), kk * .85, 'res', clamp(K.R() + .15, 0, 1));
  }
}

function dome(K, cx, base, r) {
  const { ctx, u } = K;
  const g = ctx.createLinearGradient(0, base - r * 1.6, 0, base + r * .6);
  g.addColorStop(0, tone(K, [120, 100, 64], .5)); g.addColorStop(1, tone(K, [60, 48, 36], .5));
  ctx.fillStyle = g;
  ctx.fillRect(Math.round(cx - r * .8), Math.round(base - r * .2), Math.round(r * 1.6), Math.round(r * .9));
  ctx.beginPath(); ctx.ellipse(cx, base - r * .2, r * .8, r * 1.05, 0, Math.PI, 2 * Math.PI); ctx.fill();
  ctx.fillRect(Math.round(cx - u(2)), Math.round(base - r * 1.25 - u(5)), u(4), u(5));
  ctx.fillRect(Math.round(cx), Math.round(base - r * 1.25 - u(10)), 1, u(5));
}

// the iron tower: four legs curving into one shaft, its lattice traced in gold;
// lit until one, and for the first minutes of each hour it glitters
function tower(K, cx, base, top) {
  const { ctx, R, S, u } = K, th = base - top;
  const half = f => th * .25 * Math.pow(1 - f, 2.7) + th * .012;
  const legW = f => th * (.045 * (1 - f) + .012);
  const gap = f => f < .42 ? Math.max(0, half(f) - legW(f)) * Math.pow((.42 - f) / .42, .5) : 0;
  const plat = f => Math.abs(f - .17) < .012 || Math.abs(f - .39) < .01 || Math.abs(f - .9) < .006;
  const gold = new Glow(), spk = [], p = Math.max(3, Math.round(5 * S));
  ctx.fillStyle = tone(K, [30, 24, 18], .2);
  for (let y = Math.round(top); y < base; y++) {
    const f = (base - y) / th, out = half(f) + (plat(f) ? u(2) : 0), g = plat(f) ? 0 : gap(f);
    // arch between the legs
    const arch = f < .17 ? g * Math.sqrt(Math.max(0, 1 - Math.pow(f / .17, 2))) : g;
    for (const s of [-1, 1]) ctx.fillRect(Math.round(cx + (s < 0 ? -out : arch)), y, Math.max(1, Math.round(out - arch)), 1);
    for (let x = Math.round(cx - out); x <= cx + out; x++) {
      const dx = Math.abs(x - cx);
      if (dx < arch) continue;
      const edge = dx > out - 1.2 || dx < arch + 1.2 || plat(f);
      const lat = ((x + y) % p === 0) || ((x - y + 4096) % p === 0);
      const v = edge ? 1 : lat ? .72 : .22;
      gold.px(x, y, 255 * v, 158 * v, 52 * v);
      if (v > .5 && R() < .09) spk.push(x, y);
    }
  }
  ctx.fillRect(Math.round(cx), Math.round(top - u(10)), 1, u(10));
  const by = top - u(4);
  let lv = -1, sparkling = false;
  return {
    init() { lv = -1; },
    step(dt, n) {
      const t = n < 6.9 ? 1 : n < 7 ? (7 - n) / .1 : 0, want = Math.round(t * 20) / 20;
      if (want !== lv) { lv = want; gold.set(lv); }
      const on = lv > 0 && (C.hour % 1) < .2 && n > .9;
      if (on && !sparkling) C.events.push({ t: 'sparkle', x: cx });
      sparkling = on;
    },
    draw() {
      if (lv <= 0) return;
      if (sparkling) {
        const pr = C.reduced ? .02 : .07, a = C.reduced ? .5 : 1;
        for (let i = 0; i < spk.length; i += 2) if (Math.random() < pr) splat(spk[i], spk[i + 1], 255 * a, 255 * a, 255 * a);
      }
      // the beacon: two beams turning
      const ang = C.T * (C.reduced ? .25 : .6);
      for (const o of [0, Math.PI]) {
        const a = ang + o, c = Math.cos(a), z = Math.sin(a), Lb = C.W * .42 * Math.abs(c) + 4, k = (.05 + .12 * Math.max(0, z)) * lv;
        const dir = c >= 0 ? 1 : -1;
        for (let i = 2; i < Lb; i += 1.5) { const fall = 1 - i / Lb; splat(cx + dir * i, by - i * .015, 255 * k * fall, 240 * k * fall, 205 * k * fall); }
        splat(cx, by, 255 * lv * .5, 245 * lv * .5, 220 * lv * .5);
      }
    }
  };
}
