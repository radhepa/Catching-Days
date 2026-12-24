/* journal-sketch.js · Catching Days Journal · draw on a page
   A small sketchbook for the moments words don't cover: a doodle, a map of
   where you sat, the shape of the day. Pen pressure where the device has it,
   smooth strokes, a few inks, an eraser and undo. "Add to page" saves it with
   the page's photos, so it syncs, shows in Entries and prints in the year book. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { icon } = A;
  const INKS = ['#1f2e2c', '#2f7a74', '#d4672f', '#4f86b3', '#b54f6b', '#c99a2e'];
  const SIZES = [2, 4, 9];

  function open() {
    const st = { ink: INKS[0], size: SIZES[1], erase: false, strokes: [], cur: null };
    A.sheet(`<div class="sk">
      <div class="sk-head"><h2>Sketch</h2><span class="grow"></span>
        <button class="icon-btn" id="sk-undo" title="Undo (Ctrl+Z)" aria-label="Undo">${icon('left')}</button>
        <button class="btn ghost" id="sk-clear">Clear</button></div>
      <canvas class="sk-cv" id="sk-cv" aria-label="Drawing area"></canvas>
      <div class="sk-tools">
        <div class="sk-inks">${INKS.map((c, i) => `<button class="sk-ink ${i ? '' : 'on'}" data-ink="${c}" style="--c:${c}" aria-label="Ink ${i + 1}"></button>`).join('')}
          <button class="sk-ink sk-eraser" data-erase="1" title="Eraser" aria-label="Eraser"></button></div>
        <div class="sk-sizes">${SIZES.map((s, i) => `<button class="sk-size ${i === 1 ? 'on' : ''}" data-size="${s}" aria-label="Pen size ${i + 1}"><i style="width:${s + 4}px;height:${s + 4}px"></i></button>`).join('')}</div>
        <span class="grow"></span>
        <button class="btn ghost" id="sk-cancel">Cancel</button>
        <button class="btn primary" id="sk-add">Add to page</button>
      </div></div>`, box => {
      box.parentNode.classList.add('sk-sheet');
      const cv = box.querySelector('#sk-cv'), g = cv.getContext('2d');
      const fit = () => {
        const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); redraw();
      };
      const bg = () => getComputedStyle(document.documentElement).getPropertyValue('--page').trim() || '#fbf8f2';
      function line(s, from) {
        g.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
        g.strokeStyle = s.ink; g.lineCap = 'round'; g.lineJoin = 'round';
        const p = s.pts;
        for (let i = Math.max(1, from || 1); i < p.length; i++) {
          const a = p[i - 1], b = p[i], m0 = i > 1 ? mid(p[i - 2], a) : a, m1 = mid(a, b);
          g.lineWidth = s.size * (0.55 + 0.9 * (b.p || 0.5)) * (s.erase ? 3 : 1);
          g.beginPath(); g.moveTo(m0.x, m0.y); g.quadraticCurveTo(a.x, a.y, m1.x, m1.y); g.stroke();
        }
        if (p.length === 1) { g.fillStyle = s.ink; g.beginPath(); g.arc(p[0].x, p[0].y, s.size * 0.6, 0, 7); g.fill(); }
        g.globalCompositeOperation = 'source-over';
      }
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      function redraw() { const r = cv.getBoundingClientRect(); g.clearRect(0, 0, r.width, r.height); st.strokes.forEach(s => line(s)); }
      const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5 }; };
      cv.addEventListener('pointerdown', e => {
        e.preventDefault(); cv.setPointerCapture(e.pointerId);
        st.cur = { ink: st.ink, size: st.size, erase: st.erase, pts: [pt(e)] }; st.strokes.push(st.cur); line(st.cur);
      });
      cv.addEventListener('pointermove', e => {
        if (!st.cur) return;
        (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).forEach(x => st.cur.pts.push(pt(x)));
        line(st.cur, st.cur.pts.length - 3);
      });
      const end = () => { st.cur = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      const undo = () => { st.strokes.pop(); redraw(); };
      box.querySelector('#sk-undo').onclick = undo;
      box.querySelector('#sk-clear').onclick = () => { if (!st.strokes.length || confirm('Clear the whole sketch?')) { st.strokes = []; redraw(); } };
      box.querySelector('.sk-inks').onclick = ev => {
        const b = ev.target.closest('button'); if (!b) return;
        st.erase = !!b.dataset.erase; if (b.dataset.ink) st.ink = b.dataset.ink;
        box.querySelectorAll('.sk-ink').forEach(x => x.classList.toggle('on', x === b));
      };
      box.querySelector('.sk-sizes').onclick = ev => {
        const b = ev.target.closest('[data-size]'); if (!b) return;
        st.size = +b.dataset.size; box.querySelectorAll('.sk-size').forEach(x => x.classList.toggle('on', x === b));
      };
      A.guardSheet(() => !st.strokes.length || confirm('Leave without adding the sketch?'));
      box.querySelector('#sk-cancel').onclick = A.askClose;
      box.querySelector('#sk-add').onclick = () => {
        if (!st.strokes.length) { A.toast('Draw something first'); return; }
        /* flatten onto the page colour so it reads in any look */
        const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height;
        const og = o.getContext('2d'); og.fillStyle = bg(); og.fillRect(0, 0, o.width, o.height); og.drawImage(cv, 0, 0);
        const src = o.toDataURL('image/png');
        const p = A.page();
        A.edit('photos', (p.photos || []).concat(src));
        A.closeSheet(); A.render(); A.toast('Sketch added to the page');
      };
      box.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); } });
      requestAnimationFrame(fit);
    });
  }

  A.hooks.tools.push(() => `<button class="chip" id="w-sketch" title="Draw on this page">${icon('pen')}Sketch</button>`);
  A.hooks.bindWrite.push(() => { const b = document.getElementById('w-sketch'); if (b) b.onclick = open; });
  A.sketch = { open };
})();
