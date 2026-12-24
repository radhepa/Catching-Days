/* journal-letters.js · Catching Days Journal · letters to your future self
   Write to the person you'll be, pick a day, and the letter is sealed until
   then. On the day it arrives on your writing page, and opening it is a small
   ceremony. Letters live in db.journalLetters (not in the Journal), so a
   sealed letter can't be read early from Catching Days either:
     {id, title, body, writtenOn, openOn, createdAt, openedOn, keptAs} */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon } = A;

  const letters = () => {
    const d = A.db();
    if (!Array.isArray(d.journalLetters)) d.journalLetters = [];
    return d.journalLetters;
  };
  const byId = id => letters().find(l => l.id === id) || null;
  const state = l => C.letterState(l, A.today());
  const ready = () => letters().filter(l => state(l) === 'ready').sort((a, b) => a.openOn.localeCompare(b.openOn));
  const SPANS = [['A month', 1], ['Three months', 3], ['Six months', 6], ['A year', 12], ['Five years', 60]];
  const longD = d => C.longDate(d, true).replace(/^\w+, /, '');

  /* the envelope, drawn in CSS: body, flap, and a wax seal with Hasu's lotus */
  const SEAL = `<svg viewBox="0 0 32 32"><path d="M15.4 20.6C9.6 20.4 5.6 16.2 4.8 10.6c5 .9 9.3 4.6 10.6 10zM16.6 20.6c5.8-.2 9.8-4.4 10.6-10-5 .9-9.3 4.6-10.6 10zM16 5c3.6 4.2 4.1 10 0 15.5C11.9 15 12.4 9.2 16 5z"/></svg>`;
  const envelope = (cls, inner) => `<div class="env ${cls || ''}"><div class="env-back"></div>${inner || ''}<div class="env-front"></div><div class="flap"></div><div class="seal">${SEAL}</div></div>`;

  /* ── the Letters view ── */
  function paint() {
    if (S.compose) { paintCompose(); return; }
    const t = A.today(), all = letters();
    const rd = ready(), sealed = all.filter(l => state(l) === 'sealed').sort((a, b) => a.openOn.localeCompare(b.openOn));
    const opened = all.filter(l => state(l) === 'opened').sort((a, b) => (b.openedOn || '').localeCompare(a.openedOn || ''));
    $('view').innerHTML = `<section class="lib letters">
      <div class="lib-head"><h1 class="h1">Letters</h1><span class="count">to your future self</span><span class="grow"></span>
        <button class="btn primary" id="lt-new">${icon('pen')}${draft() ? 'Finish your letter' : 'Write a letter'}</button></div>
      <p class="lt-intro">Write to the person you'll be. It stays sealed until the day you choose, then arrives on your writing page.</p>
      ${!all.length ? `<div class="lt-empty">${envelope('big')}<h3>Your first letter</h3>
        <p>What do you hope has changed a year from now? What do you want future you to remember about right now?</p>
        <button class="btn primary" id="lt-new2">${icon('pen')}${draft() ? 'Finish your letter' : 'Write to future you'}</button></div>` : ''}
      ${rd.length ? `<h2 class="lt-h">Arrived</h2><div class="env-grid">${rd.map(l => card(l, 'ready', `<b>From you, ${esc(C.agoLabel(l.writtenOn, t))}</b><span>Ready to open</span>`)).join('')}</div>` : ''}
      ${sealed.length ? `<h2 class="lt-h">Sealed</h2><div class="env-grid">${sealed.map(l => card(l, 'sealed', `<b>Opens ${esc(C.untilLabel(t, l.openOn))}</b><span>${esc(longD(l.openOn))} · written ${esc(A.shortDate(l.writtenOn))}</span>`)).join('')}</div>` : ''}
      ${opened.length ? `<h2 class="lt-h">Opened</h2>
        ${opened.length > 2 || S.ltq ? `<div class="search lt-search">${icon('search')}<input id="lt-q" type="search" placeholder="Search your opened letters" value="${esc(S.ltq || '')}" autocomplete="off"></div>` : ''}
        <div id="lt-opened">${openedHTML(opened)}</div>` : ''}
    </section>`;
    const v = $('view').querySelector('.letters');
    v.querySelectorAll('#lt-new,#lt-new2').forEach(b => b.onclick = startCompose);
    if ($('lt-q')) $('lt-q').addEventListener('input', () => { S.ltq = $('lt-q').value; $('lt-opened').innerHTML = openedHTML(opened); });
    v.onclick = ev => { const c = ev.target.closest('[data-lt]'); if (c) { const l = byId(c.dataset.lt); if (l) tap(l); } };
    if (S.letter) { const l = byId(S.letter); S.letter = null; if (l) tap(l); }    // arrived from the writing page
  }
  /* opened letters, newest first; the search looks only in these, never in sealed ones */
  function openedHTML(opened) {
    const toks = C.tokens(S.ltq), list = opened.filter(l => !toks.length || toks.every(t => ((l.title || '') + '\n' + (l.body || '')).toLowerCase().indexOf(t) >= 0));
    if (!list.length) return `<p class="count">No opened letter has “${esc(S.ltq)}” in it.</p>`;
    return list.map(l => `<button class="card" data-lt="${l.id}">
          <div class="card-date"><b>${SEAL.replace('<svg', '<svg class="mini-seal"')}</b></div>
          <div class="card-main"><h3>${esc(l.title || 'A letter to future me')}</h3><p>${esc(C.snippet(l, S.ltq, 160))}</p>
          <div class="meta"><span>Written ${esc(A.shortDate(l.writtenOn))}</span><span>Opened ${esc(A.shortDate(l.openedOn))}</span>${l.keptAs ? '<span>Kept in your journal</span>' : ''}</div></div></button>`).join('');
  }
  function card(l, st, label) {
    return `<button class="env-card ${st}" data-lt="${l.id}" title="${st === 'sealed' ? 'Sealed until ' + esc(longD(l.openOn)) : 'Open it'}">${envelope(st)}<div class="env-label">${label}</div></button>`;
  }
  function tap(l) {
    const st = state(l);
    if (st === 'ready') openLetter(l);
    else if (st === 'opened') readLetter(l);
    else A.sheet(`<h2>Sealed until ${esc(longD(l.openOn))}</h2>
      <p class="sub">You wrote this ${esc(C.agoLabel(l.writtenOn, A.today()))}. It opens ${esc(C.untilLabel(A.today(), l.openOn))}. Part of the fun is the wait.</p>
      <div class="row"><button class="btn primary" id="lt-keep">Keep it sealed</button><button class="btn ghost" id="lt-early">Open it early</button><span class="grow"></span><button class="btn ghost" id="lt-del">${icon('x')}Delete</button></div>`, () => {
      $('lt-keep').onclick = A.closeSheet;
      $('lt-early').onclick = () => { A.closeSheet(); openLetter(l); };
      $('lt-del').onclick = () => confirmDelete(l);
    });
  }
  function confirmDelete(l) {
    A.sheet(`<h2>Delete this letter?</h2><p class="sub">${state(l) === 'sealed' ? 'It goes without ever being read. ' : ''}This can't be undone.</p>
      <div class="row"><button class="btn danger" id="ld-go">Delete</button><button class="btn ghost" id="ld-no">Keep it</button></div>`, () => {
      $('ld-no').onclick = A.closeSheet;
      $('ld-go').onclick = () => { A.db().journalLetters = letters().filter(x => x.id !== l.id); A.ST.save(); A.closeSheet(); A.toast('Letter deleted'); A.render(); };
    });
  }

  /* ── writing one ── kept on this device until it's sealed, so closing the app doesn't lose it */
  const DRAFT = 'catchingdays.journal.letter';
  function draft() { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d && ((d.title || '') + (d.body || '')).trim() ? d : null; } catch (e) { return null; } }
  function keepDraft(c) { try { if (c) localStorage.setItem(DRAFT, JSON.stringify(c)); else localStorage.removeItem(DRAFT); } catch (e) {} }
  function startCompose() {
    const d = draft();
    S.compose = { title: d ? d.title || '' : '', body: d ? d.body || '' : '', openOn: d && d.openOn > A.today() ? d.openOn : C.addMonths(A.today(), 12) };
    A.go('letters');
  }
  function paintCompose() {
    const c = S.compose, t = A.today();
    $('view').innerHTML = `<section class="pg lt-compose">
      <header class="pg-head"><span class="pg-date" style="cursor:default">A letter to future you</span><span class="grow"></span>
        <button class="btn ghost" id="lc-toss">Throw away</button><button class="btn soft" id="lc-cancel">Finish later</button></header>
      <div class="sheetpage letter-paper">
        <input class="pg-title" id="lc-title" placeholder="Dear me, a year from now," value="${esc(c.title)}" autocomplete="off" maxlength="140">
        <textarea class="pg-body" id="lc-body" placeholder="What is life like right now? What are you hoping for, worried about, proud of? What do you want to ask the person reading this?">${esc(c.body)}</textarea>
      </div>
      <div class="lc-when">
        <span class="eyebrow">Seal it until</span>
        <div class="opt-row" id="lc-spans">${SPANS.map(([n, m]) => { const d = C.addMonths(t, m); return `<button class="chip ${c.openOn === d ? 'on' : ''}" data-d="${d}">${n}</button>`; }).join('')}
          <label class="chip lc-pick ${SPANS.some(([, m]) => C.addMonths(t, m) === c.openOn) ? '' : 'on'}">${icon('cal')}<input type="date" id="lc-date" min="${C.addDays(t, 1)}" value="${c.openOn}"></label></div>
        <p class="sub" id="lc-sum"></p>
        <button class="btn primary lc-seal" id="lc-seal">${SEAL.replace('<svg', '<svg class="btn-seal"')}Seal it</button>
      </div></section>`;
    const ta = $('lc-body'), ti = $('lc-title');
    const sum = () => { $('lc-sum').textContent = `Opens ${C.untilLabel(t, c.openOn)}, on ${C.longDate(c.openOn, true)}.`; };
    const grow = () => { const y = window.scrollY; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; window.scrollTo(0, y); };
    const some = () => { $('lc-toss').hidden = !(c.body + c.title).trim(); };
    ta.oninput = () => { c.body = ta.value; keepDraft(c); grow(); some(); };
    ti.oninput = () => { c.title = ti.value; keepDraft(c); some(); };
    $('lc-spans').onclick = ev => { const b = ev.target.closest('[data-d]'); if (!b) return; c.openOn = b.dataset.d; $('lc-date').value = c.openOn; keepDraft(c); mark(); };
    $('lc-date').onchange = () => { const v = $('lc-date').value; if (v > t) { c.openOn = v; keepDraft(c); mark(); } };
    const mark = () => { $('lc-spans').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x.dataset.d ? x.dataset.d === c.openOn : !SPANS.some(([, m]) => C.addMonths(t, m) === c.openOn))); sum(); };
    $('lc-cancel').onclick = () => { S.compose = null; A.render(); };
    $('lc-toss').onclick = () => {
      keepDraft(null); S.compose = null; A.render();
      A.toast('Letter thrown away', { label: 'Undo', go() { keepDraft(c); startCompose(); } });
    };
    $('lc-seal').onclick = seal;
    sum(); grow(); some();
    if (!matchMedia('(pointer:coarse)').matches) ta.focus();
  }
  function seal() {
    const c = S.compose;
    if (!c.body.trim()) { A.toast('Write a few lines first.'); $('lc-body').focus(); return; }
    const t = A.today();
    const l = { id: A.uid(), title: c.title.trim(), body: c.body, writtenOn: t, openOn: c.openOn, createdAt: Date.now(), openedOn: null };
    letters().push(l); A.ST.save();
    S.compose = null; keepDraft(null);
    ceremony('seal', () => { A.render(); A.toast(`Sealed until ${longD(l.openOn)}`); });
  }

  /* ── opening one ── */
  function openLetter(l) {
    l.openedOn = A.today(); A.ST.save();
    ceremony('open', () => readLetter(l, true));
  }
  function readLetter(l, fresh) {
    const t = A.today();
    $('view').innerHTML = `<section class="pg lt-read">
      <header class="pg-head"><button class="btn ghost" id="lr-back">${icon('left')}Letters</button><span class="grow"></span>
        <button class="icon-btn" id="lr-del" title="Delete">${icon('x')}</button></header>
      <div class="sheetpage letter-paper ${fresh ? 'unfold' : ''}">
        <p class="eyebrow">From you, ${esc(C.agoLabel(l.writtenOn, t))} · written ${esc(C.longDate(l.writtenOn, true))}</p>
        <h1 class="pg-title">${esc(l.title || 'Dear future me,')}</h1>
        <div class="pg-read">${C.renderText(l.body)}</div>
      </div>
      <div class="lc-when">
        <p class="sub">${l.keptAs ? 'This letter is in your journal too.' : "Keep it with your pages: it goes into your journal on today's date, and into Catching Days with it."}</p>
        <div class="row">${l.keptAs ? '' : `<button class="btn primary" id="lr-keep">${icon('book')}Keep it in my journal</button>`}
          <button class="btn soft" id="lr-reply">${icon('pen')}Write back</button></div></div>
    </section>`;
    window.scrollTo(0, 0);
    $('lr-back').onclick = () => A.render();
    $('lr-del').onclick = () => confirmDelete(l);
    if ($('lr-keep')) $('lr-keep').onclick = () => {
      const e = { id: A.uid(), mood: null, tagId: null, title: 'A letter from ' + A.shortDate(l.writtenOn) + (l.title ? ': ' + l.title : ''),
        body: l.body, date: t, createdAt: Date.now(), photos: [], sessionId: null, bioEntryId: null, acts: [] };
      A.entries().push(e); l.keptAs = e.id; A.ST.save();
      A.toast('Kept in your journal'); readLetter(l);
    };
    $('lr-reply').onclick = () => {
      A.newDraft(t);
      const p = A.page();
      p.title = 'Reading my letter from ' + A.shortDate(l.writtenOn);
      A.go('write'); A.focusEnd();
    };
  }

  /* the envelope seals shut, or opens and lets the letter out */
  function ceremony(kind, done) {
    const fx = $('fx'), box = document.createElement('div');
    box.className = 'lt-cer ' + kind;
    box.innerHTML = envelope('cer', '<div class="env-paper"><i></i><i></i><i></i><i></i></div>');
    fx.appendChild(box);
    const finish = () => { if (!box.isConnected) return; box.remove(); done(); };
    box.onclick = finish;
    setTimeout(finish, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 2300);
  }

  /* ── hooks into the rest of the app ── */
  A.views.letters = paint;
  A.letters = { search: q => { const toks = C.tokens(q); return toks.length ? letters().filter(l => state(l) === 'opened' && toks.every(t => ((l.title || '') + '\n' + (l.body || '')).toLowerCase().indexOf(t) >= 0)) : []; } };
  A.hooks.rail.push(() => {
    const b = document.querySelector('.nav[data-v=letters]');
    if (b) b.classList.toggle('badge', ready().length > 0);
  });
  A.hooks.spark.push(() => {
    const r = ready()[0]; if (!r) return '';
    return `<button class="letter-arrived" data-letter="${r.id}">${envelope('mini ready')}
      <div><span class="eyebrow">A letter arrived</span><b>From you, ${esc(C.agoLabel(r.writtenOn, A.today()))}</b>
      <p>Sealed on ${esc(longD(r.writtenOn))}. Today is the day.</p></div><span class="btn primary">Open it</span></button>`;
  });
  A.hooks.start.push(() => {
    const n = ready().length;
    if (n && S.view === 'write') setTimeout(() => A.toast(n === 1 ? 'A letter from your past self has arrived' : n + ' letters from your past self have arrived'), 900);
  });
})();
