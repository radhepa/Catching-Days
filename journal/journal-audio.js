/* journal-audio.js · Catching Days Journal · voice memos
   Record a few minutes of your own voice on a page and play it back later:
   the laugh in a story, the way a day sounded. Memos live on the page itself
   (entry.audio = [{id, src, dur, peaks, mime, at}]), so they sync and travel
   with it. They're compressed speech, about 250 KB a minute, and capped at
   three minutes each to keep the journal light.

   `peaks` is the memo's shape as 48 digits (0–9), drawn as the bars you see. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { S, $, esc, icon } = A;
  const MAX = 180, BARS = 48;
  const can = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

  const fmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  /* a recording belongs to the page it was started on, also once that page is saved or you've moved on */
  const pageId = r => r.page.id || r.page.savedAs;
  const here = r => S.view === 'write' && (S.entryId ? S.entryId === pageId(r) : S.draft === r.page);

  /* ── recording ── */
  let rec = null; /* {mr, stream, ctx, an, chunks, levels, t0, page, timer, cancelled} */
  function mime() {
    const want = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
    return want.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  }
  async function start() {
    if (rec) return;
    if (!can()) { A.toast('This browser can\'t record audio'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { A.toast(e && e.name === 'NotAllowedError' ? 'Microphone access was turned down' : 'No microphone found'); return; }
    const type = mime();
    const mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 32000 }, type ? { mimeType: type } : {}));
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = ctx.createAnalyser(); an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    rec = { mr, stream, ctx, an, chunks: [], levels: [], t0: Date.now(), page: A.page(), type: mr.mimeType || type };
    mr.ondataavailable = e => { if (e.data && e.data.size) rec.chunks.push(e.data); };
    mr.onstop = finish;
    mr.start(1000);
    rec.timer = setInterval(tick, 100);
    paint();
  }
  function level() {
    const a = new Uint8Array(rec.an.fftSize);
    rec.an.getByteTimeDomainData(a);
    let sum = 0; for (let i = 0; i < a.length; i++) { const v = (a[i] - 128) / 128; sum += v * v; }
    return Math.min(1, Math.pow(Math.sqrt(sum / a.length) * 4, 0.6)); /* speech is quiet: lift it so the meter moves */
  }
  function tick() {
    if (!rec) return;
    if (!here(rec)) { stop(false); return; }
    const l = level(); rec.levels.push(l);
    const secs = (Date.now() - rec.t0) / 1000;
    const t = document.getElementById('rec-time'); if (t) t.textContent = fmt(secs);
    const m = document.getElementById('rec-meter');
    if (m) {
      const last = rec.levels.slice(-32);
      m.innerHTML = last.map(v => `<i style="height:${Math.max(8, v * 100)}%"></i>`).join('');
    }
    if (secs >= MAX) { stop(false); A.toast('Three minutes: memo saved'); }
  }
  function stop(cancel) {
    if (!rec) return;
    rec.cancelled = !!cancel;
    clearInterval(rec.timer);
    try { rec.mr.state !== 'inactive' ? rec.mr.stop() : finish(); } catch (e) { finish(); }
  }
  function release(r) {
    r.stream.getTracks().forEach(t => t.stop());
    try { r.ctx.close(); } catch (e) {}
  }
  function peaksOf(levels) {
    if (!levels.length) return '0'.repeat(BARS);
    const max = Math.max(0.05, ...levels);
    let out = '';
    for (let i = 0; i < BARS; i++) {
      const a = Math.floor((i * levels.length) / BARS), b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / BARS));
      const seg = levels.slice(a, b), v = seg.reduce((x, y) => Math.max(x, y), 0) / max;
      out += Math.max(1, Math.min(9, Math.round(v * 9)));
    }
    return out;
  }
  function finish() {
    const r = rec; if (!r) return;
    rec = null;
    release(r);
    const dur = Math.round((Date.now() - r.t0) / 100) / 10;
    if (r.cancelled || !r.chunks.length || dur < 0.8) { paint(); return; }
    const blob = new Blob(r.chunks, { type: r.type || 'audio/webm' });
    const fr = new FileReader();
    fr.onload = () => {
      const memo = { id: A.uid(), src: fr.result, dur, peaks: peaksOf(r.levels), mime: blob.type, at: Date.now() };
      if (here(r)) { A.edit('audio', (A.page().audio || []).concat(memo)); A.updateCount(); paint(); A.toast('Voice memo saved'); return; }
      let e = A.byId(pageId(r));
      if (!e) { e = Object.assign({ sessionId: null, bioEntryId: null, acts: [], createdAt: r.t0 }, r.page, { id: pageId(r) || A.uid() }); delete e.savedAs; A.entries().push(e); }
      e.audio = (e.audio || []).concat(memo); e.editedAt = Date.now();
      A.ST.save(); A.paintRail();
      A.toast('Memo saved on ' + A.shortDate(e.date), { label: 'Open', go() { A.openEntry(e.id, false); } });
    };
    fr.readAsDataURL(blob);
  }

  /* ── playing ── */
  let playing = null; /* {id, el, raf} */
  function stopPlaying() {
    if (!playing) return;
    playing.el.pause(); cancelAnimationFrame(playing.raf);
    const row = document.querySelector(`.memo[data-id="${playing.id}"]`);
    if (row) { row.classList.remove('on'); row.querySelector('.memo-play').innerHTML = icon('play'); }
    playing = null;
  }
  function play(m) {
    if (playing && playing.id === m.id) { stopPlaying(); return; }
    stopPlaying();
    const el = new Audio(m.src), row = document.querySelector(`.memo[data-id="${m.id}"]`);
    playing = { id: m.id, el, raf: 0 };
    row.classList.add('on'); row.querySelector('.memo-play').innerHTML = icon('pause');
    const bars = row.querySelectorAll('.memo-wave i'), time = row.querySelector('.memo-time');
    const step = () => {
      if (!playing || playing.el !== el) return;
      const d = isFinite(el.duration) && el.duration ? el.duration : m.dur, f = Math.min(1, el.currentTime / d);
      bars.forEach((b, i) => b.classList.toggle('p', i / bars.length < f));
      time.textContent = fmt(el.currentTime) + ' / ' + fmt(m.dur);
      playing.raf = requestAnimationFrame(step);
    };
    el.onended = () => { stopPlaying(); bars.forEach(b => b.classList.remove('p')); time.textContent = fmt(m.dur); };
    el.play().then(step).catch(() => { stopPlaying(); A.toast('This memo can\'t play in this browser'); });
  }

  /* ── the page's memos ── */
  function memoHTML(m, reading) {
    const peaks = String(m.peaks || '').padEnd(BARS, '3').slice(0, BARS);
    return `<div class="memo" data-id="${esc(m.id)}">
      <button class="memo-play" aria-label="Play voice memo">${icon('play')}</button>
      <div class="memo-wave" aria-hidden="true">${[...peaks].map(c => `<i style="height:${12 + (+c) * 9.5}%"></i>`).join('')}</div>
      <span class="memo-time">${fmt(m.dur)}</span>
      ${reading ? '' : `<button class="memo-del icon-btn" title="Delete this memo" aria-label="Delete this memo">${icon('x')}</button>`}</div>`;
  }
  function paint() {
    const box = document.getElementById('w-audio'); if (!box) return;
    const p = A.page(); if (!p) return;
    const list = p.audio || [];
    const r = rec && here(rec);
    box.innerHTML = (r ? `<div class="rec-panel" role="status">
        <span class="rec-dot"></span><b>Recording</b><span id="rec-time" class="rec-time">0:00</span>
        <div class="rec-meter" id="rec-meter"></div>
        <span class="grow"></span>
        <button class="btn ghost" id="rec-cancel">Discard</button>
        <button class="btn primary" id="rec-stop">Save memo</button>
      </div>` : '') + list.map(m => memoHTML(m, S.reading)).join('');
    if ($('rec-stop')) $('rec-stop').onclick = () => stop(false);
    if ($('rec-cancel')) $('rec-cancel').onclick = () => stop(true);
    box.onclick = ev => {
      const row = ev.target.closest('.memo'); if (!row) return;
      const m = (A.page().audio || []).find(x => x.id === row.dataset.id); if (!m) return;
      if (ev.target.closest('.memo-del')) {
        if (!confirm('Delete this voice memo? It can\'t be brought back.')) return;
        if (playing && playing.id === m.id) stopPlaying();
        A.edit('audio', (A.page().audio || []).filter(x => x.id !== m.id));
        A.updateCount(); paint();
      } else if (ev.target.closest('.memo-play') || ev.target.closest('.memo-wave')) play(m);
    };
    const chip = document.getElementById('w-rec');
    if (chip) chip.classList.toggle('on', !!r);
  }

  A.hooks.tools.push(() => can() ? `<button class="chip" id="w-rec" title="Record a voice memo (up to 3 minutes)">${icon('rec')}Memo</button>` : '');
  A.hooks.bindWrite.push(() => {
    stopPlaying();
    if (rec && !here(rec)) stop(false);
    const c = document.getElementById('w-rec');
    if (c) c.onclick = () => (rec ? stop(false) : start());
    paint();
  });
  A.audio = { fmt, peaksOf, isRecording: () => !!rec, memoHTML, play };
})();
