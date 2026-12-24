/* journal-paths.js · Catching Days Journal · guided paths
   Short journeys of five to ten days, one step a day, in order: a week of
   gratitude, knowing yourself, getting through a hard week. The next step
   waits on the writing page, opens the day after the last one, and never
   breaks if you miss a day. Finishing a path earns a stamp.

   Synced in db.journalApp:
     paths  = { <pathId>: { start, steps: [{ id, n, date, entryId }] } }
     pathOn = the path you're walking now (others keep their progress)
     stamps = [{ id, path, start, end }]
     stampNew = a stamp not celebrated yet */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, P, S, $, esc, icon, plural } = A;
  const PATHS = (P && P.PATHS) || [];
  const J = () => { const d = A.db(); d.journalApp = d.journalApp || {}; return d.journalApp; };
  const runs = () => { const j = J(); if (!j.paths || typeof j.paths !== 'object') j.paths = {}; return j.paths; };
  const stamps = () => (Array.isArray(J().stamps) ? J().stamps : []);
  const byId = id => PATHS.find(p => p.id === id);
  const active = () => { const p = byId(J().pathOn); return p ? { path: p, run: runs()[p.id] || { steps: [] } } : null; };
  const prog = (p, run) => C.pathProgress(p, run, A.today());
  const monthYear = d => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });

  /* ── a stamp: the path's mark in a ring, its name around the edge ── */
  function stamp(p, end, size, cls) {
    const id = 'st-' + p.id + '-' + Math.random().toString(36).slice(2, 7);
    const top = p.name.toUpperCase(), fit = Math.min(9.5, 126 / (top.length * 0.8)).toFixed(1), bottom = end ? monthYear(end).toUpperCase() : 'PATH';
    return `<svg class="stamp ${cls || ''}" viewBox="0 0 120 120" width="${size}" height="${size}" style="--sc:${p.hex};--ss:${size}px" role="img" aria-label="${esc(p.name)}${end ? ', finished ' + esc(monthYear(end)) : ''}">
      <defs><path id="${id}a" d="M60 60 m-41 0 a41 41 0 1 1 82 0"/><path id="${id}b" d="M60 60 m-45 0 a45 45 0 0 0 90 0"/></defs>
      <circle cx="60" cy="60" r="56" class="st-o"/><circle cx="60" cy="60" r="31" class="st-i"/>
      <text class="st-t" style="font-size:${fit}px"><textPath href="#${id}a" startOffset="50%" text-anchor="middle">${esc(top)}</textPath></text>
      <text class="st-t st-d"><textPath href="#${id}b" startOffset="50%" text-anchor="middle">${esc(bottom)}</textPath></text>
      <text x="60" y="61" class="st-m" text-anchor="middle" dominant-baseline="central">${esc(p.mark)}</text>
    </svg>`;
  }
  function dots(pr) {
    let h = '';
    for (let i = 1; i <= pr.total; i++) h += `<i class="${i <= pr.done ? 'on' : i === pr.done + 1 ? 'next' : ''}"></i>`;
    return `<span class="pa-dots" aria-label="${pr.done} of ${pr.total} steps">${h}</span>`;
  }

  /* ── on the writing page ── */
  function sparkCard() {
    const nw = J().stampNew && stamps().find(s => s.id === J().stampNew);
    if (nw && byId(nw.path)) {
      const p = byId(nw.path);
      return `<div class="pa-card pa-won" style="--pc:${p.hex}">${stamp(p, nw.end, 84, 'land')}
        <div><span class="eyebrow">Path finished</span><b>${esc(p.name)}</b><p>${plural(p.steps.length, 'day')} of showing up. This stamp is yours.</p>
        <div class="row"><button class="btn primary" data-pa="stamps">See your stamps</button><button class="btn ghost" data-pa="ok">Lovely</button></div></div></div>`;
    }
    const a = active(); if (!a) return '';
    const pr = prog(a.path, a.run);
    if (pr.finished) return '';
    if (!pr.canStep) {
      return `<button class="pa-card pa-wait" data-pa="view" style="--pc:${a.path.hex}"><span class="pa-mark">${esc(a.path.mark)}</span>
        <span><span class="eyebrow">${esc(a.path.name)}</span><b>Day ${pr.done} is done.</b><em>Day ${pr.done + 1}, “${esc(pr.next.title)}”, opens tomorrow.</em></span>${dots(pr)}</button>`;
    }
    return `<div class="pa-card" style="--pc:${a.path.hex}">
      <div class="pa-top"><span class="eyebrow"><span class="pa-mark sm">${esc(a.path.mark)}</span>Day ${pr.done + 1} of ${pr.total} · ${esc(a.path.name)}</span>${dots(pr)}</div>
      <p class="pa-q"><b>${esc(pr.next.title)}.</b> ${esc(pr.next.text)}</p>
      <div class="row"><button class="btn primary" data-pa="step">${icon('pen')}Write today's step</button><button class="btn ghost" data-pa="view">See the path</button></div>
    </div>`;
  }
  function bindSpark() {
    const sp = $('spark'); if (!sp) return;
    sp.querySelectorAll('[data-pa]').forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      const k = b.dataset.pa;
      if (k === 'step') takeStep();
      else if (k === 'view') A.go('paths');
      else if (k === 'stamps') { delete J().stampNew; A.ST.save(); S.paFocus = 'stamps'; A.go('paths'); }
      else if (k === 'ok') { delete J().stampNew; A.ST.save(); A.render(); }
    });
  }

  /* take the next step: a page for today with the step's question at the top */
  function takeStep() {
    const a = active(); if (!a) return;
    const pr = prog(a.path, a.run); if (!pr.canStep || !pr.next) return;
    const t = A.today(), pg = A.page();
    if (!pg || pg.date !== t || A.written(pg)) A.newDraft(t);
    const p = A.page(), body = (p.body || '').replace(/\s+$/, '');
    const add = '> ' + pr.next.text + '\n\n';
    A.edit('body', body ? body + '\n\n' + add : add);
    if (!(p.title || '').trim()) A.edit('title', pr.next.title);
    const e = A.cur();
    const run = runs()[a.path.id] = runs()[a.path.id] || { start: t, steps: [] };
    if (!run.start) run.start = t;
    run.steps = (run.steps || []).concat([{ id: 's' + pr.next.n, n: pr.next.n, date: t, entryId: e ? e.id : null }]);
    if (pr.done + 1 >= pr.total) {
      const st = { id: a.path.id + '-' + t, path: a.path.id, start: run.start, end: t };
      J().stamps = stamps().filter(s => s.id !== st.id).concat([st]);
      J().stampNew = st.id;
      delete J().pathOn;
      A.toast('The last step. Write it, and the stamp is yours.');
    } else if (!pr.done) A.toast('Day 1 of ' + a.path.name + '. Take your time.');
    A.ST.save();
    S.reading = false;
    if (S.view !== 'write') A.go('write'); else A.render();
    A.focusEnd();
  }

  function start(id) {
    const p = byId(id); if (!p) return;
    const cur = active(), t = A.today();
    const go = () => {
      const r = runs()[id];
      if (!r || prog(p, r).finished) runs()[id] = { start: t, steps: [] };
      J().pathOn = id;
      A.ST.save(); A.closeSheet();
      A.toast(prog(p, runs()[id]).done ? 'Back on ' + p.name : 'You started ' + p.name);
      paint();
    };
    if (cur && cur.path.id !== id && !prog(cur.path, cur.run).finished && prog(cur.path, cur.run).done) {
      const pr = prog(cur.path, cur.run);
      A.sheet(`<h2>Switch paths?</h2><p class="sub">You're on day ${pr.done + 1} of ${esc(cur.path.name)}. It keeps your progress, so you can come back to it any time.</p>
        <div class="row end"><button class="btn ghost" id="pa-no">Stay on it</button><button class="btn primary" id="pa-yes">Start ${esc(p.name)}</button></div>`, () => {
        $('pa-no').onclick = A.closeSheet; $('pa-yes').onclick = go;
      });
      return;
    }
    go();
  }
  function leave() {
    const a = active(); if (!a) return;
    delete J().pathOn; A.ST.save();
    A.toast('Paused ' + a.path.name + '. Your progress is kept.');
    paint();
  }

  /* ── the Paths view ── */
  function paint() {
    const a = active(), all = stamps().slice().sort((x, y) => y.end.localeCompare(x.end));
    const nw = J().stampNew && all.find(s => s.id === J().stampNew), np = nw && byId(nw.path);
    let cur = np ? `<section class="pa-won big" style="--pc:${np.hex}">${stamp(np, nw.end, 132, 'land')}
      <div><span class="eyebrow">Path finished</span><h2>${esc(np.name)}</h2><p>${plural(np.steps.length, 'day')} of showing up, from ${esc(A.shortDate(nw.start))} to ${esc(A.shortDate(nw.end))}. This stamp is yours to keep.</p></div></section>` : '';
    if (a) {
      const pr = prog(a.path, a.run), steps = {};
      (a.run.steps || []).forEach(s => { if (!steps[s.n]) steps[s.n] = s; });
      cur += `<section class="pa-now" style="--pc:${a.path.hex}">
        <div class="pa-now-head"><span class="pa-mark big">${esc(a.path.mark)}</span><div><span class="eyebrow">Your path</span><h2>${esc(a.path.name)}</h2>
          <p>${pr.done ? `Day ${Math.min(pr.done + 1, pr.total)} of ${pr.total}${a.run.start ? `, started ${esc(A.shortDate(a.run.start))}` : ''}.` : esc(a.path.blurb)}</p></div>
          <span class="grow"></span>${pr.canStep ? `<button class="btn primary" id="pa-step">${icon('pen')}${pr.done ? "Write today's step" : 'Take the first step'}</button>` : ''}</div>
        <ol class="pa-steps">${a.path.steps.map(s => {
          const d = steps[s.n], isNext = s.n === pr.done + 1;
          const state = d ? 'done' : isNext ? (pr.canStep ? 'next' : 'soon') : 'later';
          return `<li class="${state}"${d && d.entryId && A.byId(d.entryId) ? ` data-open="${esc(d.entryId)}" tabindex="0"` : ''}>
            <i>${d ? '✓' : s.n}</i><div><b>${esc(s.title)}</b>${state === 'later' ? '' : `<p>${esc(s.text)}</p>`}
            ${d ? `<em>${esc(A.shortDate(d.date))}${d.entryId && A.byId(d.entryId) ? ' · read it' : ''}</em>` : state === 'soon' ? '<em>Opens tomorrow</em>' : ''}</div></li>`;
        }).join('')}</ol>
        <button class="btn ghost sm" id="pa-leave">Pause this path</button>
      </section>`;
    }
    $('view').innerHTML = `<section class="lib paths">
      <div class="lib-head"><h1 class="h1">Paths</h1><span class="count">guided journeys, one step a day</span></div>
      ${!a ? `<p class="lt-intro">Pick a path and it waits on your writing page each day with that day's question. Miss a day and it simply waits. Finish one and you get a stamp.</p>` : ''}
      ${cur}
      <h2 class="lt-h">${a ? 'Other paths' : 'Choose a path'}</h2>
      <div class="pa-grid">${PATHS.filter(p => !a || p.id !== a.path.id).map(p => {
        const r = runs()[p.id], pr = r ? prog(p, r) : null, won = all.filter(s => s.path === p.id).length;
        const mid = pr && pr.done && !pr.finished;
        return `<button class="pa-tile" data-start="${p.id}" style="--pc:${p.hex}">
          <span class="pa-mark">${esc(p.mark)}</span><b>${esc(p.name)}</b><p>${esc(p.blurb)}</p>
          <span class="pa-meta">${plural(p.steps.length, 'day')}${mid ? ` · day ${pr.done + 1} next` : ''}${won ? ` · ${won === 1 ? 'finished' : 'finished ' + won + ' times'}` : ''}</span>
          <span class="pa-go">${mid ? 'Carry on' : won ? 'Walk it again' : 'Start'}${icon('right')}</span></button>`;
      }).join('')}</div>
      <h2 class="lt-h" id="pa-stamps">Your stamps</h2>
      ${all.length ? `<div class="pa-stamps">${all.map(s => { const p = byId(s.path); return p ? `<figure>${stamp(p, s.end, 112)}<figcaption>${esc(p.name)}<span>${esc(A.shortDate(s.start))} to ${esc(A.shortDate(s.end))}</span></figcaption></figure>` : ''; }).join('')}</div>`
        : `<p class="pa-none">Finish a path and its stamp lands here.</p>`}
    </section>`;
    const v = $('view');
    v.querySelectorAll('[data-start]').forEach(b => b.onclick = () => start(b.dataset.start));
    v.querySelectorAll('.pa-steps [data-open]').forEach(li => {
      li.onclick = () => A.openEntry(li.dataset.open, true);
      li.onkeydown = e => { if (e.key === 'Enter') A.openEntry(li.dataset.open, true); };
    });
    if ($('pa-step')) $('pa-step').onclick = takeStep;
    if ($('pa-leave')) $('pa-leave').onclick = leave;
    if (S.paFocus === 'stamps') { S.paFocus = null; const h = $('pa-stamps'); if (h) setTimeout(() => h.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
    if (nw) { delete J().stampNew; A.ST.save(); }
  }

  A.views.paths = paint;
  A.paths = { start, takeStep, stamp, active };
  A.hooks.spark.push(sparkCard);
  A.hooks.bindWrite.push(bindSpark);
  /* the page for today's step was deleted or left empty: the step is there to take again */
  A.hooks.gone.push(e => {
    const id = Object.keys(runs()).find(k => (runs()[k].steps || []).some(s => s.entryId === e.id && s.date === A.today()));
    if (!id) return null;
    const run = runs()[id], was = run.steps, on = J().pathOn, st = stamps(), fresh = J().stampNew, mine = id + '-' + A.today();
    run.steps = was.filter(s => s.entryId !== e.id);
    if (st.some(s => s.id === mine)) { J().stamps = st.filter(s => s.id !== mine); J().pathOn = id; delete J().stampNew; }
    return () => { runs()[id].steps = was; J().stamps = st; if (on) J().pathOn = on; else delete J().pathOn; if (fresh) J().stampNew = fresh; };
  });
  A.hooks.rail.push(() => {
    const b = document.querySelector('.nav[data-v=paths]'), a = active();
    if (b) b.classList.toggle('badge', !!(a && prog(a.path, a.run).canStep && prog(a.path, a.run).done));
  });
})();
