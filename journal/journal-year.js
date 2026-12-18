/* journal-year.js · Catching Days Journal · your year
   A story of a year in the journal, a screen at a time: how much you wrote,
   the runs you kept, when you write, how the days felt, what and who filled
   them, a line or two worth keeping, some pictures, the longest page. It
   ends on one picture of the year you can save or share. It arrives on the
   writing page in December and January, and opens from Insights any time. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural, fmtN } = A;
  const J = () => { const d = A.db(); d.journalApp = d.journalApp || {}; return d.journalApp; };
  const PART = { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings', night: 'late at night' };

  function review(year) {
    return C.yearReview(A.entries(), year, { tz: A.tz(), cats: C.cats(A.db()), highlights: A.db().journalHighlights || [], today: A.today() });
  }
  const monthName = ym => C.MONTHS[+ym.slice(5, 7) - 1];
  function compare(w) {
    if (w >= 50000) return `That's a novel's worth${w >= 100000 ? ', twice over' : ''}.`;
    if (w >= 600) return `About ${fmtN(Math.round(w / 300))} pages of a paperback.`;
    return w ? 'Every one of them counts.' : '';
  }

  /* ── the screens ── */
  function slides(r) {
    const out = [], t = A.today(), sofar = r.to < r.year + '-12-31';
    out.push({ k: 'cover', bg: 'ink', html: `<img class="yr-icon" src="../icons/journal-192.png" alt="" width="88" height="88">
      <p class="yr-eyebrow">Your journal</p><h1 class="yr-huge">${r.year}</h1>
      <p class="yr-lead">${r.pages ? `${plural(r.pages, 'page')}${sofar ? ' so far' : ''}. Let's look back.` : 'No pages this year yet.'}</p><p class="yr-hint">Tap to go on</p>` });
    if (!r.pages) return out;
    out.push({ k: 'words', bg: 'accent', html: `<p class="yr-eyebrow">You wrote</p><h1 class="yr-huge" data-count="${r.words}">${fmtN(r.words)}</h1><p class="yr-big">words</p>
      <p class="yr-lead">${esc(compare(r.words))}${r.first ? ` Your first page of the year was ${esc(A.shortDate(r.first))}.` : ''}</p>` });
    out.push({ k: 'days', bg: 'ink', html: `<p class="yr-eyebrow">You showed up on</p><h1 class="yr-huge">${r.days}</h1><p class="yr-big">${r.days === 1 ? 'day' : 'days'}</p>
      ${pixels(r)}
      <p class="yr-lead">${r.bestStreak > 1 ? `Your longest run was <b>${r.bestStreak} days in a row</b>, ending ${esc(A.shortDate(r.bestStreakEnd))}.` : 'Every day you came back is in there.'}</p>` });
    if (r.weekday || r.part) out.push({ k: 'when', bg: 'koi', html: `<p class="yr-eyebrow">You wrote most on</p>
      <h1 class="yr-mid">${esc(r.weekday ? r.weekday + 's' : '')}${r.part ? `<br><span>${esc(PART[r.part])}</span>` : ''}</h1>
      ${r.busiest ? `<p class="yr-lead">${esc(monthName(r.busiest.ym))} was your busiest month, with ${fmtN(r.busiest.words)} words.</p>` : ''}` });
    if (r.moodDays) {
      const max = Math.max(...r.moods.map(m => m.n));
      out.push({ k: 'moods', bg: 'ink', html: `<p class="yr-eyebrow">How the days felt</p>
        <h1 class="yr-mid">Mostly <span style="color:${r.topMood.hex}">${esc(r.topMood.label.toLowerCase())}</span></h1>
        <div class="yr-moods">${r.moods.map(m => `<div class="yr-mood"><span>${esc(m.label)}</span><i><b style="width:${max ? (m.n / max) * 100 : 0}%;background:${m.hex}"></b></i><em>${m.n}</em></div>`).join('')}</div>
        ${r.brightest ? `<p class="yr-lead">${esc(monthName(r.brightest.ym))} felt brightest.</p>` : ''}` });
    }
    if (r.acts.length || r.people.length || r.tags.length) out.push({ k: 'made', bg: 'accent', html: `<p class="yr-eyebrow">Your year was made of</p>
      ${r.acts.length ? `<div class="yr-chips">${r.acts.map(a => `<span>${esc(a.name)} <em>${a.n}</em></span>`).join('')}</div>` : ''}
      ${r.people.length ? `<p class="yr-sub">The people in your pages</p><div class="yr-chips yr-ppl">${r.people.map(p => `<span>@${esc(p.name)} <em>${p.n}</em></span>`).join('')}</div>` : ''}
      ${r.tags.length ? `<p class="yr-sub">What you tagged</p><div class="yr-chips">${r.tags.map(x => `<span>#${esc(x.tag)} <em>${x.n}</em></span>`).join('')}</div>` : ''}` });
    if (r.words8.length) out.push({ k: 'words8', bg: 'ink', html: `<p class="yr-eyebrow">Words you kept coming back to</p>
      <div class="yr-cloud">${r.words8.map((w, i) => `<span style="font-size:${(46 - i * 3.6).toFixed(1)}px;animation-delay:${i * 90}ms">${esc(w.w)}</span>`).join('')}</div>` });
    if (r.lines.length) out.push({ k: 'lines', bg: 'koi', html: `<p class="yr-eyebrow">${r.lines[0].kept ? `${plural(r.kept, 'line')} you kept` : 'A line from your year'}</p>
      ${r.lines.map(l => `<blockquote class="yr-quote"><q>${esc(l.text)}</q><cite>${esc(A.shortDate(l.date))}</cite></blockquote>`).join('')}` });
    if (r.pics.length) out.push({ k: 'pics', bg: 'ink', html: `<p class="yr-eyebrow">${plural(r.photos, 'picture')} this year</p>
      <div class="yr-pics n${Math.min(9, r.pics.length)}">${r.pics.map((p, i) => `<img src="${esc(p.src)}" alt="" style="animation-delay:${i * 70}ms">`).join('')}</div>` });
    if (r.longest && r.longest.words > 20) out.push({ k: 'longest', bg: 'accent', html: `<p class="yr-eyebrow">Your longest page</p>
      <h1 class="yr-mid">${esc(r.longest.title || A.shortDate(r.longest.date))}</h1>
      <p class="yr-lead">${fmtN(r.longest.words)} words on ${esc(C.longDate(r.longest.date))}.</p>
      <button class="yr-btn" data-open="${esc(r.longest.id)}">${icon('read')}Read it again</button>` });
    out.push({ k: 'end', bg: 'ink', html: `<p class="yr-eyebrow">${r.year}, in one picture</p>
      <canvas class="yr-card" id="yr-card" width="1080" height="1350" aria-label="Your ${r.year} in the journal"></canvas>
      <div class="yr-row"><button class="yr-btn" id="yr-save">${icon('down')}Save the picture</button>
        ${A.views.letters ? `<button class="yr-btn ghost" id="yr-letter">${icon('mail')}Write to next year</button>` : ''}</div>` });
    return out;
  }
  function pixels(r) {
    const start = r.year + '-01-01', off = C.weekday(start), n = C.daysBetween(start, r.year + '-12-31') + 1;
    let h = '';
    for (let i = 0; i < off; i++) h += '<i class="x"></i>';
    for (let i = 0; i < n; i++) {
      const d = C.addDays(start, i), m = r.moodsByDay[d], wrote = m || r.wrote[d];
      h += `<i${m ? ` style="background:${A.moodHex(m)}"` : wrote ? ' class="w"' : ''}></i>`;
    }
    return `<div class="yr-px" aria-hidden="true">${h}</div>`;
  }

  /* ── the story player ── */
  let st = null;
  function open(year) {
    year = year || C.reviewYear(A.today());
    S.yrYear = year;
    A.go('year');
  }
  function paint() {
    const year = S.yrYear || C.reviewYear(A.today()), r = review(year), list = slides(r);
    st = { r, list, i: 0, back: S.yrBack || 'write' };
    $('view').innerHTML = `<section class="yr" id="yr" tabindex="-1">
      <div class="yr-bars">${list.map((_, i) => `<i data-i="${i}"><b></b></i>`).join('')}</div>
      <button class="yr-x" id="yr-x" aria-label="Close">${icon('x')}</button>
      <div class="yr-stage" id="yr-stage" aria-live="polite"></div>
      <button class="yr-nav prev" id="yr-prev" aria-label="Back">${icon('left')}</button><button class="yr-nav next" id="yr-next" aria-label="Next">${icon('right')}</button>
    </section>`;
    show(0);
    const yr = $('yr');
    yr.focus({ preventScroll: true });
    $('yr-x').onclick = close;
    $('yr-prev').onclick = ev => { ev.stopPropagation(); show(st.i - 1); };
    $('yr-next').onclick = ev => { ev.stopPropagation(); show(st.i + 1); };
    yr.onclick = ev => {
      if (ev.target.closest('#yr-x,.yr-nav,canvas')) return;
      const o = ev.target.closest('[data-open]'); if (o) { close(); A.openEntry(o.dataset.open, true); return; }
      if (ev.target.closest('#yr-save')) { save(); return; }
      if (ev.target.closest('#yr-letter')) { close(); A.go('letters'); return; }
      if (ev.target.closest('button')) return;
      show(ev.clientX < innerWidth * 0.3 ? st.i - 1 : st.i + 1);
    };
    let sx = null;
    yr.ontouchstart = ev => { sx = ev.touches[0].clientX; };
    yr.ontouchend = ev => { if (sx == null) return; const dx = ev.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) { ev.preventDefault(); show(st.i + (dx < 0 ? 1 : -1)); } };
  }
  function show(i) {
    if (!st) return;
    if (i < 0) i = 0;
    if (i >= st.list.length) { close(); return; }
    st.i = i;
    const s = st.list[i], stage = $('yr-stage'); if (!stage) return;
    $('yr').dataset.bg = s.bg;
    stage.innerHTML = `<div class="yr-slide k-${s.k}">${s.html}</div>`;
    document.querySelectorAll('.yr-bars i').forEach((b, j) => { b.classList.toggle('done', j < i); b.classList.toggle('on', j === i); });
    $('yr-prev').hidden = i === 0;
    const num = stage.querySelector('[data-count]'); if (num) countUp(num, +num.dataset.count);
    if (s.k === 'end') {
      draw($('yr-card'), st.r);
      if (J().yearSeen !== st.r.year && st.r.pages) { J().yearSeen = st.r.year; A.ST.save(); }
    }
  }
  function countUp(el, n) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || n < 20) return;
    const t0 = performance.now(), dur = 1100;
    const step = now => { const f = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - f, 3); el.textContent = fmtN(Math.round(n * e)); if (f < 1 && el.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function close() {
    const back = (st && st.back) || 'write'; st = null;
    A.go(back === 'year' ? 'write' : back);
  }
  document.addEventListener('keydown', e => {
    if (!st || S.view !== 'year') return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(st.i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(st.i - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);

  /* ── one picture of the year ── */
  const icon192 = new Image(); icon192.src = '../icons/journal-192.png';
  function draw(cv, r) {
    if (!cv) return;
    const g = cv.getContext('2d'), W = 1080, H = 1350;
    const cs = getComputedStyle(document.documentElement);
    const serif = (cs.getPropertyValue('--serif') || 'Georgia, serif').trim(), sans = (cs.getPropertyValue('--sans') || 'system-ui, sans-serif').trim();
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1d2f45'); bg.addColorStop(1, '#12202f');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    /* a soft koi glow */
    const glow = g.createRadialGradient(W * 0.85, 140, 10, W * 0.85, 140, 520); glow.addColorStop(0, 'rgba(212,103,47,.35)'); glow.addColorStop(1, 'rgba(212,103,47,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    const drawIcon = () => { try { g.save(); roundRect(g, 80, 80, 120, 120, 28); g.clip(); g.drawImage(icon192, 80, 80, 120, 120); g.restore(); } catch (e) {} };
    if (icon192.complete && icon192.naturalWidth) drawIcon(); else icon192.onload = () => draw(cv, r);
    g.fillStyle = 'rgba(243,239,230,.7)'; g.font = `500 34px ${sans}`; g.textBaseline = 'alphabetic';
    g.fillText('Journal', 230, 132); g.fillStyle = 'rgba(243,239,230,.45)'; g.font = `400 28px ${sans}`; g.fillText('Catching Days', 230, 176);
    g.fillStyle = '#f3efe6'; g.font = `400 220px ${serif}`; g.fillText(String(r.year), 72, 450);
    const stats = [[fmtN(r.pages), r.pages === 1 ? 'page' : 'pages'], [fmtN(r.words), 'words'], [fmtN(r.days), r.days === 1 ? 'day written' : 'days written'], [fmtN(r.bestStreak), 'days, longest run']];
    stats.forEach(([n, l], i) => {
      const x = 80 + (i % 2) * 470, y = 560 + Math.floor(i / 2) * 150;
      g.fillStyle = '#f3efe6'; g.font = `400 76px ${serif}`; g.fillText(n, x, y);
      g.fillStyle = 'rgba(243,239,230,.6)'; g.font = `400 30px ${sans}`; g.fillText(l, x, y + 46);
    });
    /* the year in pixels */
    const start = r.year + '-01-01', off = C.weekday(start), n = C.daysBetween(start, r.year + '-12-31') + 1, cols = Math.ceil((n + off) / 7), step = (W - 160) / cols, cell = step * 0.86, gap = step - cell, px0 = 80, py0 = 850;
    for (let i = 0; i < n; i++) {
      const k = i + off, col = Math.floor(k / 7), row = k % 7, d = C.addDays(start, i), m = r.moodsByDay[d];
      const wrote = m || r.wrote[d];
      g.fillStyle = m ? A.moodHex(m) : wrote ? 'rgba(127,199,182,.75)' : 'rgba(243,239,230,.08)';
      roundRect(g, px0 + col * (cell + gap), py0 + row * (cell + gap), cell, cell, 4); g.fill();
    }
    let y = py0 + 7 * (cell + gap) + 70;
    if (r.topMood) { g.fillStyle = 'rgba(243,239,230,.6)'; g.font = `400 30px ${sans}`; g.fillText('Mostly', 80, y); g.fillStyle = r.topMood.hex; g.font = `600 30px ${sans}`; g.fillText(r.topMood.label.toLowerCase(), 80 + g.measureText('Mostly ').width + 0, y); }
    if (r.words8.length) { y += 56; g.fillStyle = '#f3efe6'; g.font = `italic 400 34px ${serif}`; g.fillText(r.words8.slice(0, 4).map(w => w.w).join('  ·  '), 80, y); }
    g.fillStyle = 'rgba(243,239,230,.35)'; g.font = `400 24px ${sans}`; g.fillText('Written in the Catching Days Journal', 80, H - 70);
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function save() {
    const cv = $('yr-card'); if (!cv) return;
    const name = `journal-${st ? st.r.year : 'year'}.png`, btn = $('yr-save');
    if (btn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add('busy'); }
    cv.toBlob(blob => {
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
      if (!blob) { A.toast('Couldn\'t make the picture'); return; }
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
        navigator.share({ files: [file], title: 'My year in the journal' }).catch(() => {});
        return;
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      A.toast('Saved ' + name);
    }, 'image/png');
  }

  /* ── where it shows up ── */
  A.hooks.spark.push(() => {
    const t = A.today(); if (!C.inReviewSeason(t)) return '';
    const y = C.reviewYear(t); if (J().yearSeen === y) return '';
    const n = A.entries().filter(e => A.written(e) && e.date.slice(0, 4) === String(y)).length;
    if (n < 5) return '';
    return `<button class="yr-spark" id="yr-spark"><span class="yr-spark-n">${y}</span><span><b>Your year in the journal</b><em>${plural(n, 'page')}, a story of them. Take a look back.</em></span>${icon('right')}</button>`;
  });
  A.hooks.bindWrite.push(() => { const b = $('yr-spark'); if (b) b.onclick = ev => { ev.stopPropagation(); S.yrBack = 'write'; open(C.reviewYear(A.today())); }; });
  A.views.year = paint;
  A.year = { open, review, draw };
})();
