'use strict';
/* =====================================================================
   NIGHT CITIES — p5 sketch: the render loop and the interface
   ===================================================================== */

const RENDER_MAX = 1280;            // cap internal width; CSS scales the canvas to the window
const ORDER = ['mumbai', 'tokyo', 'nyc', 'paris'];
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const applyMotion = () => { C.reduced = reduceMQ.matches; C.motion = C.reduced ? .5 : 1; };
applyMotion(); reduceMQ.addEventListener?.('change', applyMotion);

function resize(p) {
  const dpr = Math.min(1.5, devicePixelRatio || 1), k = Math.min(dpr, RENDER_MAX / innerWidth, 860 / innerHeight);
  C.W = Math.max(64, Math.round(innerWidth * k)); C.H = Math.max(64, Math.round(innerHeight * k));
  C.S = clamp(Math.min(C.W, C.H * 1.5) / 1200, .38, 1.2);
  p.resizeCanvas(C.W, C.H, true);
  p.background(0); p.loadPixels(); C.P = p.pixels;
  buildCity(C.cityKey);
  C.P.set(C.L);
}

function setCity(key) {
  if (key === C.cityKey && C.city) return;
  C.cityKey = key; buildCity(key); C.trans = 1;
  UI.cityChanged(true);
}
function setHaze(on) { C.haze = on; buildCity(C.cityKey); C.trans = 1; UI.cityChanged(false); }

/* ============================== p5 ================================= */
new p5(p => {
  p.setup = () => {
    p.pixelDensity(1);
    const c = p.createCanvas(4, 4); c.parent('stage');
    c.elt.setAttribute('aria-hidden', 'true');
    resize(p);
    Sound.init(p);
    UI.init(p);
  };

  p.draw = () => {
    const fdt = Math.min(1 / 20, (p.deltaTime || 16.7) / 1000);
    C.fps += (1 / Math.max(fdt, 1e-3) - C.fps) * .05;
    C.frame++;
    if (!C.paused) {
      C.T += fdt;
      C.hour = (C.hour + fdt * C.rate) % 24;
      if (nightOf(C.hour) > 12.75) jumpTo(18.5);           // dawn has come: start the next night
      stepCity(fdt);
      if (C.frame % 15 === 0) skyUpdate();
      let F = C.city.F, Q = .62;
      if (C.trans > 0) { F = 244; Q = .06; C.trans = Math.max(0, C.trans - fdt / 1.4); }
      fadeToward(F);
      drawCity();
      reflect(Q);
      drawAfter();
      p.updatePixels();
    }
    Sound.update(C.paused);
    UI.frame();
  };

  let rt;
  p.windowResized = () => { clearTimeout(rt); rt = setTimeout(() => resize(p), 180); };
});

/* =============================== UI ================================= */
const clock = h => { const m = Math.floor(((h % 24) + 24) % 24 * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

const UI = (() => {
  const $ = s => document.querySelector(s);
  let readout, caption, stage, announce, cityBtns;

  function togglePause() {
    C.paused = !C.paused;
    const b = $('#pause'); b.textContent = C.paused ? 'Resume' : 'Pause'; b.setAttribute('aria-pressed', C.paused);
  }
  async function toggleSound() {
    const on = await Sound.toggle(), b = $('#sound');
    b.setAttribute('aria-pressed', on); b.textContent = on ? 'Sound on' : 'Sound';
  }
  function toggleHaze() {
    setHaze(!C.haze);
    const b = $('#haze'); b.setAttribute('aria-pressed', C.haze);
  }
  function scrub(d) {
    const n = clamp(nightOf(C.hour) + d, .25, 12.7);
    jumpTo(18 + n);
    announce.textContent = clock(C.hour);
  }

  return {
    init() {
      readout = $('#readout'); caption = $('#caption'); stage = $('#stage'); announce = $('#announce');
      cityBtns = [...document.querySelectorAll('.cities button')];
      cityBtns.forEach(b => b.addEventListener('click', () => setCity(b.dataset.city)));
      $('#pause').addEventListener('click', togglePause);
      $('#sound').addEventListener('click', toggleSound);
      $('#haze').addEventListener('click', toggleHaze);

      // the interface steps back after a quiet spell; only a click, tap or key brings it back.
      // controls keep their pointer events while faded, so a first tap on one both wakes and presses it.
      const IDLE_MS = 5000;
      let idleTimer = 0;
      const goIdle = () => {
        const a = document.activeElement;
        if (a && a !== document.body && a.matches(':focus-visible')) { idleTimer = setTimeout(goIdle, IDLE_MS); return; }
        document.body.classList.add('idle');
      };
      const wake = () => {
        document.body.classList.remove('idle');
        clearTimeout(idleTimer); idleTimer = setTimeout(goIdle, IDLE_MS);
      };
      ['pointerdown', 'keydown'].forEach(t => addEventListener(t, wake, { passive: true, capture: true }));
      wake();

      addEventListener('keydown', e => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const k = e.key.toLowerCase(), onButton = e.target.tagName === 'BUTTON';
        if (k >= '1' && k <= '4') setCity(ORDER[+k - 1]);
        else if (k === ' ' && !onButton) { e.preventDefault(); togglePause(); }
        else if (k === 'm') toggleSound();
        else if (k === 'h') toggleHaze();
        else if (k === 'arrowleft') { e.preventDefault(); scrub(e.shiftKey ? -2 : -.5); }
        else if (k === 'arrowright') { e.preventDefault(); scrub(e.shiftKey ? 2 : .5); }
      });
      this.cityChanged(false);
    },
    cityChanged(say) {
      const def = Cities[C.cityKey];
      cityBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.city === C.cityKey));
      caption.textContent = def.caption;
      stage.setAttribute('aria-label', def.label);
      if (say) announce.textContent = `${def.name}, ${clock(C.hour)}`;
    },
    frame() {
      if (C.frame % 20 !== 0) return;
      const c = C.city, pct = Math.round(100 * c.nlit / Math.max(1, c.windows.length));
      readout.textContent = `${c.def.name} ${clock(C.hour)} · ${pct}% of windows lit · ${c.ncars} vehicles`;
      document.body.dataset.fps = C.fps.toFixed(0);
    }
  };
})();
