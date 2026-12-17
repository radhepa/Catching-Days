/* journal-recap.js · Catching Days Journal · Your week
   A look back at one week of pages, Sunday to Saturday: which days you wrote
   and how they felt, a line of your own worth reading again, the words that
   kept coming up, and an invitation to write the week's review.

   It arrives on the writing page at the start of each week (once you've
   looked, it steps aside), and any week opens from the column chart in
   Insights or at #recap. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, fmtN, plural } = A;
  const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

  const lastWeek = () => C.addDays(C.weekStart(A.today()), -7);
  const J = () => A.db().journalApp || (A.db().journalApp = {});
  const moodOf = k => C.mood(k);

  function headline(r, current) {
    if (!r.pages) return current ? 'A fresh week.' : 'A quiet week.';
    if (r.daysWritten === 7) return 'Every single day.';
    if (r.daysWritten === 1) return r.pages === 1 ? 'One page, and it counts.' : 'One day, ' + WORDS[Math.min(r.pages, 7)].toLowerCase() + ' pages.';
    return WORDS[r.daysWritten] + ' days of writing.';
  }
  function subline(r, current) {
    if (!r.pages) return current ? 'Nothing written yet this week. The first page is the easiest one to skip and the best one to write.'
      : 'Nothing written this week, and that\'s allowed. The pages will be here when you are.';
    let s = `${fmtN(r.words)} ${r.words === 1 ? 'word' : 'words'} across ${plural(r.pages, 'page')}`;
    if (!current && r.prevWords) {
      const d = r.words - r.prevWords;
      s += d > 0 ? `, ${fmtN(d)} more than the week before` : d < 0 ? `, a little lighter than the week before` : ', the same as the week before';
    } else if (!current && !r.prevWords) s += ', after a quiet week before';
    if (r.photos) s += `, and ${plural(r.photos, 'photo')}`;
    return s + '.';
  }
  function moodLine(r) {
    if (!r.moods.length) return '';
    const top = r.moods.slice().sort((a, b) => b.n - a.n)[0], tot = r.moods.reduce((a, m) => a + m.n, 0);
    return top.n / tot > 0.5 && tot > 1 ? `Mostly ${top.label.toLowerCase()} days` : 'A mix of days';
  }

  /* seven lily pads, Sunday to Saturday: the mood's colour if you picked one,
     a plain ring if you wrote without one, an outline if the day stayed blank */
  function pads(r, mini) {
    const t = A.today();
    return `<div class="rc-pads ${mini ? 'mini' : ''}" role="list">${r.days.map((d, i) => {
      const m = d.mood && moodOf(d.mood), future = d.date > t;
      const lbl = `${C.WEEKDAYS[i]}: ${d.wrote ? (m ? m.label + ', ' : '') + plural(d.words, 'word') : future ? 'still to come' : 'no page'}`;
      const tag = mini || !d.wrote ? 'span' : 'button';
      return `<${tag} class="rc-pad ${d.wrote ? 'on' : ''} ${future ? 'future' : ''} ${d.date === t ? 'today' : ''}" role="listitem" ${tag === 'button' ? `data-day="${d.date}"` : ''}
        style="--c:${m ? m.hex : 'var(--accent)'};--i:${i}" title="${esc(lbl)}" aria-label="${esc(lbl)}"><i></i>${mini ? '' : `<span>${C.WEEKDAYS[i].slice(0, 3)}</span>`}</${tag}>`;
    }).join('')}</div>`;
  }

  function paint() {
    const t = A.today(), thisWeek = C.weekStart(t);
    let start = S.recap && /^\d{4}-\d{2}-\d{2}$/.test(S.recap) ? C.weekStart(S.recap) : lastWeek();
    if (start > thisWeek) start = thisWeek;
    S.recap = start;
    const r = C.weekRecap(A.entries(), start), current = start === thisWeek;
    if (!current && J().recapSeen !== start && start === lastWeek()) { J().recapSeen = start; A.ST.save(); }
    const first = A.entries().filter(A.written).reduce((a, e) => (!a || e.date < a ? e.date : a), '');
    const canBack = first && C.weekStart(first) < start;
    const line = r.line, lineDay = line ? C.WEEKDAYS[C.weekday(line.date)] : '';
    const lineFrom = line ? (A.byId(line.id) || {}).title : '';
    const mood = moodLine(r);

    $('view').innerHTML = `<section class="pg recap">
      <header class="rc-nav">
        <button class="btn ghost" id="rc-back" ${canBack ? '' : 'disabled'} title="The week before">${icon('left')}<span>Earlier</span></button>
        <span class="eyebrow">${current ? 'This week so far' : 'Your week'}</span>
        <button class="btn ghost" id="rc-next" ${current ? 'disabled' : ''} title="The week after"><span>Later</span>${icon('right')}</button>
      </header>
      <div class="sheetpage rc-card" style="--mood:${r.moods.length ? r.moods.slice().sort((a, b) => b.n - a.n)[0].hex : 'var(--accent)'}">
        <p class="eyebrow">${esc(r.label)}</p>
        <h1 class="rc-head">${esc(headline(r, current))}</h1>
        <p class="rc-sub">${esc(subline(r, current))}</p>
        ${pads(r)}
        ${mood ? `<p class="rc-moods"><b>${esc(mood)}</b>${r.moods.map(m => `<span><i style="background:${m.hex}"></i>${esc(m.label)} ${m.n}</span>`).join('')}</p>` : ''}
        ${line ? `<blockquote class="rc-line" data-open="${line.id}" tabindex="0" role="link" title="Open this page">
          <span class="eyebrow">A line you wrote</span><p>${esc(line.text)}</p>
          <cite>${esc(lineDay)}${lineFrom ? ', from “' + esc(lineFrom) + '”' : ''}</cite></blockquote>` : ''}
      </div>
      ${r.pages ? `<div class="rc-more">
        ${r.longest && r.pages > 1 ? `<button class="group rc-long" data-open="${r.longest.id}"><span class="eyebrow">Longest page</span>
          <b>${esc(r.longest.title || C.snippet(A.byId(r.longest.id) || {}, '', 48) || 'Untitled')}</b><span>${esc(C.WEEKDAYS[C.weekday(r.longest.date)])} · ${plural(r.longest.words, 'word')}</span></button>` : ''}
        ${r.topWords.length || r.tags.length || r.people.length ? `<div class="group rc-words"><span class="eyebrow">What came up</span><div>
          ${r.people.map(x => `<button class="chip pp-chip" data-person="${esc(x.key)}">@${esc(x.name)}</button>`).join('')}
          ${r.tags.map(x => `<button class="chip ht-chip" data-q="#${esc(x.tag)}">#${esc(x.tag)}</button>`).join('')}
          ${r.topWords.map(x => `<button class="chip" data-q="${esc(x.w)}" title="${plural(x.n, 'time')}">${esc(x.w)}</button>`).join('')}</div></div>` : ''}
      </div>` : ''}
      <div class="rc-cta">
        ${current ? `<button class="btn primary" id="rc-write">${icon('pen')}Write today's page</button>`
          : `<button class="btn primary" id="rc-review">${icon('pen')}Write your week in review</button>`}
        <button class="btn ghost" id="rc-ins">See all insights</button>
      </div>
    </section>`;

    $('rc-back').onclick = () => { if (canBack) { S.recap = C.addDays(start, -7); paint(); } };
    $('rc-next').onclick = () => { if (!current) { S.recap = C.addDays(start, 7); paint(); } };
    $('rc-ins').onclick = () => { S.calMode = 'insights'; A.go('calendar'); };
    if ($('rc-write')) $('rc-write').onclick = () => A.go('write');
    if ($('rc-review')) $('rc-review').onclick = () => {
      A.newDraft(t);
      A.go('write');
      A.edit('title', 'Week in review · ' + r.label);
      if (line) A.edit('body', '> A line I wrote this week: “' + line.text + '”');
      A.applyTemplate('tpl-week');
    };
    $('view').querySelector('.recap').onclick = ev => {
      const o = ev.target.closest('[data-open]'), d = ev.target.closest('[data-day]'), q = ev.target.closest('[data-q]'), pp = ev.target.closest('[data-person]');
      if (o) A.openEntry(o.dataset.open, true);
      else if (d) { const es = A.entries().filter(e => e.date === d.dataset.day && A.written(e)); if (es.length) A.openEntry(es[es.length - 1].id, true); }
      else if (q) { S.q = q.dataset.q; S.f = {}; A.go('entries'); }
      else if (pp) { S.q = ''; S.f = { person: pp.dataset.person }; A.go('entries'); }
    };
    const bq = $('view').querySelector('.rc-line');
    if (bq) bq.onkeydown = e => { if (e.key === 'Enter') bq.click(); };
  }

  /* ── hooks ── */
  A.views.recap = paint;
  /* on the writing page from Sunday to Tuesday, until you've looked */
  A.hooks.spark.push(() => {
    const t = A.today(), lw = lastWeek();
    if (C.weekday(t) > 2 || J().recapSeen === lw) return '';
    const r = C.weekRecap(A.entries(), lw);
    if (!r.pages) return '';
    return `<button class="recap-arrived" data-recap="${lw}">
      <div><span class="eyebrow">Your week in pages · <span class="nw">${esc(r.label)}</span></span>
      <b>${esc(headline(r, false))}</b>${pads(r, true)}</div><span class="btn primary">See your week</span></button>`;
  });
  A.hooks.bindWrite.push(() => {
    const b = document.querySelector('.recap-arrived');
    if (b) b.onclick = ev => { ev.stopPropagation(); S.recap = b.dataset.recap; A.go('recap'); };
  });
  A.recap = { open: start => { S.recap = start; A.go('recap'); } };
})();
