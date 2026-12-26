/* journal-ambient.js · Catching Days Journal · something to write to
   A quiet sound under the page: rain (the same live rain as Catching Days'
   focus sessions, from ../rain.js), a fireplace, waves on a shore, or a deep
   steady hum. All made live with Web Audio, so nothing to download, it works
   offline and never loops. The choice and volume stay on this device; a
   browser only lets sound start from a tap, so it never starts on its own. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { $, esc, icon } = A;
  const SOUNDS = [['rain', 'Rain', 'rain'], ['storm', 'Storm', 'storm'], ['fire', 'Fireplace'], ['waves', 'Waves'], ['hum', 'Deep hum']];
  const pref = () => Object.assign({ sound: 'rain', vol: 55 }, A.ST.prefs().ambient || {});
  const setPref = o => A.ST.setPrefs({ ambient: Object.assign(pref(), o) });

  let ac = null, out = null, nodes = [], crackleTimer = null, playing = null;

  function ctx() {
    if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  const gainFor = v => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.6) * 0.9;
  function noise(kind, secs) {
    const c = ctx(), n = c.sampleRate * (secs || 4), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let last = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11; }
        else d[i] = w;
      }
    }
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = Math.random(); return s;
  }
  function track(n) { nodes.push(n); return n; }
  function lfo(rate, depth, param, offset) {
    const c = ctx(), o = track(c.createOscillator()), g = track(c.createGain());
    o.frequency.value = rate; g.gain.value = depth; o.connect(g); g.connect(param); if (offset != null) param.value = offset; o.start();
  }

  /* a fire: a warm low roar, a soft hiss, and crackles at random */
  function fire() {
    const c = ctx();
    const roar = track(noise('brown', 6)), lp = track(c.createBiquadFilter()), rg = track(c.createGain());
    lp.type = 'lowpass'; lp.frequency.value = 420; rg.gain.value = 0.55;
    roar.connect(lp); lp.connect(rg); rg.connect(out); roar.start();
    lfo(0.13, 0.18, rg.gain, 0.55);
    const hiss = track(noise('pink', 5)), hp = track(c.createBiquadFilter()), hg = track(c.createGain());
    hp.type = 'highpass'; hp.frequency.value = 2500; hg.gain.value = 0.05;
    hiss.connect(hp); hp.connect(hg); hg.connect(out); hiss.start();
    const crackle = () => {
      if (playing !== 'fire') return;
      const n = 1 + Math.floor(Math.random() * (Math.random() < 0.2 ? 6 : 2));
      for (let i = 0; i < n; i++) pop(c.currentTime + i * (0.015 + Math.random() * 0.05), 0.12 + Math.random() * 0.4);
      crackleTimer = setTimeout(crackle, 60 + Math.random() * (Math.random() < 0.3 ? 900 : 260));
    };
    crackle();
  }
  function pop(t, amp) {
    const c = ac, len = Math.floor(c.sampleRate * (0.004 + Math.random() * 0.012)), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null;
    s.buffer = b; bp.type = 'bandpass'; bp.frequency.value = 1200 + Math.random() * 3800; bp.Q.value = 0.9; g.gain.value = amp;
    s.connect(bp); bp.connect(g);
    if (pan) { pan.pan.value = Math.random() * 1.2 - 0.6; g.connect(pan); pan.connect(out); } else g.connect(out);
    s.start(t);
  }
  /* waves: surf that swells and draws back every eight seconds or so, brighter as it breaks */
  function waves() {
    const c = ctx();
    [[0, 0.118], [1, 0.091]].forEach(([side, rate]) => {
      const src = track(noise('pink', 7)), lp = track(c.createBiquadFilter()), g = track(c.createGain());
      lp.type = 'lowpass'; lp.Q.value = 0.4;
      src.connect(lp); lp.connect(g);
      if (c.createStereoPanner) { const p = track(c.createStereoPanner()); p.pan.value = side ? 0.45 : -0.45; g.connect(p); p.connect(out); } else g.connect(out);
      lfo(rate, 0.32, g.gain, 0.4);
      lfo(rate, 700, lp.frequency, 1100);
      src.start();
    });
    const bed = track(noise('brown', 5)), bg = track(c.createGain()); bg.gain.value = 0.25; bed.connect(bg); bg.connect(out); bed.start();
  }
  /* a deep, even hum that covers the room's small noises */
  function hum() {
    const c = ctx(), src = track(noise('brown', 6)), lp = track(c.createBiquadFilter()), g = track(c.createGain());
    lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.value = 0.7;
    src.connect(lp); lp.connect(g); g.connect(out); src.start();
  }

  function stopAll() {
    clearTimeout(crackleTimer); crackleTimer = null;
    nodes.forEach(n => { try { n.stop && n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} });
    nodes = [];
    if (ac) { ac.close().catch(() => {}); ac = out = null; }
    if (window.Rain) window.Rain.set({ on: false });
  }
  function play(k) {
    const p = pref();
    stopAll();
    playing = k || null;
    if (!k) { paintBtn(); return; }
    const s = SOUNDS.find(x => x[0] === k);
    if (s && s[2]) {
      if (window.Rain) window.Rain.set({ on: true, level: s[2], vol: p.vol, visible: false, motion: false });
    } else {
      ctx(); out.gain.cancelScheduledValues(ac.currentTime);
      out.gain.setValueAtTime(0, ac.currentTime); out.gain.linearRampToValueAtTime(gainFor(p.vol), ac.currentTime + 1.2);
      ({ fire, waves, hum })[k]();
    }
    setPref({ sound: k });
    paintBtn();
  }
  function setVol(v) {
    setPref({ vol: v });
    if (!playing) return;
    if (window.Rain && SOUNDS.find(x => x[0] === playing)[2]) window.Rain.set({ vol: v });
    else if (out) out.gain.setTargetAtTime(gainFor(v), ac.currentTime, 0.1);
  }

  function paintBtn() {
    const b = $('w-sound'); if (!b) return;
    b.classList.toggle('on', !!playing);
    b.title = playing ? 'Sound: ' + SOUNDS.find(x => x[0] === playing)[1] : 'A sound to write to';
  }
  function menu() {
    const p = pref();
    A.sheet(`<h2>Something to write to</h2><p class="sub">Made live on this device, so it never loops. It keeps going in focus mode.</p>
      <div class="amb-grid">${SOUNDS.map(([k, n]) => `<button class="amb ${playing === k ? 'on' : ''}" data-k="${k}"><span class="amb-ic amb-${k}"></span>${esc(n)}</button>`).join('')}</div>
      <label class="amb-vol"><span>Volume</span><input type="range" min="5" max="100" value="${p.vol}" id="amb-vol"></label>
      <div class="row" style="justify-content:flex-end">${playing ? '<button class="btn ghost" id="amb-off">Turn off</button>' : ''}<button class="btn soft" id="amb-done">Done</button></div>`, box => {
      box.querySelector('.amb-grid').onclick = ev => {
        const t = ev.target.closest('[data-k]'); if (!t) return;
        play(playing === t.dataset.k ? null : t.dataset.k);
        box.querySelectorAll('.amb').forEach(x => x.classList.toggle('on', x.dataset.k === playing));
      };
      box.querySelector('#amb-vol').oninput = ev => setVol(+ev.target.value);
      if (box.querySelector('#amb-off')) box.querySelector('#amb-off').onclick = () => { play(null); A.closeSheet(); };
      box.querySelector('#amb-done').onclick = A.closeSheet;
    });
  }

  A.hooks.bindWrite.push(() => {
    if ($('w-sound') || !$('w-focus')) { paintBtn(); return; }
    const b = document.createElement('button');
    b.className = 'icon-btn'; b.id = 'w-sound'; b.innerHTML = icon('sound');
    b.onclick = menu;
    $('w-focus').before(b);
    paintBtn();
  });
  A.ambient = { play, stop: () => play(null), playing: () => playing, menu };
})();
