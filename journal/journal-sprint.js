/* journal-sprint.js · Catching Days Journal · writing sprints
   Free-writing against a clock: pick five, ten, fifteen or twenty-five
   minutes and keep the pen moving until it runs out. A small timer floats in
   the corner (it stays put in focus mode and while the menus fade), the last
   minute turns warm, and the end is a soft chime and your count. Sprints are
   remembered in the journal's synced settings, so your best ones travel. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural } = A;
  const LENGTHS = [5, 10, 15, 25];

  const cfg = () => Object.assign({ min: 10, focus: true }, A.ST.prefs().sprint || {});
  const setCfg = c => A.ST.setPrefs({ sprint: Object.assign(cfg(), c) });
  const J = () => { const d = A.db(); d.journalApp = d.journalApp || {}; return d.journalApp; };
  const history = () => (Array.isArray(J().sprints) ? J().sprints : []);
  const key = () => { const p = A.page(); return p ? (p.id || 'draft') + ':' + p.date : ''; };
  const words = () => C.entryWords(A.page() || {});

  let run = null; /* {ms, start, acc, paused, key, w0, min, t} */
  const left = () => (run ? Math.max(0, run.ms - (run.acc + (run.paused ? 0 : Date.now() - run.start))) : 0);
  const fmt = ms => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  function setup() {
    const c = cfg(), h = history(), best = n => h.filter(x => x.min === n).reduce((a, x) => Math.max(a, x.words), 0);
    A.sheet(`<h2>Writing sprint</h2>
      <p class="sub">Write without stopping until the time is up. Don't fix, don't reread, don't wait for the right word: keep the pen moving.</p>
      <div class="seg sp-len" id="sp-len">${LENGTHS.map(n => `<button data-n="${n}" class="${c.min === n ? 'on' : ''}">${n} min</button>`).join('')}</div>
      <p class="sp-best count" id="sp-best"></p>
      <div class="toggle" id="sp-focus" role="switch" aria-checked="${c.focus}" tabindex="0"><div><b>Focus mode while it runs</b><span>Only the words and the timer.</span></div><span class="switch ${c.focus ? 'on' : ''}"></span></div>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="sp-no">Not now</button><button class="btn primary" id="sp-go">${icon('timer')}Start</button></div>`, box => {
      const bestLine = () => { const b = best(cfg().min); box.querySelector('#sp-best').textContent = b ? `Your best ${cfg().min}-minute sprint: ${plural(b, 'word')}.` : h.length ? `First ${cfg().min}-minute sprint.` : 'Your first sprint. Most people write more than they expect.'; };
      bestLine();
      box.querySelector('#sp-len').onclick = ev => { const b = ev.target.closest('[data-n]'); if (!b) return; setCfg({ min: +b.dataset.n }); box.querySelectorAll('#sp-len button').forEach(x => x.classList.toggle('on', x === b)); bestLine(); };
      box.querySelector('#sp-focus').onclick = () => { setCfg({ focus: !cfg().focus }); const t = box.querySelector('#sp-focus'); t.setAttribute('aria-checked', cfg().focus); t.querySelector('.switch').classList.toggle('on', cfg().focus); };
      box.querySelector('#sp-no').onclick = A.closeSheet;
      box.querySelector('#sp-go').onclick = () => { A.closeSheet(); start(cfg().min); };
    });
  }

  function start(min) {
    stop(true);
    if (S.reading) { S.reading = false; A.render(); }
    run = { ms: min * 60e3, start: Date.now(), acc: 0, paused: false, key: key(), w0: words(), min };
    if (cfg().focus && !S.focus && $('w-focus')) $('w-focus').click();
    pill();
    run.t = setInterval(tick, 250);
    A.focusEnd();
    tick();
  }
  function pill() {
    let el = $('sprint');
    if (!el) {
      el = document.createElement('button');
      el.id = 'sprint'; el.className = 'sprint';
      el.title = 'Writing sprint: tap to pause or end';
      el.innerHTML = `<svg class="sp-ring" viewBox="0 0 36 36"><circle class="tr" cx="18" cy="18" r="15"/><circle class="fi" cx="18" cy="18" r="15"/></svg><b></b><span></span>`;
      el.onclick = menu;
      document.body.appendChild(el);
    }
    return el;
  }
  function tick() {
    if (!run) return;
    if (S.view !== 'write' || key() !== run.key) {
      /* a new page ID once the draft saves is the same page */
      const p = A.page(); if (!(S.view === 'write' && p && run.key.indexOf('draft:') === 0 && p.date === run.key.slice(6) && p.id)) { finish(true); return; }
      run.key = key();
    }
    const l = left(), el = pill(), L = 2 * Math.PI * 15, w = Math.max(0, words() - run.w0);
    el.querySelector('b').textContent = fmt(l);
    el.querySelector('span').textContent = '+' + plural(w, 'word');
    el.querySelector('.fi').style.strokeDasharray = L;
    el.querySelector('.fi').style.strokeDashoffset = L * (1 - l / run.ms);
    el.classList.toggle('last', l <= 60e3);
    el.classList.toggle('paused', run.paused);
    if (l <= 0) finish(false);
  }
  function menu() {
    if (!run) return;
    A.sheet(`<h2>${run.paused ? 'Paused' : fmt(left()) + ' to go'}</h2><p class="sub">${plural(Math.max(0, words() - run.w0), 'word')} so far.</p>
      <div class="menu-list"><button data-a="pause">${icon(run.paused ? 'play' : 'pause')}${run.paused ? 'Keep going' : 'Pause'}</button>
        <button data-a="end">${icon('timer')}End it here</button>
        <button data-a="drop" class="danger">${icon('x')}Stop without counting it</button></div>`, box => {
      box.onclick = ev => {
        const b = ev.target.closest('[data-a]'); if (!b) return;
        A.closeSheet();
        if (b.dataset.a === 'pause') { pause(!run.paused); A.focusEnd(); }
        else if (b.dataset.a === 'end') finish(false, true);
        else { stop(true); A.toast('Sprint stopped'); }
      };
    });
  }
  function pause(on) {
    if (!run || run.paused === on) return;
    if (on) { run.acc += Date.now() - run.start; run.paused = true; }
    else { run.start = Date.now(); run.paused = false; }
    tick();
  }
  function stop() {
    if (!run) return;
    clearInterval(run.t); run = null;
    const el = $('sprint'); if (el) el.remove();
  }
  function finish(cut, early) {
    if (!run) return;
    const r = run, spent = r.ms - left(), w = Math.max(0, words() - r.w0), mins = Math.max(1, Math.round(spent / 60e3));
    stop();
    if (cut) { if (w) A.toast(`Sprint ended: ${plural(w, 'word')}`); return; }
    const h = history(), full = !early, prevBest = h.filter(x => x.min === r.min && x.full).reduce((a, x) => Math.max(a, x.words), 0);
    if (w) {
      J().sprints = h.concat({ at: Date.now(), date: A.today(), min: r.min, mins, words: w, full }).slice(-200);
      A.ST.save();
    }
    chime();
    const pg = $('pg'); if (pg && w) { const rc = pg.getBoundingClientRect(); A.bloom(rc.left + rc.width / 2, Math.min(innerHeight - 80, rc.top + 140)); }
    const best = full && w > prevBest && prevBest > 0, first = full && !prevBest && w > 0;
    const pace = w && spent > 30e3 ? Math.round(w / (spent / 60e3)) : 0;
    const week = history().filter(x => x.date >= C.weekStart(A.today())).length;
    setTimeout(() => A.sheet(`<div class="sp-done"><span class="eyebrow">${early ? 'Sprint ended' : 'Time'}</span>
      <h2><b>${w.toLocaleString()}</b> ${w === 1 ? 'word' : 'words'} in ${plural(mins, 'minute')}</h2>
      <p class="sub">${best ? `That's your best ${r.min}-minute sprint yet (it was ${plural(prevBest, 'word')}).` : first ? `Your first full ${r.min}-minute sprint.` : w ? 'Words on the page, which is the whole point.' : 'Nothing written this time. Some sprints are for thinking.'}
        ${pace ? ` About ${pace} words a minute.` : ''}${week > 1 ? ` ${plural(week, 'sprint')} this week.` : ''}</p>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="sp-again">${icon('timer')}Another ${r.min} minutes</button><button class="btn primary" id="sp-ok">Keep writing</button></div></div>`, box => {
      box.querySelector('#sp-again').onclick = () => { A.closeSheet(); start(r.min); };
      box.querySelector('#sp-ok').onclick = () => { A.closeSheet(); A.focusEnd(); };
    }), 350);
  }
  /* two soft notes, a fifth apart */
  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = new AC(), t = ac.currentTime;
      [[659.3, 0], [987.8, 0.18]].forEach(([f, d]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.13, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 1.6);
        o.connect(g).connect(ac.destination); o.start(t + d); o.stop(t + d + 1.7);
      });
      setTimeout(() => ac.close(), 2200);
    } catch (e) {}
  }

  A.hooks.tools.push(() => `<button class="chip" id="w-sprint" title="Write against the clock">${icon('timer')}Sprint</button>`);
  A.hooks.bindWrite.push(() => { const b = $('w-sprint'); if (b) b.onclick = () => (run ? menu() : setup()); });
  A.sprint = { start, stop, finish, running: () => !!run, left, history };
})();
