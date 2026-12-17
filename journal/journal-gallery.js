/* journal-gallery.js · Catching Days Journal · the gallery
   Every photo, sketch and voice memo from every page, newest first, a month
   at a time. Tap a picture to see it large, step through with the arrows,
   and open the page it came from. It sits beside Entries (Pages · Gallery). */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural } = A;
  const KINDS = [['all', 'Everything'], ['photo', 'Photos'], ['sketch', 'Sketches'], ['memo', 'Voice memos']];
  const PAGE = 240;

  /* sketches are saved as PNG, photos as JPEG */
  const kindOf = src => (/^data:image\/png/.test(src) ? 'sketch' : 'photo');
  function items() {
    const out = [];
    C.search(A.entries(), {}).forEach(e => {
      (e.photos || []).forEach((src, i) => out.push({ kind: kindOf(src), src, e, i }));
      (e.audio || []).forEach(m => out.push({ kind: 'memo', m, e }));
    });
    return out;
  }

  let shown = PAGE;
  function paint() {
    const all = items(), f = S.galKind || 'all';
    const n = k => all.filter(x => k === 'all' || x.kind === k).length;
    const list = all.filter(x => f === 'all' || x.kind === f);
    const pics = list.filter(x => x.kind !== 'memo');
    $('view').innerHTML = `<section class="lib gal">
      <div class="lib-head"><h1 class="h1">Gallery</h1><span class="count">${all.length ? summary(all) : ''}</span><span class="grow"></span>
        <div class="seg lib-seg" id="lib-mode"><button data-m="entries">Pages</button><button class="on" data-m="gallery">Gallery</button></div></div>
      ${all.length ? `<div class="filters" id="gal-kind">${KINDS.filter(([k]) => k === 'all' || n(k)).map(([k, name]) => `<button class="chip ${f === k ? 'on' : ''}" data-k="${k}">${esc(name)} <span class="faint">${n(k)}</span></button>`).join('')}</div>` : ''}
      <div id="gal-list">${list.length ? months(list.slice(0, shown)) : A.emptyState(all.length ? 'Nothing of that kind yet' : 'No pictures or voices yet',
        'Add a photo, a sketch or a voice memo to a page and it shows up here.')}</div>
      ${list.length > shown ? `<div class="row" style="justify-content:center"><button class="btn soft" id="gal-more">Show more</button></div>` : ''}
    </section>`;
    const nav = document.querySelector('.rail .nav[data-v=entries]'); if (nav) nav.classList.add('on');
    $('lib-mode').onclick = ev => { const b = ev.target.closest('[data-m]'); if (b && b.dataset.m === 'entries') A.go('entries'); };
    if ($('gal-kind')) $('gal-kind').onclick = ev => { const b = ev.target.closest('[data-k]'); if (b) { S.galKind = b.dataset.k; shown = PAGE; paint(); } };
    if ($('gal-more')) $('gal-more').onclick = () => { shown += PAGE; paint(); };
    $('gal-list').onclick = ev => {
      const t = ev.target.closest('[data-pic]');
      if (t) { view(pics, +t.dataset.pic); return; }
      const o = ev.target.closest('[data-open]'); if (o) { A.openEntry(o.dataset.open, true); return; }
      const pl = ev.target.closest('.memo-play'); if (pl && A.audio && A.audio.play) {
        const row = pl.closest('.memo'), it = list.find(x => x.kind === 'memo' && x.m.id === row.dataset.id);
        if (it) A.audio.play(it.m);
      }
    };
  }
  function summary(all) {
    const c = k => all.filter(x => x.kind === k).length, bits = [];
    if (c('photo')) bits.push(plural(c('photo'), 'photo'));
    if (c('sketch')) bits.push(plural(c('sketch'), 'sketch').replace('sketchs', 'sketches'));
    if (c('memo')) bits.push(plural(c('memo'), 'voice memo'));
    return bits.join(' · ');
  }
  function months(list) {
    const groups = [];
    let cur = null, pi = 0;
    list.forEach(x => {
      const ym = x.e.date.slice(0, 7);
      if (!cur || cur.ym !== ym) { cur = { ym, pics: [], memos: [] }; groups.push(cur); }
      if (x.kind === 'memo') cur.memos.push(x); else cur.pics.push(Object.assign({ n: pi++ }, x));
    });
    return groups.map(g => `<div class="month"><h2>${esc(C.monthLabel(g.ym))}</h2><span>${summary(g.pics.concat(g.memos))}</span></div>
      ${g.pics.length ? `<div class="gal-grid">${g.pics.map(x => `<button class="gal-tile ${x.kind}" data-pic="${x.n}" aria-label="${esc((x.kind === 'sketch' ? 'Sketch' : 'Photo') + ' from ' + A.shortDate(x.e.date))}">
        <img src="${esc(x.src)}" alt="" loading="lazy" decoding="async"><span class="gal-d">${esc(A.shortDate(x.e.date).replace(/,.*$/, ''))}</span></button>`).join('')}</div>` : ''}
      ${g.memos.length ? `<div class="gal-memos">${g.memos.map(x => `<div class="gal-memo">
        <button class="gal-m-head" data-open="${esc(x.e.id)}"><b>${esc(A.shortDate(x.e.date))}</b><span>${esc(x.e.title || C.snippet(x.e, '', 50) || 'Voice memo')}</span></button>
        ${A.audio && A.audio.memoHTML ? A.audio.memoHTML(x.m, true) : ''}</div>`).join('')}</div>` : ''}`).join('');
  }

  /* the big view: arrows step through, Open page goes to it */
  function view(pics, i) {
    const sh = $('sheet');
    const show = () => {
      const x = pics[i]; if (!x) return;
      sh.className = 'sheet lightbox gal-lb';
      sh.innerHTML = `<figure><img src="${esc(x.src)}" alt="${x.kind === 'sketch' ? 'Sketch' : 'Photo'} from ${esc(A.shortDate(x.e.date))}">
        <figcaption><span><b>${esc(C.longDate(x.e.date, x.e.date.slice(0, 4) !== A.today().slice(0, 4)))}</b>${x.e.title ? ' · ' + esc(x.e.title) : ''}</span>
          <span class="grow"></span><span class="faint">${i + 1} of ${pics.length}</span>
          <button class="btn soft" data-a="open">${icon('read')}Open page</button></figcaption></figure>
        ${i > 0 ? `<button class="gal-nav prev" data-a="prev" aria-label="Previous">${icon('left')}</button>` : ''}
        ${i < pics.length - 1 ? `<button class="gal-nav next" data-a="next" aria-label="Next">${icon('right')}</button>` : ''}
        <button class="gal-nav close" data-a="close" aria-label="Close">${icon('x')}</button>`;
    };
    const go = d => { if (pics[i + d]) { i += d; show(); } };
    const key = ev => {
      if (!sh.classList.contains('gal-lb')) { document.removeEventListener('keydown', key); return; }
      if (ev.key === 'ArrowLeft') go(-1); else if (ev.key === 'ArrowRight') go(1);
    };
    sh.onclick = ev => {
      const b = ev.target.closest('[data-a]');
      if (!b) { if (ev.target === sh || ev.target.tagName === 'FIGURE') A.closeSheet(); return; }
      const a = b.dataset.a;
      if (a === 'prev') go(-1); else if (a === 'next') go(1);
      else if (a === 'close') A.closeSheet();
      else if (a === 'open') { const id = pics[i].e.id; A.closeSheet(); A.openEntry(id, true); }
    };
    /* swipe on phones */
    let sx = null;
    sh.ontouchstart = ev => { sx = ev.touches[0].clientX; };
    sh.ontouchend = ev => { if (sx == null || !sh.classList.contains('gal-lb')) return; const dx = ev.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); };
    document.addEventListener('keydown', key);
    show();
  }

  A.views.gallery = paint;
  A.gallery = { items, view };
})();
