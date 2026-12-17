/* journal-stats.js · Catching Days Journal · Insights
   A look back at the writing itself: how much, when, which days, how the
   days felt and the words you keep coming back to. Lives in the Calendar as
   its third tab. Every chart is one colour with its numbers in the open
   (selected labels, a tooltip on hover, and "See the numbers" underneath),
   so nothing depends on telling colours apart. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, fmtN, plural } = A;
  const RANGES = [['90', 'Last 3 months'], ['year', 'This year'], ['all', 'All time']];
  const PART = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };

  function from(t) {
    const r = S.insRange || '90';
    return r === 'all' ? null : r === 'year' ? t.slice(0, 4) + '-01-01' : C.addDays(t, -90);
  }

  function paint() {
    const t = A.today(), list = C.since(A.entries(), from(t)), all = A.entries().filter(A.written);
    const st = C.stats(list, t), best = C.streak(all, t).best;
    const weeks = C.weeklyWords(all, t, 12);
    const tod = C.timeOfDay(list, A.tz()), wd = C.byWeekday(list), moods = C.moodDays(list), words = C.topWords(list, 24);
    const days = Object.keys(C.byDay(list)).length, people = C.topPeople(list, 8);
    $('view').innerHTML = `<section class="cal ins">
      <div class="cal-head"><h1 class="h1">Insights</h1>${A.year ? `<button class="btn soft ins-year" id="ins-year">${icon('spark')}Your ${C.reviewYear(t)}</button>` : ''}<span class="grow"></span>
        <div class="seg" id="ins-mode"><button data-mode="month">Month</button><button data-mode="year">Year in pixels</button><button data-mode="insights" class="on">Insights</button></div></div>
      <div class="seg ins-range" id="ins-range">${RANGES.map(([k, n]) => `<button data-r="${k}" class="${(S.insRange || '90') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${!list.length ? A.emptyState('Nothing to look back on yet', 'Write a few pages and the patterns start to show.') : `
      <div class="year-sum ins-tiles">
        <div><b>${fmtN(st.words)}</b><span>words</span></div>
        <div><b>${fmtN(st.entries)}</b><span>pages</span></div>
        <div><b>${fmtN(days)}</b><span>days written</span></div>
        <div><b>${fmtN(st.average)}</b><span>words a page</span></div>
        <div><b>${best}</b><span>best streak, ever</span></div>
      </div>
      <div class="group"><div class="row" style="justify-content:space-between"><h2>Words, week by week</h2>${A.views.recap ? `<button class="btn ghost" id="ins-week">Your week ${icon('right')}</button>` : ''}</div><p class="sub">The last 12 weeks${A.views.recap ? '. Tap a week to look back at it' : ''}</p>${columns(weeks)}
        ${table(['Week of', 'Words', 'Pages'], weeks.map(w => [A.shortDate(w.start), fmtN(w.words), w.pages]))}</div>
      <div class="ins-two">
        <div class="group"><h2>When you write</h2><p class="sub">By the time you started each page</p>
          ${rows(tod.map(x => ({ label: PART[x.k], n: x.n, tip: `${PART[x.k]}: ${plural(x.n, 'page')}` })))}</div>
        <div class="group"><h2>Which days</h2><p class="sub">Days you wrote, by weekday</p>
          ${weekCols(wd)}</div>
      </div>
      <div class="group"><h2>How the days felt</h2><p class="sub">Each day's mood, as on the calendar</p>
        ${moods.some(m => m.n) ? rows(moods.map(m => ({ label: m.label, n: m.n, color: m.hex, dot: m.hex, tip: `${m.label}: ${plural(m.n, 'day')}` })), true) : '<p class="count">Pick a mood on a page and it shows up here.</p>'}</div>
      ${moodTrend(t)}
      ${A.acts ? A.acts.insightsHTML(list) : ''}
      ${people.length ? `<div class="group"><h2>People in your pages</h2><p class="sub">Everyone you @mention, by the pages they're in. Tap a name to read them</p>
        <div id="ins-people">${rows(people.map(x => ({ label: '@' + x.name, n: x.n, person: x.key, tip: `@${x.name}: ${plural(x.n, 'page')}, last on ${A.shortDate(x.last)}` })))}</div></div>` : ''}
      <div class="group"><h2>Words you come back to</h2><p class="sub">Leaving out the small ones, and the prompts you answered</p>
        ${words.length ? `<div class="cloud">${cloud(words)}</div>` : '<p class="count">Not enough writing yet.</p>'}</div>`}
    </section>`;
    $('ins-mode').onclick = ev => { const b = ev.target.closest('[data-mode]'); if (b) { S.calMode = b.dataset.mode; A.render(); } };
    $('ins-range').onclick = ev => { const b = ev.target.closest('[data-r]'); if (b) { S.insRange = b.dataset.r; paint(); } };
    const wk = $('view').querySelector('.cols:not(.wk7)');
    if (wk && A.recap) wk.onclick = ev => { const c = ev.target.closest('[data-week]'); if (c) A.recap.open(c.dataset.week); };
    if ($('ins-week')) $('ins-week').onclick = () => A.recap.open(null);
    if ($('ins-year')) $('ins-year').onclick = () => { S.yrBack = 'calendar'; A.year.open(C.reviewYear(t)); };
    if ($('ins-people')) {
      const open = r => { if (r) { S.q = ''; S.f = { person: r.dataset.person }; A.go('entries'); } };
      $('ins-people').onclick = ev => open(ev.target.closest('[data-person]'));
      $('ins-people').onkeydown = ev => { if (ev.key === 'Enter') open(ev.target.closest('[data-person]')); };
    }
    if (A.acts) A.acts.bindInsights();
    const cl = $('view').querySelector('.cloud');
    if (cl) cl.onclick = ev => { const b = ev.target.closest('[data-w]'); if (b) { S.q = b.dataset.w; S.f = {}; A.go('entries'); } };
  }

  /* how the days felt over time: one line, weekly (monthly over long spans), gaps where no moods */
  function moodTrend(t) {
    const fromD = from(t) || (A.entries().map(e => e.date).filter(Boolean).sort()[0]) || t;
    const s = C.moodSeries(A.entries(), fromD, t), pts = s.points, have = pts.filter(p => p.avg != null);
    if (have.length < 2) return '';
    const W = 640, H = 220, L = 58, R = 34, T = 16, B = 30, n = pts.length;
    const x = i => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1)), y = v => T + ((5 - v) / 4) * (H - T - B);
    const lab = p => s.unit === 'week' ? A.shortDate(p.key).replace(/(st|nd|rd|th)(,.*)?$/, '') : C.MONTHS[+p.key.slice(5, 7) - 1].slice(0, 3) + ' ’' + p.key.slice(2, 4);
    const long = p => s.unit === 'week' ? 'Week of ' + A.shortDate(p.key) : C.monthLabel(p.key);
    let d = '', run = false;
    pts.forEach((p, i) => { if (p.avg == null) { run = false; return; } d += (run ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.avg).toFixed(1); run = true; });
    const every = Math.max(1, Math.ceil(n / 7)), lastI = pts.map(p => p.avg != null).lastIndexOf(true);
    const step = n > 1 ? (W - L - R) / (n - 1) : W - L - R;
    const svg = `<svg class="mood-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average mood by ${s.unit}">
      ${C.MOODS.map((m, i) => { const yy = y(5 - i); return `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gl"/><circle cx="${L - 46}" cy="${yy}" r="4" fill="${m.hex}"/><text x="${L - 38}" y="${yy + 4}" class="yl">${m.label}</text>`; }).join('')}
      <path d="${d}" class="ln"/>
      ${pts.map((p, i) => p.avg == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(p.avg).toFixed(1)}" r="${i === lastI ? 4.5 : 3}" class="pt${i === lastI ? ' last' : ''}"/>`).join('')}
      ${lastI >= 0 ? `<text x="${(x(lastI) + 8).toFixed(1)}" y="${(y(pts[lastI].avg) + 4).toFixed(1)}" class="vl">${pts[lastI].avg.toFixed(1)}</text>` : ''}
      ${pts.map((p, i) => (i % every === (n - 1) % every) ? `<text x="${x(i).toFixed(1)}" y="${H - 8}" class="xl">${esc(lab(p))}</text>` : '').join('')}
      ${pts.map((p, i) => `<rect x="${(x(i) - step / 2).toFixed(1)}" y="${T - 6}" width="${Math.max(6, step).toFixed(1)}" height="${H - T - B + 12}" class="hit"
        data-tip="${esc(long(p) + ': ' + (p.avg == null ? 'no moods' : `${p.avg.toFixed(1)} of 5, ${C.MOODS[Math.max(0, Math.min(4, 5 - Math.round(p.avg)))].label.toLowerCase()} on average over ${plural(p.n, 'day')}`))}"/>`).join('')}
    </svg>`;
    return `<div class="group"><h2>How your mood moved</h2><p class="sub">Each day's mood, averaged by ${s.unit}: Great is 5, Bad is 1. Gaps are ${s.unit}s without a mood</p>${svg}
      ${table([s.unit === 'week' ? 'Week of' : 'Month', 'Average mood', 'Days'], pts.filter(p => p.avg != null).map(p => [s.unit === 'week' ? A.shortDate(p.key) : C.monthLabel(p.key), p.avg.toFixed(1), p.n]))}</div>`;
  }

  /* week columns: thin bars from one baseline, the busiest week and this week labelled */
  function columns(weeks) {
    const max = Math.max(1, ...weeks.map(w => w.words)), top = weeks.reduce((a, w, i) => (w.words > weeks[a].words ? i : a), 0), last = weeks.length - 1;
    return `<div class="cols" role="img" aria-label="Words written each week for the last 12 weeks">${weeks.map((w, i) => {
      const h = w.words ? Math.max(3, (w.words / max) * 100) : 0;
      const lab = (i === top && w.words) || i === last ? `<em style="bottom:calc(${h}% + 6px)">${fmtN(w.words)}</em>` : '';
      return `<div class="col" data-week="${w.start}" data-tip="Week of ${esc(A.shortDate(w.start))}: ${fmtN(w.words)} words · ${plural(w.pages, 'page')}${A.views.recap ? '. Tap to see the week' : ''}">
        <div class="bar-wrap">${lab}<i style="height:${h}%"></i></div><span>${i % 3 === last % 3 ? esc(A.shortDate(w.start).replace(/(st|nd|rd|th)(,.*)?$/, '')) : ''}</span></div>`;
    }).join('')}</div>`;
  }
  function weekCols(c) {
    const max = Math.max(1, ...c), top = c.indexOf(Math.max(...c));
    return `<div class="cols wk7" role="img" aria-label="Days written by weekday">${c.map((n, i) => {
      const h = n ? Math.max(3, (n / max) * 100) : 0;
      return `<div class="col" data-tip="${C.WEEKDAYS[i]}s: ${plural(n, 'day')}"><div class="bar-wrap">${i === top && n ? `<em style="bottom:calc(${h}% + 6px)">${n}</em>` : ''}<i style="height:${h}%"></i></div><span>${C.WEEKDAYS[i].slice(0, 3)}</span></div>`;
    }).join('')}</div>`;
  }
  /* labelled horizontal bars: the row's name carries identity, the number sits at the tip */
  function rows(items, pct) {
    const max = Math.max(1, ...items.map(x => x.n)), tot = items.reduce((a, x) => a + x.n, 0) || 1;
    return `<div class="hrows">${items.map(x => `<div class="hrow" data-tip="${esc(x.tip)}"${x.person ? ` data-person="${esc(x.person)}" role="link" tabindex="0"` : ''}>
      <span class="hl">${x.dot ? `<i style="background:${x.dot}"></i>` : ''}${esc(x.label)}</span>
      <span class="ht-track"><i style="width:${(x.n / max) * 100}%;${x.color ? `background:${x.color}` : ''}"></i></span>
      <span class="hv">${fmtN(x.n)}${pct && x.n ? ` <small>${Math.round((x.n / tot) * 100)}%</small>` : ''}</span></div>`).join('')}</div>`;
  }
  function cloud(words) {
    const max = words[0].n, min = words[words.length - 1].n;
    return words.map(w => {
      const k = max === min ? 0.5 : (w.n - min) / (max - min);
      return `<button class="cw" data-w="${esc(w.w)}" style="font-size:${(14 + k * 16).toFixed(1)}px;opacity:${(0.6 + k * 0.4).toFixed(2)}" data-tip="“${esc(w.w)}”: ${plural(w.n, 'time')}. Tap to find them">${esc(w.w)}</button>`;
    }).join('');
  }
  function table(head, body) {
    return `<details class="nums"><summary>See the numbers</summary><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  }

  /* one tooltip for every [data-tip], following the pointer */
  const tip = document.createElement('div');
  tip.className = 'tip'; document.body.appendChild(tip);
  document.addEventListener('pointermove', ev => {
    const el = ev.target.closest && ev.target.closest('.ins [data-tip]');
    if (!el) { tip.classList.remove('show'); return; }
    tip.textContent = el.dataset.tip;
    tip.classList.add('show');
    const w = tip.offsetWidth, x = Math.min(innerWidth - w - 10, Math.max(10, ev.clientX - w / 2));
    tip.style.left = x + 'px'; tip.style.top = Math.max(10, ev.clientY - tip.offsetHeight - 14) + 'px';
  });
  document.addEventListener('pointerdown', ev => { if (!(ev.target.closest && ev.target.closest('.ins [data-tip]'))) tip.classList.remove('show'); });

  A.views.insights = paint;
})();
