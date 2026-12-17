/* journal-book.js · Catching Days Journal · the year book
   A year of pages laid out as a book: a cover, then month by month, each
   page with its date, mood, words and photos. Read it on screen, or print it
   or save it as a PDF from the browser's print window (its own page size and
   margins live in the print styles under "year book").

   Opens from Settings → Keep a copy, from the Year in pixels, or at #book. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, fmtN, plural } = A;

  function years(all) { return [...new Set(all.map(e => +(e.date || '').slice(0, 4)).filter(Boolean))].sort((a, b) => b - a); }
  const opt = () => (S.book || (S.book = { photos: true, starred: false }));

  function entryHTML(e, withPhotos) {
    const m = C.mood(e.mood), tg = A.tag(e.tagId);
    const meta = [m ? `<span><i style="background:${m.hex}"></i>${esc(m.label)}</span>` : '', tg && tg.id !== 'daily' ? `<span>${esc(tg.name)}</span>` : '', e.star ? '<span>★ Starred</span>' : ''].filter(Boolean).join('');
    const ph = withPhotos && e.photos && e.photos.length
      ? `<div class="bk-photos n${Math.min(e.photos.length, 3)}">${e.photos.map(src => `<img src="${esc(src)}" alt="" loading="lazy">`).join('')}</div>` : '';
    return `<article class="bk-entry">
      <header><p class="bk-date">${esc(C.longDate(e.date))}</p>${meta ? `<p class="bk-meta">${meta}</p>` : ''}
      ${e.title ? `<h3>${esc(e.title)}</h3>` : ''}</header>
      <div class="bk-body">${C.renderText(e.body || '')}</div>${ph}
      ${(e.audio || []).map(m => `<p class="bk-memo">${icon('rec')}Voice memo, ${esc(A.audio ? A.audio.fmt(m.dur) : Math.round(m.dur) + ' s')}</p>`).join('')}</article>`;
  }

  function paint() {
    const all = A.entries().filter(A.written), ys = years(all), o = opt();
    if (!ys.length) {
      $('view').innerHTML = `<section class="pg">${A.emptyState('No pages to make a book from yet', 'Write a few pages and come back: a year of them makes a lovely book.')}</section>`;
      return;
    }
    const y = ys.indexOf(+S.bookYear) >= 0 ? +S.bookYear : ys[0];
    S.bookYear = y;
    const inYear = all.filter(e => +e.date.slice(0, 4) === y);
    const list = inYear.filter(e => !o.starred || e.star).sort((a, b) => -C.newestFirst(a, b));
    const words = list.reduce((a, e) => a + C.entryWords(e), 0), days = Object.keys(C.byDay(list)).length;
    const photos = list.reduce((a, e) => a + ((e.photos && e.photos.length) || 0), 0);
    const name = (A.db().settings && A.db().settings.name) || '';
    const months = {};
    list.forEach(e => { (months[e.date.slice(0, 7)] = months[e.date.slice(0, 7)] || []).push(e); });
    const first = list[0], last = list[list.length - 1];

    $('view').innerHTML = `<section class="book">
      <div class="book-ctl">
        <div class="lib-head"><h1 class="h1">Year book</h1><span class="grow"></span>
          <button class="btn primary" id="bk-print" ${list.length ? '' : 'disabled'}>${icon('down')}Print or save as PDF</button></div>
        <p class="sub">Your pages from ${y}, laid out as a book. In the print window, choose <b>Save as PDF</b> to keep a copy, or a printer to hold it in your hands.</p>
        <div class="filters">
          ${ys.length > 1 ? ys.map(x => `<button class="chip ${x === y ? 'on' : ''}" data-y="${x}">${x}</button>`).join('') + '<span class="sep"></span>' : ''}
          <button class="chip ${o.photos ? 'on' : ''}" data-o="photos" aria-pressed="${o.photos}">${icon('image')}Photos</button>
          <button class="chip ${o.starred ? 'on' : ''}" data-o="starred" aria-pressed="${o.starred}">${icon('star')}Starred pages only</button>
        </div>
      </div>
      <div class="book-doc">
        <section class="bk-cover">
          <img src="../icons/journal-512.png" alt="" class="bk-icon">
          <p class="bk-kicker">${name ? esc(name) + '\'s journal' : 'A journal'}${o.starred ? ' · the starred pages' : ''}</p>
          <h1>${y}</h1>
          ${list.length ? `<p class="bk-span">${esc(C.longDate(first.date))} to ${esc(C.longDate(last.date))}</p>
          <p class="bk-stats">${plural(list.length, 'page')} · ${fmtN(words)} words · ${plural(days, 'day')}${photos && o.photos ? ' · ' + plural(photos, 'photo') : ''}</p>` : '<p class="bk-span">No starred pages this year yet.</p>'}
          <p class="bk-made">Written in Catching Days</p>
        </section>
        ${Object.keys(months).sort().map(ym => `<section class="bk-month">
          <div class="bk-mhead"><h2>${esc(C.MONTHS[+ym.slice(5, 7) - 1])}</h2><p>${plural(months[ym].length, 'page')} · ${fmtN(months[ym].reduce((a, e) => a + C.entryWords(e), 0))} words</p></div>
          ${months[ym].map(e => entryHTML(e, o.photos)).join('')}
        </section>`).join('')}
      </div>
    </section>`;
    const ctl = $('view').querySelector('.book-ctl');
    ctl.onclick = ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.y) { S.bookYear = +b.dataset.y; paint(); }
      else if (b.dataset.o) { o[b.dataset.o] = !o[b.dataset.o]; paint(); }
    };
    $('bk-print').onclick = () => {
      const t0 = document.title;
      document.title = `Journal ${y}${name ? ' · ' + name : ''}`; /* the PDF's suggested file name */
      window.print();
      setTimeout(() => { document.title = t0; }, 500);
    };
  }

  A.views.book = paint;
})();
