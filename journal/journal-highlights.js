/* journal-highlights.js · Catching Days Journal · lines you kept
   Select a line in any page (writing or reading) and "Keep this line" saves
   it, like underlining in a paper journal. Kept lines are marked when you
   read the page again, gather in Entries → Highlights with one chosen for
   the day, and now and then come back on an empty writing page.
   They sync with the rest of the journal (db.journalHighlights). */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural } = A;

  const list = () => { const d = A.db(); if (!Array.isArray(d.journalHighlights)) d.journalHighlights = []; return d.journalHighlights; };
  const all = () => (Array.isArray(A.db().journalHighlights) ? A.db().journalHighlights : []);
  const ofEntry = id => all().filter(h => h.entryId === id);

  /* ── catching a selection ── */
  let btn = null, pending = null, lastPt = null;
  function button() {
    if (btn) return btn;
    btn = document.createElement('button');
    btn.className = 'hl-keep'; btn.id = 'hl-keep'; btn.type = 'button';
    btn.innerHTML = `${icon('star')}<span>Keep this line</span>`;
    btn.addEventListener('pointerdown', e => e.preventDefault()); /* keep the selection */
    btn.onclick = keep;
    document.body.appendChild(btn);
    return btn;
  }
  function hide() { if (btn) btn.classList.remove('show'); pending = null; }
  function selected() {
    if (S.view !== 'write') return null;
    const ta = $('w-body');
    if (ta && document.activeElement === ta && ta.selectionEnd > ta.selectionStart) {
      return { text: ta.value.slice(ta.selectionStart, ta.selectionEnd), rect: null };
    }
    const rb = $('w-read-body'), sel = window.getSelection && window.getSelection();
    if (rb && sel && sel.rangeCount && !sel.isCollapsed && rb.contains(sel.anchorNode) && rb.contains(sel.focusNode)) {
      const r = sel.getRangeAt(0);
      return { text: sel.toString(), rect: r.getBoundingClientRect() };
    }
    return null;
  }
  function check() {
    const s = selected(), text = s && C.cleanQuote(s.text);
    if (!text || !A.cur()) { hide(); return; }
    const kept = ofEntry(A.cur().id).some(h => h.text === text);
    pending = { text };
    const b = button();
    b.querySelector('span').textContent = kept ? 'Kept' : 'Keep this line';
    b.classList.toggle('kept', kept);
    let x, y;
    if (s.rect && s.rect.width) { x = s.rect.left + s.rect.width / 2; y = s.rect.top - 10; }
    else if (lastPt && Date.now() - lastPt.t < 1500) { x = lastPt.x; y = lastPt.y - 18; }
    else { x = innerWidth / 2; y = innerHeight - 90; }
    b.classList.add('show');
    const w = b.offsetWidth || 150;
    b.style.left = Math.max(10, Math.min(innerWidth - w - 10, x - w / 2)) + 'px';
    b.style.top = Math.max(10, y - (b.offsetHeight || 36)) + 'px';
  }
  let ct = null;
  const soon = () => { clearTimeout(ct); ct = setTimeout(check, 120); };
  document.addEventListener('pointerup', e => { lastPt = { x: e.clientX, y: e.clientY, t: Date.now() }; if (!(btn && btn.contains(e.target))) soon(); });
  document.addEventListener('selectionchange', soon);
  document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') soon(); });
  document.addEventListener('input', hide, true);
  window.addEventListener('scroll', () => { if (btn && btn.classList.contains('show')) hide(); }, { passive: true });

  function keep() {
    const e = A.cur(); if (!pending || !e) { hide(); return; }
    const text = pending.text;
    if (ofEntry(e.id).some(h => h.text === text)) { hide(); A.toast('Already kept'); return; }
    list().push({ id: A.uid(), entryId: e.id, date: e.date, title: e.title || '', text, at: Date.now() });
    A.ST.save();
    hide();
    const sel = window.getSelection && window.getSelection(); if (sel && !$('w-body')) sel.removeAllRanges();
    mark();
    A.toast('Kept. It\'s in Entries → Highlights');
  }

  /* ── marking kept lines on a page you're reading ── */
  function mark() {
    const rb = $('w-read-body'), e = A.cur(); if (!rb || !e) return;
    ofEntry(e.id).forEach(h => {
      const walker = document.createTreeWalker(rb, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        if (n.parentNode.closest && n.parentNode.closest('.hl-mark')) continue;
        const at = n.nodeValue.indexOf(h.text); if (at < 0) continue;
        const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + h.text.length);
        const m = document.createElement('mark'); m.className = 'hl-mark'; m.title = 'A line you kept';
        r.surroundContents(m);
        break;
      }
    });
  }

  /* ── the Highlights view ── */
  let q = '', shuffle = 0;
  function paint() {
    const hs = all().slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
    const t = A.today();
    const base = hs.length ? Math.max(0, hs.indexOf(C.quoteOfDay(hs, t))) : 0, pick = hs.length ? hs[(base + shuffle) % hs.length] : null;
    const toks = C.tokens(q);
    const shown = hs.filter(h => !toks.length || toks.every(k => (h.text + ' ' + (h.title || '')).toLowerCase().indexOf(k) >= 0));
    $('view').innerHTML = `<section class="lib hls">
      <div class="lib-head"><h1 class="h1">Highlights</h1><span class="count">${hs.length ? plural(hs.length, 'line') + ' kept' : ''}</span><span class="grow"></span>${A.libSeg('highlights')}</div>
      ${!hs.length ? A.emptyState('Nothing kept yet', 'Select a line in any page, the one worth reading again, and tap Keep this line. It lands here.') : `
      ${pick ? `<figure class="hl-today"><span class="eyebrow">A line for today</span>
        <blockquote>${esc(pick.text)}</blockquote>
        <figcaption>${byline(pick)}<span class="grow"></span><button class="btn ghost" id="hl-shuffle">${icon('shuffle')}Another</button></figcaption></figure>` : ''}
      ${hs.length > 6 ? `<div class="search">${icon('search')}<input id="hl-q" type="search" placeholder="Search what you kept" value="${esc(q)}" autocomplete="off"></div>` : ''}
      <div class="hl-grid" id="hl-grid">${shown.map(card).join('') || '<p class="count">Nothing matches.</p>'}</div>
      <div class="row" style="justify-content:center;margin-top:18px"><button class="btn soft" id="hl-copy">${icon('layers')}Copy them all</button></div>`}
    </section>`;
    A.bindLibSeg('highlights');
    const v = $('view');
    v.querySelector('.hls').onclick = ev => {
      const o = ev.target.closest('[data-open]'); if (o) { A.openEntry(o.dataset.open, true); return; }
      const d = ev.target.closest('[data-del]');
      if (d) { const h = all().find(x => x.id === d.dataset.del); if (h && confirm('Let this line go? The page keeps it; only the highlight goes.')) { A.db().journalHighlights = all().filter(x => x !== h); A.ST.save(); paint(); } return; }
      const c = ev.target.closest('[data-copy]');
      if (c) { const h = all().find(x => x.id === c.dataset.copy); if (h) copy(`“${h.text}”\n— ${C.longDate(h.date, true)}`); return; }
      if (ev.target.closest('#hl-shuffle')) { shuffle++; paint(); return; }
      if (ev.target.closest('#hl-copy')) copy(hs.map(h => `> ${h.text}\n\n— ${C.longDate(h.date, true)}${h.title ? ', ' + h.title : ''}`).join('\n\n'));
    };
    const qi = $('hl-q');
    if (qi) qi.oninput = () => { q = qi.value; const g = $('hl-grid'); const tk = C.tokens(q);
      g.innerHTML = hs.filter(h => !tk.length || tk.every(k => (h.text + ' ' + (h.title || '')).toLowerCase().indexOf(k) >= 0)).map(card).join('') || '<p class="count">Nothing matches.</p>'; };
  }
  function byline(h) {
    const e = A.byId(h.entryId), when = esc(A.shortDate(h.date)) + (h.date.slice(0, 4) !== A.today().slice(0, 4) ? ', ' + h.date.slice(0, 4) : '');
    return e ? `<button class="hl-by" data-open="${esc(e.id)}">${when}${e.title ? ' · ' + esc(e.title) : ''}</button>` : `<span class="hl-by">${when}</span>`;
  }
  function card(h) {
    return `<figure class="hl-card" style="--c:${A.moodHex((A.byId(h.entryId) || {}).mood) || 'var(--accent)'}"><blockquote>${esc(h.text)}</blockquote>
      <figcaption>${byline(h)}<span class="grow"></span>
        <button class="icon-btn" data-copy="${esc(h.id)}" title="Copy" aria-label="Copy this line">${icon('layers')}</button>
        <button class="icon-btn" data-del="${esc(h.id)}" title="Let it go" aria-label="Remove this highlight">${icon('x')}</button></figcaption></figure>`;
  }
  function copy(txt) {
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => A.toast('Copied'), () => A.toast('Copy did not work in this browser'));
  }

  /* ── now and then, an old line on an empty page ── */
  A.hooks.spark.push(() => {
    const t = A.today(), p = A.page();
    if (!p || p.date !== t) return '';
    const h = C.quoteOfDay(all(), t, 14); if (!h) return '';
    return `<button class="hl-spark" data-open="${esc(A.byId(h.entryId) ? h.entryId : '')}"><span class="eyebrow">${icon('star')}A line you kept · ${esc(C.agoLabel(h.date, t))}</span>
      <blockquote>${esc(h.text)}</blockquote></button>`;
  });
  A.hooks.bindWrite.push(() => { hide(); if (S.reading) mark(); });

  A.views.highlights = paint;
  A.highlights = { all, keep, check, mark };
})();
