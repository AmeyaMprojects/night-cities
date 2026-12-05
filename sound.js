'use strict';
/* =====================================================================
   NIGHT CITIES — sound (p5.sound), off until asked for
   Under everything: a low city hum and the wash of traffic, both
   following how busy the streets are. On top, each city's own voices:
   Mumbai's horns, autos and a distant local train; Tokyo's trains and
   the crossing's chirps; New York's leaning horns and far sirens;
   Paris's quieter streets, boat horns and the bell on the hour.
   ===================================================================== */

const Sound = (() => {
  let p5i = null, ready = false, on = false, last = 0;
  const vol = .6;
  let reverb, hornLP, lp = [], clear = [], li = 0, ci = 0;
  let hum, humLP, wash, washBP, rain, rainHP, rumble, rumbleBP, rumbleEnv, drone = [];
  const due = { horn: 1, siren: 25, local: 20, scooter: 8 };
  const panOf = x => clamp(x / C.W * 2 - 1, -.85, .85);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function voice(pool) { const o = new p5.Oscillator('sine'); o.amp(0); o.start(); const v = { o, env: new p5.Envelope() }; pool.push(v); return o; }
  function build() {
    reverb = new p5.Reverb(); reverb.drywet(.4);
    hornLP = new p5.LowPass(); hornLP.freq(1500); hornLP.res(1.5);
    reverb.process(hornLP, 2.6, 2.5);
    for (let i = 0; i < 12; i++) { const o = voice(lp); o.disconnect(); o.connect(hornLP); }
    for (let i = 0; i < 12; i++) reverb.process(voice(clear), 3.5, 2);

    hum = new p5.Noise('brown'); hum.amp(0); hum.start();
    humLP = new p5.LowPass(); hum.disconnect(); hum.connect(humLP); humLP.freq(170); humLP.res(1);
    wash = new p5.Noise('pink'); wash.amp(0); wash.start();
    washBP = new p5.BandPass(); wash.disconnect(); wash.connect(washBP); washBP.freq(650); washBP.res(.8);
    rain = new p5.Noise('white'); rain.amp(0); rain.start();
    rainHP = new p5.HighPass(); rain.disconnect(); rain.connect(rainHP); rainHP.freq(2600);
    rumble = new p5.Noise('brown'); rumble.amp(0); rumble.start();
    rumbleBP = new p5.BandPass(); rumble.disconnect(); rumble.connect(rumbleBP); rumbleBP.freq(130); rumbleBP.res(2);
    rumbleEnv = new p5.Envelope();
    for (const f of [55, 82.5]) { const o = new p5.Oscillator(f, 'sine'); o.amp(0); o.start(); drone.push(o); }
    ready = true;
  }

  function play(pool, freq, o) {
    const v = pool === lp ? lp[li++ % lp.length] : clear[ci++ % clear.length];
    v.o.setType(o.type || 'sine'); v.o.freq(freq); v.o.pan(o.pan || 0);
    if (o.to) v.o.freq(o.to, o.glide || .1, (o.at || 0) + (o.gat || 0));
    v.env.setADSR(o.a ?? .01, o.d ?? .2, o.s ?? 0, o.r ?? .4);
    v.env.setRange(o.vol, 0);
    v.env.play(v.o, o.at || 0, o.hold || 0);
  }
  const later = (ms, fn) => setTimeout(() => { if (on && ready) fn(); }, ms);

  function horn(key, lvl) {
    const pan = rnd(-.8, .8), far = rnd(.45, 1);
    if (key === 'mumbai') {
      if (Math.random() < .35) {                                   // an auto: beep-beep
        const f = Math.random() < .5 ? 660 : 740;
        for (let i = 0; i < 2; i++) play(lp, f, { type: 'square', vol: .012 * far, a: .005, d: .05, s: .8, r: .05, hold: .07, at: i * .16, pan });
      } else {
        const f = [370, 415, 466][Math.random() * 3 | 0], hold = rnd(.12, .45), twice = Math.random() < .4;
        for (let i = 0; i < (twice ? 2 : 1); i++) {
          play(lp, f, { type: 'sawtooth', vol: .014 * far, a: .01, d: .05, s: .8, r: .08, hold, at: i * (hold + .12), pan });
          play(lp, f * 1.26, { type: 'sawtooth', vol: .011 * far, a: .01, d: .05, s: .8, r: .08, hold, at: i * (hold + .12), pan });
        }
      }
    } else if (key === 'nyc') {
      const f = [311, 349, 392][Math.random() * 3 | 0], hold = Math.random() < .3 ? rnd(.6, 1.2) : rnd(.15, .4);
      play(lp, f, { type: 'sawtooth', vol: .015 * far, a: .01, d: .05, s: .8, r: .1, hold, pan });
      play(lp, f * 1.19, { type: 'sawtooth', vol: .012 * far, a: .01, d: .05, s: .8, r: .1, hold, pan });
    } else if (key === 'tokyo') {
      play(lp, 440, { type: 'square', vol: .007 * far, a: .005, d: .05, s: .8, r: .05, hold: .08, pan });
    } else {
      const f = Math.random() < .5 ? 415 : 440;
      play(lp, f, { type: 'sawtooth', vol: .01 * far, a: .01, d: .05, s: .8, r: .06, hold: rnd(.1, .22), pan });
      play(lp, f * 1.33, { type: 'sawtooth', vol: .008 * far, a: .01, d: .05, s: .8, r: .06, hold: rnd(.1, .22), pan });
    }
  }
  function swell(freq, a, s, r, level) {
    rumbleBP.freq(freq);
    rumbleEnv.setADSR(a, .5, .8, r); rumbleEnv.setRange(level, 0); rumbleEnv.play(rumble, 0, s);
  }
  function bell(h) {
    const n = Math.min(((h % 12) + 12) % 12 || 12, 8), base = 196;
    for (let i = 0; i < n; i++) later(i * 2300, () => {
      [[.5, .05], [1, .06], [1.19, .035], [1.5, .03], [2, .025], [2.66, .015]].forEach(([m, v]) =>
        play(clear, base * m, { vol: v, a: .004, d: 1.2, s: .15, r: 3.2, hold: .3, pan: .3 }));
    });
  }

  function handle(e) {
    const key = C.cityKey, pan = panOf(e.x ?? C.W / 2);
    switch (e.t) {
      case 'train':
        swell(140, 1.4, 2.8, 2.5, .22 * (e.k || 1));
        for (let i = 0; i < 8; i++) play(lp, 82, { type: 'triangle', vol: .03 * (e.k || 1), a: .003, d: .05, r: .08, at: .8 + i * .34 + (i % 2) * .1, pan: pan * .6 });
        break;
      case 'walk': case 'chirp':
        play(clear, 2700, { vol: .012, a: .004, d: .06, r: .05, to: 2100, glide: .06 });
        play(clear, 2700, { vol: .01, a: .004, d: .06, r: .05, to: 2100, glide: .06, at: .18 });
        break;
      case 'hour': if (key === 'paris') bell(e.h); break;
      case 'sparkle':
        for (let i = 0; i < 16; i++) later(rnd(0, 5000), () => play(clear, [1318, 1568, 1760, 2093, 2349][Math.random() * 5 | 0], { vol: .012, a: .003, d: .2, r: 1.4, pan: rnd(-.4, .6) }));
        break;
      case 'boat':
        play(lp, 98, { type: 'sawtooth', vol: .035, a: .25, d: .3, s: .8, r: 1.2, hold: 1.3, pan });
        play(lp, 147, { type: 'sawtooth', vol: .02, a: .25, d: .3, s: .8, r: 1.2, hold: 1.3, pan });
        break;
      case 'plane': swell(90, 4, 5, 5, .09); break;
    }
  }

  return {
    get on() { return on; },
    init(p) {
      p5i = p;
      document.addEventListener('visibilitychange', () => { if (ready) p5i.outputVolume(on && !document.hidden ? vol : 0, .3); });
    },
    async toggle() {
      if (!on) {
        await p5i.userStartAudio();
        if (!ready) build();
        on = true; p5i.outputVolume(vol, .3);
      } else {
        on = false; p5i.outputVolume(0, .4);
      }
      return on;
    },
    update(paused) {
      const now = performance.now(), dt = Math.min(.1, (now - (last || now)) / 1000); last = now;
      if (!on || !ready || !C.city) { C.events.length = 0; return; }
      const key = C.cityKey, n = nightOf(C.hour), lvl = TRAFFIC(n) * C.city.traffic, q = paused ? 0 : 1;
      hum.amp(q * (.05 + .07 * lvl), 1);
      wash.amp(q * (.012 + .03 * lvl) * (.6 + .4 * Math.sin(C.T * .31 + 3 * Math.sin(C.T * .13))), .5);
      rain.amp(q * (C.haze ? (key === 'mumbai' ? .05 : .02) : 0), 1.5);
      drone[0].amp(q * .012, 1); drone[1].amp(q * .006, 1);
      if (!paused) {
        const busy = Math.max(.15, lvl);
        if ((due.horn -= dt) < 0) {
          horn(key, lvl);
          due.horn = { mumbai: rnd(.5, 2.4), nyc: rnd(1.4, 4.5), tokyo: rnd(9, 22), paris: rnd(5, 12) }[key] / busy;
        }
        if (key === 'nyc' && (due.siren -= dt) < 0) {
          due.siren = rnd(30, 70);
          const pan = rnd(-.7, .7);
          play(lp, 720, { type: 'triangle', vol: .012, a: 1.2, d: .5, s: .9, r: 2.5, hold: 5, pan });
          const v = lp[(li - 1) % lp.length].o;
          for (let i = 0; i < 4; i++) { v.freq(1250, .7, i * 1.6); v.freq(720, .7, i * 1.6 + .8); }
        }
        if (key === 'mumbai' && (due.local -= dt) < 0) {
          due.local = rnd(35, 80);
          play(lp, 311, { type: 'sawtooth', vol: .012, a: .15, d: .3, s: .8, r: .8, hold: 1.4, pan: -.6 });
          play(lp, 370, { type: 'sawtooth', vol: .01, a: .15, d: .3, s: .8, r: .8, hold: 1.4, pan: -.6 });
        }
        if (key === 'paris' && (due.scooter -= dt) < 0) {
          due.scooter = rnd(10, 25) / busy;
          const pan = rnd(-.8, .8);
          play(lp, 140, { type: 'sawtooth', vol: .008, a: .5, d: .3, s: .8, r: .8, hold: 1, to: 185, glide: 1.2, pan });
        }
        let k = 0;
        for (const e of C.events) { if (k++ > 6) break; handle(e); }
      }
      C.events.length = 0;
    }
  };
})();
