/* journal-app.js · Catching Days Journal · the screens
   Write (today's page, with its spark, moods, types, photos and goal),
   Entries (search and filters), Calendar (the month as lily pads, the year in
   pixels) and Settings. Pages are the main app's db.diary entries; JStore
   keeps them saved and in step with Catching Days. */
(function () {
  'use strict';
  const C = window.JournalCore, P = window.JournalPrompts, ST = window.JStore;
  const $ = id => document.getElementById(id);
  const esc = C.esc;
  const db = () => ST.db;

  /* the main app's built-in entry types, used until its own list exists */
  const TAGS_DEFAULT = [
    { id: 'daily', name: 'Daily', hex: '#4f86b3', builtin: true },
    { id: 'study', name: 'Study Block', hex: '#715c95', builtin: true },
    { id: 'checkin', name: 'Check-ins', hex: '#4f8f86', builtin: true },
    { id: 'fitness', name: 'Fitness', hex: '#3f774d' },
    { id: 'rant', name: 'Rant', hex: '#a96464' }
  ];
  const NOT_MINE = ['study', 'checkin'];          // written by the main app for you; never the default page
  const GOALS = [0, 100, 250, 500, 750, 1000];

  const S = {
    view: 'write', entryId: null, draft: null, reading: false, made: new Set(),
    q: '', f: {}, calYm: null, calMode: 'month', calSel: null, year: null,
    skip: 0, focus: false, celebrateLock: false
  };

  /* ── helpers ── */
  const tz = () => (db().settings && db().settings.tz) || 'America/New_York';
  const today = () => C.dayKey(Date.now(), tz());
  const hour = () => C.hourIn(Date.now(), tz());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const J = () => db().journalApp;
  const goal = () => { const g = J().goal; return g === 0 ? 0 : (+g || 250); };
  const pref = (k, d) => { const v = ST.prefs()[k]; return v === undefined ? d : v; };
  const entries = () => db().diary;
  const byId = id => entries().find(e => e.id === id) || null;
  function tags() {
    const t = Array.isArray(db().journalTags) && db().journalTags.length ? db().journalTags : TAGS_DEFAULT;
    const bio = db().addons && db().addons.bio;
    return t.filter(x => x && (x.id !== 'bio' || bio));
  }
  const tag = id => tags().find(t => t.id === id) || null;
  const tagName = id => (tag(id) || {}).name || '';
  const moodHex = k => (C.mood(k) || {}).hex || null;
  const written = e => C.written(e);
  const dayEntries = d => entries().filter(e => e.date === d && written(e)).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const icon = (id, cls) => `<svg${cls ? ` class="${cls}"` : ''}><use href="#i-${id}"/></svg>`;
  /* drawn inline, not with <use>, so the streak's colours can reach the petals */
  const lotus = () => `<svg viewBox="0 0 32 32"><path class="pt l" d="M15.4 20.6C9.6 20.4 5.6 16.2 4.8 10.6c5 .9 9.3 4.6 10.6 10z"/><path class="pt r" d="M16.6 20.6c5.8-.2 9.8-4.4 10.6-10-5 .9-9.3 4.6-10.6 10z"/><path class="pt c" d="M16 5c3.6 4.2 4.1 10 0 15.5C11.9 15 12.4 9.2 16 5z"/><path class="pad" d="M5 23.5c2.8 2.3 6.8 3.5 11 3.5s8.2-1.2 11-3.5c-3 .9-6.8 1.4-11 1.4s-8-.5-11-1.4z"/></svg>`;
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function fmtN(n) { return Number(n || 0).toLocaleString('en-US'); }
  function shortDate(dk) { const p = dk.split('-'); return C.MONTHS[+p[1] - 1].slice(0, 3) + ' ' + C.ord(+p[2]) + (p[0] !== today().slice(0, 4) ? ', ' + p[0] : ''); }

  let toastT = null;
  /* act: {label, go}, a button such as Undo that stays up a little longer */
  function toast(msg, act) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show'); t.classList.toggle('act', !!act);
    if (act) {
      const b = document.createElement('button'); b.textContent = act.label;
      b.onclick = () => { t.classList.remove('show', 'act'); act.go(); }; t.appendChild(b);
    }
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show', 'act'), act ? 8000 : 2800);
  }

  /* ── the page on screen: a saved entry, or a draft that becomes one on the first word ── */
  const cur = () => (S.entryId ? byId(S.entryId) : null);
  const page = () => cur() || S.draft;
  function newDraft(date) {
    leavePage();
    S.entryId = null; S.reading = false;
    S.draft = { date: date || today(), title: '', body: '', mood: null, tagId: null, photos: [], star: false };
  }
  function openEntry(id, reading, how) {
    const e = byId(id); if (!e) return;
    leavePage();
    S.entryId = id; S.draft = null;
    S.reading = reading === undefined ? (e.date < today() && !!(e.body || '').trim()) : !!reading;
    go('write', how);
  }
  /* today's page: the newest one you wrote today, or a fresh one */
  function openToday() {
    const t = today();
    const mine = dayEntries(t).filter(e => NOT_MINE.indexOf(e.tagId) < 0)
      .sort((a, b) => (b.editedAt || b.createdAt || 0) - (a.editedAt || a.createdAt || 0));
    if (mine.length) { leavePage(); S.entryId = mine[0].id; S.draft = null; S.reading = false; }
    else newDraft(t);
  }
  function commit() {
    if (S.entryId) return cur();
    const d = S.draft;
    const before = C.streak(entries(), today());
    const e = { id: uid(), mood: d.mood, tagId: d.tagId, title: d.title, body: d.body, date: d.date,
      createdAt: Date.now(), photos: d.photos, sessionId: null, bioEntryId: null, acts: d.acts || [] };
    if (d.star) e.star = true;
    if (d.audio && d.audio.length) e.audio = d.audio;
    if (d.weather) e.weather = d.weather;
    if (d.place) e.place = d.place;
    if (d.projects && d.projects.length) e.projects = d.projects;
    entries().push(e);
    S.entryId = d.savedAs = e.id; S.draft = null; S.made.add(e.id);
    keepPlace();
    const after = C.streak(entries(), today());
    if (after.current > before.current) streakUp(after.current);
    return e;
  }
  /* a page you opened here and then emptied again leaves no trace */
  function leavePage() {
    const e = cur();
    if (e && S.made.has(e.id) && !written(e)) {
      db().diary = entries().filter(x => x.id !== e.id);
      JApp.hooks.gone.forEach(fn => fn(e));
      ST.save();
    }
  }
  function edit(k, v) {
    const p = page(); if (!p) return;
    p[k] = v;
    let e = cur();
    if (!e && written(p)) e = commit();
    if (e) { e.editedAt = Date.now(); ST.save(); }
  }

  /* ── navigation ── */
  /* each screen, and each page you open, is a step the browser's Back can retrace */
  const place = () => ({ v: S.view, id: S.view === 'write' ? S.entryId : null, r: S.reading, cal: S.calMode });
  const urlOf = () => (S.view === 'write' ? location.pathname + location.search : '#' + (S.view === 'calendar' && S.calMode === 'insights' ? 'insights' : S.view));
  function keepPlace() { try { history.replaceState(place(), '', urlOf()); } catch (e) {} }
  function go(view, how) {
    S.view = view;
    if (view !== 'write') exitFocus();
    const was = history.state || {}, now = place();
    try {
      if (how === 'replace' || (was.v === now.v && was.id === now.id)) history.replaceState(now, '', urlOf());
      else { history.replaceState(Object.assign({}, was, { y: window.scrollY }), ''); history.pushState(now, '', urlOf()); }
    } catch (e) {}
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('popstate', ev => {
    if (!$('sheet').classList.contains('hide')) closeSheet();
    exitFocus(); leavePage();
    const st = ev.state && ev.state.v ? ev.state : hashPlace();
    if (st.cal) S.calMode = st.cal;
    S.view = st.v;
    if (st.v === 'write') { if (st.id && byId(st.id)) { S.entryId = st.id; S.draft = null; S.reading = !!st.r; } else openToday(); }
    render(st.y);
    window.scrollTo(0, st.y || 0);
  });
  let listObserver = null;
  function stopList() {
    if (listObserver) listObserver.disconnect();
    listObserver = null;
  }
  function render(restoreY) {
    stopList();
    // A browser may retain the last focused search field for restoration.
    // Detach the cards separately so the field cannot pin the whole archive.
    if (S.view !== 'entries') $('lib-list')?.replaceChildren();
    paintRail();
    if (JApp.views[S.view]) JApp.views[S.view]();
    else if (S.view === 'entries') paintEntries(restoreY);
    else if (S.view === 'calendar') paintCalendar();
    else if (S.view === 'settings') paintSettings();
    else paintWrite();
  }
  function paintRail() {
    document.querySelectorAll('.rail .nav').forEach(b => b.classList.toggle('on', b.dataset.v === S.view));
    const t = today(), s = C.streak(entries(), t), wk = C.recentDays(entries(), t, 7);
    const el = $('streak');
    el.className = 'streak ' + (s.wroteToday ? 'lit' : s.current ? 'cold' : '');
    el.title = s.current ? `${plural(s.current, 'day')} in a row${s.wroteToday ? '' : '. Write today to keep it going'}. Best: ${plural(s.best, 'day')}.` : 'Write today to start a streak';
    el.innerHTML = `${lotus()}<b>${s.current}</b><small>day streak</small>
      <div class="wk">${wk.map(d => `<i class="${d.wrote ? 'on' : ''} ${d.date === t ? 'today' : ''}"></i>`).join('')}</div>`;
    JApp.hooks.rail.forEach(fn => fn());
  }

  /* ═════════════ Write ═════════════ */
  function paintWrite() {
    let p = page();
    if (!p) { openToday(); p = page(); }
    const t = today(), e = cur(), m = moodHex(p.mood);
    const isToday = p.date === t, empty = !written(Object.assign({}, p, { mood: null, acts: [] }));
    const showSpark = empty && !S.reading && pref('spark', true) !== false && p.date >= C.addDays(t, -1);
    const reading = S.reading && e;
    const sameDay = dayEntries(p.date);
    const when = isToday ? C.partOfDay(hour()) : C.daysBetween(p.date, t) === 1 ? 'yesterday' : '';
    $('view').innerHTML = `
      <div class="pg-ink" id="ink"><i></i></div>
      <section class="pg ${showSpark ? 'blank' : ''}" id="pg" style="${m ? `--mood:${m}` : ''}">
        <header class="pg-head chrome">
          <button class="pg-date" id="w-date" title="Change the day"><span class="long">${esc(C.longDate(p.date, p.date.slice(0, 4) !== t.slice(0, 4)))}</span><span class="short">${esc(C.WEEKDAYS[C.weekday(p.date)].slice(0, 3) + ', ' + shortDate(p.date))}</span></button>
          <span class="pg-when">${esc(when)}</span>
          <span class="grow"></span>
          <span class="saved" id="saved">${e ? savedWord() : ''}</span>
          ${e ? `<button class="icon-btn chrome-x" id="w-read" title="${reading ? 'Edit (Ctrl+E)' : 'Read (Ctrl+E)'}">${icon(reading ? 'pen' : 'read')}</button>` : ''}
          <button class="icon-btn chrome-x ${p.star ? 'on' : ''}" id="w-star" title="${p.star ? 'Unstar' : 'Star this page'}">${icon('star')}</button>
          <button class="icon-btn" id="w-focus" title="Focus mode (Ctrl+.)">${icon(S.focus ? 'x' : 'focus')}</button>
          <button class="icon-btn chrome-x" id="w-more" title="More">${icon('more')}</button>
        </header>
        ${showSpark ? helloHTML() : ''}
        <div class="sheetpage">
          ${reading
            ? `<h1 class="pg-title">${esc(p.title || '')}</h1>`
            : `<input class="pg-title" id="w-title" placeholder="${isToday ? 'Give today a title' : 'Title'}" value="${esc(p.title || '')}" autocomplete="off" maxlength="140">`}
          <div class="pg-tools chrome">
            <div class="moods" role="group" aria-label="Mood">${C.MOODS.map(x => `<button class="mood ${p.mood === x.k ? 'on' : ''}" data-mood="${x.k}" style="--m:${x.hex}" title="${x.label}" aria-label="${x.label}"></button>`).join('')}</div>
            <span class="mood-name" id="w-moodname">${esc((C.mood(p.mood) || {}).label || 'Mood')}</span>
            <button class="chip" id="w-type">${typeChip(p.tagId)}</button>
            <div class="tl">${reading ? '' : `<button class="chip" id="w-tpl" title="Start from a template">${icon('layers')}Template</button>
            <button class="chip" id="w-spark" title="A prompt to write about">${icon('spark')}Prompt</button>`}
            <button class="chip" id="w-photo" title="Add photos">${icon('image')}Photo</button>
            ${reading ? '' : JApp.hooks.tools.map(fn => fn()).join('')}</div>
          </div>
          <div class="pg-meta" id="w-meta"><span id="w-meta-wx"></span><span id="w-meta-acts"></span></div>
          <div id="w-live"></div>
          ${reading
            ? `<div class="pg-read" id="w-read-body">${(p.body || '').trim() ? C.renderText(p.body) : '<p class="empty">Nothing written on this page.</p>'}</div>`
            : `<textarea class="pg-body" id="w-body" placeholder="${esc(placeholder(isToday))}" spellcheck="true">${esc(p.body || '')}</textarea>`}
          <div class="pg-photos" id="w-photos">${photosHTML(p)}</div>
          <div class="memos" id="w-audio"></div>
        </div>
        ${showSpark ? sparkHTML() : ''}
        <footer class="pg-foot chrome" id="w-foot">${footHTML(p, sameDay)}</footer>
      </section>`;
    bindWrite();
    grow();
    paintInk();
    if (!reading && $('w-body') && !matchMedia('(pointer:coarse)').matches) {
      const ta = $('w-body'); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
  function placeholder(isToday) {
    const h = hour();
    if (!isToday) return 'What do you remember about this day?';
    return h < 12 ? 'Start anywhere. The morning is yours…' : h < 18 ? 'Start anywhere…' : 'What is worth keeping from today?';
  }
  function typeChip(id) {
    const t = tag(id);
    return t ? `<span class="dot" style="--c:${t.hex}"></span>${esc(t.name)}` : `<span class="dot"></span>Type`;
  }
  function photosHTML(p) {
    return (p.photos || []).map((src, i) => `<div class="ph"><img src="${esc(src)}" alt="Photo ${i + 1}" data-ph="${i}" loading="lazy">
      <button class="del" data-del="${i}" title="Remove photo">${icon('x')}</button></div>`).join('');
  }
  function footHTML(p, sameDay) {
    const t = today(), g = goal(), isToday = p.date === t;
    const w = C.entryWords(p), dayW = isToday ? C.words(dayEntries(t).filter(e => e.id !== S.entryId).map(e => (e.title || '') + ' ' + (e.body || '')).join(' ')) + w : w;
    const frac = g ? Math.min(1, dayW / g) : 0, R = 14, L = 2 * Math.PI * R;
    const done = g && dayW >= g;
    const label = isToday && g
      ? `<b>${fmtN(dayW)}</b> / ${fmtN(g)} words today${done ? ' · goal met' : ''}`
      : `<b>${fmtN(w)}</b> ${w === 1 ? 'word' : 'words'}${w ? ` · ${C.readMinutes(w)} min read` : ''}`;
    const chips = sameDay.length > 1 || (sameDay.length && !S.entryId) ? sameDay.map((e, i) => {
      const lbl = e.title || C.snippet(e, '', 24) || 'Page ' + (i + 1);
      return `<button class="page-chip ${e.id === S.entryId ? 'on' : ''}" data-open="${e.id}" title="${esc(lbl)}"><span class="dot" style="--c:${moodHex(e.mood) || (tag(e.tagId) || {}).hex || 'var(--faint)'}"></span><span>${esc(lbl)}</span></button>`;
    }).join('') : '';
    return `<div class="goal ${done ? 'done' : ''}" title="${g ? 'Daily goal: ' + g + ' words. Change it in Settings.' : 'No daily goal set'}">
        <svg class="ring" viewBox="0 0 34 34"><circle class="tr" cx="17" cy="17" r="${R}"/><circle class="fi" cx="17" cy="17" r="${R}" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - (isToday ? frac : 0))}"/></svg>
        <span id="w-count">${label}</span></div>
      <span class="grow"></span>
      ${S.reading && S.entryId ? stepsHTML() : ''}
      <div class="pages">${chips}${S.entryId ? `<button class="page-chip" id="w-new" title="Another page for this day (Alt+N)">${icon('plus')}<span>New page</span></button>` : ''}</div>`;
  }
  /* reading: the page before this one and the page after */
  function beside() {
    const l = entries().filter(written).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0)));
    const i = l.findIndex(e => e.id === S.entryId);
    return i < 0 ? [] : [l[i - 1], l[i + 1]];
  }
  function stepsHTML() {
    const [a, b] = beside(), day = e => esc(shortDate(e.date));
    return `<div class="steps">${a ? `<button class="page-chip" data-step="${a.id}" title="The page before (←)">${icon('left')}<span>${day(a)}</span></button>` : ''}${b ? `<button class="page-chip" data-step="${b.id}" title="The page after (→)"><span>${day(b)}</span>${icon('right')}</button>` : ''}</div>`;
  }
  const savedWord = () => (ST.SERVER && !ST.fileOk ? 'Saved in this browser only' : 'Saved');
  function helloHTML() {
    const t = today(), isToday = page().date === t;
    const name = (db().settings && db().settings.name) || '';
    const s = C.streak(entries(), t);
    const sub = !isToday ? 'Yesterday is still close enough to remember.'
      : s.current && !s.wroteToday ? `${plural(s.current, 'day')} in a row so far. A few lines keeps it going.`
      : s.wroteToday ? 'Another page for today.' : 'A few honest lines is plenty.';
    return `<div class="chrome hello-in"><p class="hello">${esc(C.greeting(hour(), name))}</p><p class="hello-sub">${esc(sub)}</p></div>`;
  }
  /* what waits under a blank page, for when it's hard to begin */
  function sparkHTML() {
    const t = today();
    const pr = C.promptFor(P.PROMPTS, t, S.skip, J().used);
    const mem = C.onThisDay(entries(), t).slice(0, 3);
    const starters = P.TEMPLATES.slice(0, 4);
    return `<div class="spark chrome" id="spark">
      ${JApp.hooks.spark.map(fn => fn()).join('')}
      ${pr ? `<div class="prompt-card">
        <span class="eyebrow">Today's spark · ${esc(P.THEMES[pr.theme] || '')}</span>
        <p class="prompt" id="sp-text">${esc(pr.text)}</p>
        <div class="row">
          <button class="btn primary" id="sp-use" data-p="${pr.id}">${icon('pen')}Write about this</button>
          <button class="btn ghost" id="sp-next">${icon('shuffle')}Another</button>
        </div></div>` : ''}
      ${mem.length ? `<div class="memories">${mem.map(m => {
        const e = m.entries[m.entries.length - 1], l = C.lead(e);
        return `<button class="memory" data-open="${e.id}" style="--c:${moodHex(C.dayMood(m.entries)) || 'var(--faint)'}">
          <span class="eyebrow"><i></i>${esc(m.label)} · ${esc(shortDate(m.date))}</span>
          <b>${esc(l.title || 'On this day')}</b><p>${esc(l.rest)}</p></button>`;
      }).join('')}</div>` : ''}
      <div class="starters"><span class="lbl">Or start from</span>${starters.map(x => `<button class="chip" data-tpl="${x.id}"><span style="color:var(--koi)">${x.icon}</span>${esc(x.name)}</button>`).join('')}</div>
    </div>`;
  }

  function bindWrite() {
    const ta = $('w-body'), ti = $('w-title');
    if (ta) {
      ta.addEventListener('input', () => { edit('body', ta.value); afterType(); });
      ta.addEventListener('keydown', listKeys);
      ta.addEventListener('keydown', wrapKeys);
    }
    if (ti) {
      ti.addEventListener('input', () => { edit('title', ti.value); afterType(); });
      ti.addEventListener('keydown', e => { if (e.key === 'Enter' && ta) { e.preventDefault(); ta.focus(); } });
    }
    const rb = $('w-read-body');
    if (rb) rb.addEventListener('dblclick', () => { S.reading = false; paintWrite(); });
    $('w-date').onclick = pickDate;
    if ($('w-read')) $('w-read').onclick = toggleRead;
    $('w-star').onclick = () => { const p = page(); edit('star', !p.star); if (!p.star && cur()) delete cur().star; paintWrite(); toast(page().star ? 'Starred' : 'Unstarred'); };
    $('w-focus').onclick = () => (S.focus ? exitFocus() : enterFocus());
    $('w-more').onclick = moreMenu;
    $('w-type').onclick = typeMenu;
    if ($('w-tpl')) $('w-tpl').onclick = templateMenu;
    if ($('w-spark')) $('w-spark').onclick = () => insertPrompt(C.promptFor(P.PROMPTS, today(), S.skip, J().used));
    $('w-photo').onclick = () => $('photo-in').click();
    document.querySelectorAll('#pg .mood').forEach(b => b.onclick = () => pickMood(b.dataset.mood));
    $('w-photos').onclick = ev => {
      const d = ev.target.closest('[data-del]'), im = ev.target.closest('[data-ph]');
      if (d) {
        const p = page(), i = +d.dataset.del, src = p.photos[i], id = S.entryId;
        const draw = () => { if (S.view === 'write' && S.entryId === id) { $('w-photos').innerHTML = photosHTML(page()); updateCount(); } };
        edit('photos', p.photos.filter((x, j) => j !== i)); draw();
        toast('Photo removed', { label: 'Undo', go() {
          const e = id ? byId(id) : S.draft; if (!e) return;
          e.photos = (e.photos || []).slice(0, i).concat([src], (e.photos || []).slice(i)); ST.save(); draw();
        } });
      }
      else if (im) lightbox(im.getAttribute('src'));
    };
    bindFoot();
    JApp.hooks.bindWrite.forEach(fn => fn());
    if ($('spark')) {
      $('spark').onclick = ev => {
        const o = ev.target.closest('[data-open]'), tp = ev.target.closest('[data-tpl]'), lt = ev.target.closest('[data-letter]');
        if (lt) { S.letter = lt.dataset.letter; go('letters'); return; }
        if (o) openEntry(o.dataset.open, true);
        else if (tp) applyTemplate(tp.dataset.tpl);
      };
      if ($('sp-use')) $('sp-use').onclick = () => insertPrompt(P.PROMPTS.find(x => x.id === $('sp-use').dataset.p));
      if ($('sp-next')) $('sp-next').onclick = () => {
        S.skip++;
        const pr = C.promptFor(P.PROMPTS, today(), S.skip, J().used), el = $('sp-text');
        el.textContent = pr.text; el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip');
        $('sp-use').dataset.p = pr.id;
        el.parentNode.querySelector('.eyebrow').textContent = "Today's spark · " + (P.THEMES[pr.theme] || '');
      };
    }
  }
  function bindFoot() {
    const f = $('w-foot'); if (!f) return;
    f.onclick = ev => {
      const o = ev.target.closest('[data-open]'), st = ev.target.closest('[data-step]');
      if (st) { openEntry(st.dataset.step, true, 'replace'); return; }
      if (o && o.dataset.open !== S.entryId) { openEntry(o.dataset.open, false); return; }
      if (ev.target.closest('#w-new')) { newDraft(page().date); paintWrite(); }
    };
  }

  /* typing: save, grow, count, fade the chrome, keep the line in view */
  let savedT = null, lastInput = 0;
  function afterType() {
    lastInput = Date.now();
    const sv = $('saved');
    if (sv) { sv.textContent = 'Saving…'; sv.className = 'saved busy'; }
    clearTimeout(savedT);
    savedT = setTimeout(() => { const s = $('saved'); if (s && cur()) { s.textContent = savedWord(); s.className = 'saved'; } }, 900);
    if ($('spark') && written(page())) { const sp = $('spark'); sp.style.transition = 'opacity .4s'; sp.style.opacity = '0'; setTimeout(() => sp.remove(), 400); }
    if (pref('fade', true) !== false) $('app').classList.add('typing');
    grow();
    updateCount();
    typewriter();
  }
  function grow() {
    const ta = $('w-body'); if (!ta) return;
    const y = window.scrollY;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
    window.scrollTo(0, y);
  }
  function typewriter() {
    if (pref('typewriter', true) === false) return;
    const ta = $('w-body');
    if (!ta || document.activeElement !== ta || ta.selectionStart < ta.value.length - 2) return;
    const r = ta.getBoundingClientRect(), line = window.innerHeight * 0.58;
    if (r.bottom > line) window.scrollTo({ top: window.scrollY + (r.bottom - line), behavior: 'smooth' });
  }
  let countT = null;
  function updateCount() {
    clearTimeout(countT);
    countT = setTimeout(() => {
      const p = page(); if (!p) return;
      const f = $('w-foot'); if (!f) return;
      f.innerHTML = footHTML(p, dayEntries(p.date)); bindFoot();
      paintInk();
      if (S.entryId) paintRail();
      checkGoal();
    }, 120);
  }
  function todayWords() { return C.words(dayEntries(today()).map(e => (e.title || '') + ' ' + (e.body || '')).join(' ')); }
  function paintInk() {
    const ink = $('ink'); if (!ink) return;
    const p = page(), g = goal();
    const frac = p && p.date === today() && g ? Math.min(1, todayWords() / g) : 0;
    ink.firstChild.style.width = (frac * 100) + '%';
    ink.classList.toggle('full', frac >= 1);
  }
  /* Ordered and bulleted lists carry on when you press Enter, and stop on an empty item. */
  function listKeys(ev) {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
    const ta = ev.target, pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return;
    const start = ta.value.lastIndexOf('\n', pos - 1) + 1, line = ta.value.slice(start, pos);
    const m = /^(\s*)([-*•]\s+\[[ xX]\]\s+|[-*•]\s+|(\d+)([.)])\s+)(.*)$/.exec(line);
    if (!m) return;
    ev.preventDefault();
    let ins;
    if (!m[5].trim()) { ta.setSelectionRange(start, pos); put(ta, ''); return; }
    if (m[3]) ins = '\n' + m[1] + (+m[3] + 1) + m[4] + ' ';
    else ins = '\n' + m[1] + m[2].replace(/\[[xX]\]/, '[ ]');
    put(ta, ins);
  }
  /* type for the writer, in a way Ctrl+Z can take back */
  function put(ta, s) {
    ta.focus({ preventScroll: true });
    if (document.execCommand(s ? 'insertText' : 'delete', false, s)) return;
    ta.setRangeText(s, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
  /* Ctrl+B and Ctrl+I put the marks around what's selected, or take them off */
  function wrapKeys(ev) {
    const k = (ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && { b: '**', i: '*' }[ev.key.toLowerCase()];
    if (!k) return;
    ev.preventDefault();
    const ta = ev.target, v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, s = v.slice(a, b), n = k.length;
    const on = v.slice(a - n, a) === k && v.slice(b, b + n) === k && (n === 2 || v.slice(a - 2, a) !== '**' || v.slice(a - 3, a) === '***');
    if (on) { ta.setSelectionRange(a - n, b + n); put(ta, s); ta.setSelectionRange(a - n, a - n + s.length); }
    else { put(ta, k + s + k); ta.setSelectionRange(a + n, a + n + s.length); }
  }

  /* ── moods and types ── */
  function pickMood(k) {
    const p = page();
    const next = p.mood === k ? null : k;
    edit('mood', next);
    /* the first mood of the day makes this page the Daily, which colours the day in Catching Days */
    if (next && !p.tagId && !dayEntries(p.date).some(e => e.tagId === 'daily' && e !== p)) edit('tagId', 'daily');
    const pg = $('pg'); if (pg) pg.style.setProperty('--mood', moodHex(next) || '');
    if (!next && pg) pg.style.removeProperty('--mood');
    document.querySelectorAll('#pg .mood').forEach(b => b.classList.toggle('on', b.dataset.mood === next));
    $('w-moodname').textContent = (C.mood(next) || {}).label || 'Mood';
    $('w-type').innerHTML = typeChip(page().tagId);
    updateCount();
    if (next) ripple($('w-moodname'), moodHex(next));
  }
  function typeMenu() {
    const p = page();
    sheet(`<h2>What kind of page?</h2>
      <p class="sub">Types are shared with your Journal in Catching Days. <b>Daily</b> is the one whose mood colours the day.</p>
      <div class="menu-list">${tags().map(t => `<button data-t="${t.id}" class="${p.tagId === t.id ? 'on' : ''}"><span class="dot" style="--c:${t.hex}"></span>${esc(t.name)}${p.tagId === t.id ? '<small>chosen</small>' : ''}</button>`).join('')}
      <button data-t=""><span class="dot" style="--c:var(--line)"></span>No type</button></div>`, box => {
      box.onclick = ev => {
        const b = ev.target.closest('[data-t]'); if (!b) return;
        edit('tagId', b.dataset.t || null); closeSheet(); $('w-type').innerHTML = typeChip(page().tagId);
        if (b.dataset.t === 'daily' && !page().mood) toast('Pick a mood too: it sets the day\'s colour.');
      };
    });
  }

  /* ── prompts and templates ── */
  function insertPrompt(pr) {
    if (!pr) return;
    if (S.reading) { S.reading = false; }
    const p = page(), body = (p.body || '').replace(/\s+$/, '');
    const add = '> ' + pr.text + '\n\n';
    edit('body', body ? body + '\n\n' + add : add);
    J().used = J().used || {}; J().used[pr.id] = today();
    ST.save();
    S.skip = 0;
    paintWrite();
    focusEnd();
  }
  function templateMenu() {
    const mine = (db().journalTemplates || []).filter(t => t && t.body);
    sheet(`<h2>Start from a template</h2>
      <p class="sub">Fills an empty page, or adds below what's already there.</p>
      <div class="tpl-grid">${P.TEMPLATES.map(t => `<button class="tpl" data-tpl="${t.id}"><i>${t.icon}</i><b>${esc(t.name)}</b></button>`).join('')}
      ${mine.map(t => `<button class="tpl" data-tpl="${esc(t.id)}"><i>✎</i><b>${esc(t.name)}</b></button>`).join('')}</div>
      ${mine.length ? '' : '<p class="sub" style="margin:14px 0 0">Templates you make in Catching Days → Journal show up here too.</p>'}`, box => {
      box.onclick = ev => { const b = ev.target.closest('[data-tpl]'); if (b) { closeSheet(); applyTemplate(b.dataset.tpl); } };
    });
  }
  function applyTemplate(id) {
    const t = P.TEMPLATES.find(x => x.id === id) || (db().journalTemplates || []).find(x => x.id === id);
    if (!t) return;
    S.reading = false;
    const p = page(), body = (p.body || '').replace(/\s+$/, '');
    edit('body', body ? body + '\n\n' + t.body : t.body);
    if (!(p.title || '').trim() && (t.title || t.name)) edit('title', t.title !== undefined ? t.title : t.name);
    if (t.tagId && tag(t.tagId)) edit('tagId', t.tagId);
    paintWrite();
    focusEnd(t.body.indexOf('\n- ') >= 0 || /\n\d\. /.test(t.body) ? firstBlank(t.body, page().body) : null);
  }
  /* put the caret on the template's first empty line, where the writing starts */
  function firstBlank(tpl, body) {
    const at = body.lastIndexOf(tpl);
    if (at < 0) return null;
    const m = /(\d\. |- )\n|(\d\. |- )$/.exec(tpl);
    return m ? at + m.index + (m[1] || m[2]).length : null;
  }
  function focusEnd(pos) {
    const ta = $('w-body'); if (!ta) return;
    ta.focus({ preventScroll: true });
    const at = pos == null ? ta.value.length : pos;
    ta.setSelectionRange(at, at);
    grow();
    const r = ta.getBoundingClientRect();
    if (r.bottom > innerHeight * .7) window.scrollTo({ top: scrollY + r.bottom - innerHeight * .6, behavior: 'smooth' });
  }

  /* ── photos ── */
  $('photo-in').addEventListener('change', function () {
    const files = [...(this.files || [])]; this.value = '';
    if (!files.length) return;
    const MAXD = 1100;
    let left = files.length, bad = 0;
    const done = () => {
      if (--left) return;
      const ok = files.length - bad;
      if (ok && S.view === 'write') { $('w-photos').innerHTML = photosHTML(page()); updateCount(); }
      toast((ok ? (ok > 1 ? ok + ' photos added' : 'Photo added') : '') + (ok && bad ? '. ' : '') + (bad ? `${plural(bad, 'file')} could not be read as a picture` : ''));
    };
    files.forEach(f => {
      const r = new FileReader();
      r.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, MAXD / Math.max(im.width, im.height));
          const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);   // JPEG has no see-through
          const p = page(); p.photos = (p.photos || []).concat([c.toDataURL('image/jpeg', .82)]);
          edit('photos', p.photos);
          done();
        };
        im.onerror = () => { bad++; done(); };
        im.src = r.result;
      };
      r.readAsDataURL(f);
    });
  });
  function lightbox(src) {
    closeSheet();
    const sh = $('sheet');
    sh.className = 'sheet lightbox';
    sh.innerHTML = `<img src="${esc(src)}" alt="">`;
    sh.onclick = closeSheet;
  }

  /* ── page menu: read, date, copy, print, delete ── */
  function toggleRead() { if (!cur()) return; S.reading = !S.reading; paintWrite(); if (!S.reading) focusEnd(); }
  function moreMenu() {
    const e = cur(), p = page();
    sheet(`<h2>${esc(p.title || C.longDate(p.date))}</h2>
      <p class="sub">${e ? `Written ${esc(shortDate(p.date))} · ${plural(C.entryWords(p), 'word')}` : 'Not saved yet: start writing and it saves itself.'}</p>
      <div class="menu-list">
        <button data-a="date">${icon('cal')}Move to another day</button>
        ${e ? `<button data-a="copy">${icon('layers')}Copy the text</button>
        <button data-a="print">${icon('down')}Print or save as PDF</button>
        <button data-a="del" class="danger">${icon('x')}Delete this page</button>` : ''}
      </div>`, box => {
      box.onclick = ev => {
        const b = ev.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'date') { closeSheet(); pickDate(); }
        else if (a === 'copy') {
          const txt = (p.title ? p.title + '\n\n' : '') + (p.body || '');
          (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Copied'), () => toast('Copy did not work in this browser'));
          closeSheet();
        } else if (a === 'print') { closeSheet(); S.reading = true; paintWrite(); setTimeout(() => window.print(), 150); }
        else if (a === 'del') { closeSheet(); deletePage(); }
      };
    });
  }
  function deletePage() {
    const e = cur(); if (!e) return;
    const d = db(), was = {};
    const cut = (key, mine) => { if (Array.isArray(d[key])) { was[key] = d[key].filter(mine); d[key] = d[key].filter(x => !mine(x)); } };
    cut('diary', x => x.id === e.id);
    cut('vaultTags', g => g.entryId === e.id);
    cut('vaultLinks', l => l.a === e.id || l.b === e.id);
    const back = JApp.hooks.gone.map(fn => fn(e));
    ST.save();
    S.entryId = null;
    const rest = dayEntries(e.date);
    if (rest.length) { S.entryId = rest[rest.length - 1].id; S.reading = e.date < today(); keepPlace(); paintWrite(); paintRail(); }
    else if (e.date < today()) go('entries', 'replace');
    else { newDraft(today()); keepPlace(); paintWrite(); paintRail(); }
    toast('Page deleted', { label: 'Undo', go() {
      if (byId(e.id)) return;
      Object.keys(was).forEach(k => { db()[k] = (db()[k] || []).concat(was[k]); });
      back.forEach(fn => fn && fn());
      ST.save(); openEntry(e.id, undefined, 'replace');
    } });
  }
  function pickDate() {
    const p = page();
    sheet(`<h2>${cur() ? 'Move this page' : 'Write for another day'}</h2>
      <p class="sub">${cur() ? 'The page keeps everything; only its day changes.' : 'Backfill a day you missed, or one you want to remember.'}</p>
      <input type="date" class="field" id="dt-in" value="${p.date}" max="${today()}">
      <div class="row" style="margin-top:16px"><button class="btn primary" id="dt-go">${cur() ? 'Move' : 'Go to that day'}</button><button class="btn ghost" id="dt-no">Cancel</button></div>`, () => {
      $('dt-no').onclick = closeSheet;
      $('dt-go').onclick = () => {
        const v = $('dt-in').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        if (v > today()) { toast('That day has not happened yet'); return; }
        if (cur()) { edit('date', v); toast('Moved to ' + shortDate(v)); } else page().date = v;
        closeSheet(); paintWrite();
      };
    });
  }

  /* ── focus mode ── */
  function enterFocus() {
    S.focus = true; $('app').classList.add('focus');
    if (!matchMedia('(pointer:coarse)').matches && document.documentElement.requestFullscreen && pref('fullscreen', true) !== false)
      document.documentElement.requestFullscreen().catch(() => {});
    paintWrite(); focusEnd();
  }
  function exitFocus() {
    if (!S.focus) return;
    S.focus = false; $('app').classList.remove('focus');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (S.view === 'write') paintWrite();
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.focus) exitFocus(); });

  /* ── celebrations ── */
  function checkGoal() {
    const g = goal(), t = today();
    if (!g || J().celebrated === t || page().date !== t) return;
    if (todayWords() < g) return;
    J().celebrated = t; ST.save();
    const ring = document.querySelector('.goal .ring');
    const r = ring ? ring.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    bloom(r.left + r.width / 2, r.top + r.height / 2);
    toast(`${fmtN(g)} words today. Beautifully done.`);
  }
  function bloom(x, y) {
    const fx = $('fx');
    const b = document.createElement('div'); b.className = 'bloom';
    b.style.left = x + 'px'; b.style.top = (y - 40) + 'px';
    b.innerHTML = `<svg viewBox="0 0 32 32"><path class="pt l" d="M15.4 20.6C9.6 20.4 5.6 16.2 4.8 10.6c5 .9 9.3 4.6 10.6 10z"/><path class="pt r" d="M16.6 20.6c5.8-.2 9.8-4.4 10.6-10-5 .9-9.3 4.6-10.6 10z"/><path class="pt c" d="M16 5c3.6 4.2 4.1 10 0 15.5C11.9 15 12.4 9.2 16 5z"/><path class="pad" d="M5 23.5c2.8 2.3 6.8 3.5 11 3.5s8.2-1.2 11-3.5c-3 .9-6.8 1.4-11 1.4s-8-.5-11-1.4z"/></svg>`;
    fx.appendChild(b);
    for (let i = 0; i < 3; i++) setTimeout(() => ripple(null, null, x, y), i * 220);
    setTimeout(() => b.remove(), 2800);
  }
  function ripple(el, color, x, y) {
    if (el) { const r = el.getBoundingClientRect(); x = r.left - 20; y = r.top + r.height / 2; }
    const d = document.createElement('div'); d.className = 'ripple';
    d.style.left = x + 'px'; d.style.top = y + 'px';
    if (color) d.style.borderColor = color;
    $('fx').appendChild(d); setTimeout(() => d.remove(), 1700);
  }
  function streakUp(n) {
    const el = $('streak');
    if (el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    setTimeout(paintRail, 50);
    if (n > 1 && C.isMilestone(n) && J().milestone !== n + '@' + today()) {
      J().milestone = n + '@' + today(); ST.save();
      setTimeout(() => milestone(n), 500);
    }
  }
  const MILESTONE_LINES = {
    3: 'Three days. It is becoming a thing.', 7: 'A whole week of pages.', 14: 'Two weeks. This is a habit now.',
    21: 'Three weeks of showing up.', 30: 'A month of days, caught.', 50: 'Fifty days of you, on paper.',
    100: 'One hundred days. Remarkable.', 365: 'A full year, every single day.'
  };
  function milestone(n) {
    const fx = $('fx'), box = document.createElement('div');
    box.className = 'milestone';
    box.innerHTML = `<div class="box">${lotus()}<h2>${n} days in a row</h2><p>${esc(MILESTONE_LINES[n] || 'Still writing. Still here.')}</p><button class="btn primary">Keep writing</button></div>`;
    fx.appendChild(box);
    const cols = C.MOODS.map(m => m.hex).concat(['#f0905e', '#f3c6a5']);
    for (let i = 0; i < 26; i++) {
      const p = document.createElement('i'); p.className = 'petal';
      p.style.left = Math.random() * 100 + 'vw';
      p.style.setProperty('--c', cols[i % cols.length]);
      p.style.setProperty('--d', (2.8 + Math.random() * 2.5) + 's');
      p.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
      p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      p.style.animationDelay = Math.random() * 1.2 + 's';
      fx.appendChild(p); setTimeout(() => p.remove(), 7000);
    }
    const close = () => { box.remove(); focusEnd(); };
    box.onclick = close;
    setTimeout(() => box.isConnected && close(), 6000);
  }

  /* ═════════════ Entries ═════════════ */
  /* Pages · Gallery · Highlights, the three ways into what you've kept */
  function libSeg(curV) {
    const m = [['entries', 'Pages']];
    if (JApp.views.gallery) m.push(['gallery', 'Gallery']);
    if (JApp.views.highlights) m.push(['highlights', 'Highlights']);
    return m.length > 1 ? `<div class="seg lib-seg" id="lib-mode">${m.map(([k, n]) => `<button data-m="${k}" class="${k === curV ? 'on' : ''}">${n}</button>`).join('')}</div>` : '';
  }
  function bindLibSeg(curV) {
    const el = $('lib-mode'); if (!el) return;
    el.onclick = ev => { const b = ev.target.closest('[data-m]'); if (b && b.dataset.m !== curV) go(b.dataset.m); };
    if (curV !== 'entries') { const nav = document.querySelector('.rail .nav[data-v=entries]'); if (nav) nav.classList.add('on'); }
  }
  function paintEntries(restoreY) {
    const all = entries().filter(written);
    const usedTags = tags().filter(t => all.some(e => e.tagId === t.id));
    const years = [...new Set(all.map(e => (e.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    const hts = C.topHashtags(all, 8), pps = C.topPeople(all, 10);
    const acts = C.topActs(all, C.cats(db()), 8);
    if (S.f.act && !acts.some(x => x.id === S.f.act)) { const x = C.topActs(all, C.cats(db()), 1e4).find(x => x.id === S.f.act); if (x) acts.push(x); }
    if (S.f.person && !pps.some(x => x.key === S.f.person)) { const x = C.topPeople(all, 1e4).find(x => x.key === S.f.person); if (x) pps.push(x); }
    $('view').innerHTML = `<section class="lib">
      <div class="lib-head"><h1 class="h1">Entries</h1><span class="count" id="lib-count"></span><span class="grow"></span>
        ${libSeg('entries')}
        ${all.length > 3 ? `<button class="btn ghost" id="lib-random" title="Open a page you wrote a while ago">${icon('shuffle')}Surprise me</button>` : ''}
        <button class="btn soft" id="lib-new">${icon('plus')}New page</button></div>
      <div class="search">${icon('search')}<input id="q" type="search" placeholder="Search every page" value="${esc(S.q)}" autocomplete="off"><kbd>Ctrl K</kbd></div>
      <div class="filters" id="filters">
        <button class="chip ${S.f.starred ? 'on' : ''}" data-f="starred">${icon('star')}Starred</button>
        <button class="chip ${S.f.photos ? 'on' : ''}" data-f="photos">${icon('image')}Photos</button>
        <span class="sep"></span>
        ${C.MOODS.map(m => `<button class="mood ${S.f.mood === m.k ? 'on' : ''}" data-fm="${m.k}" style="--m:${m.hex}" title="${m.label}"></button>`).join('')}
        ${usedTags.length ? '<span class="sep"></span>' + usedTags.map(t => `<button class="chip ${S.f.tagId === t.id ? 'on' : ''}" data-ft="${t.id}"><span class="dot" style="--c:${t.hex}"></span>${esc(t.name)}</button>`).join('') : ''}
        ${years.length > 1 ? '<span class="sep"></span>' + years.map(y => `<button class="chip ${S.f.year === y ? 'on' : ''}" data-fy="${y}">${y}</button>`).join('') : ''}
        ${hts.length ? '<span class="sep"></span>' + hts.map(h => `<button class="chip ht-chip ${S.f.hashtag === h.tag ? 'on' : ''}" data-fh="${esc(h.tag)}" title="${plural(h.n, 'page')}">#${esc(h.tag)}</button>`).join('') : ''}
        ${pps.length ? '<span class="sep"></span>' + pps.map(x => `<button class="chip pp-chip ${S.f.person === x.key ? 'on' : ''}" data-fp="${esc(x.key)}" title="${plural(x.n, 'page')}">@${esc(x.name)}</button>`).join('') : ''}
        ${JApp.projects ? JApp.projects.filterHTML(all) : ''}
        ${acts.length ? '<span class="sep"></span>' + acts.map(x => `<button class="chip act-chip ${S.f.act === x.id ? 'on' : ''}" data-fa="${esc(x.id)}" title="${esc(x.cat)} · ${plural(x.n, 'day')}">${esc(x.name)}</button>`).join('') : ''}
      </div>
      <div id="lib-list"></div></section>`;
    let qt = null;
    $('q').addEventListener('input', ev => {
      const input = ev.target;
      clearTimeout(qt);
      qt = setTimeout(() => { if (input.isConnected) { S.q = input.value; paintList(); } }, 110);
    });
    $('lib-new').onclick = () => { newDraft(today()); go('write'); };
    bindLibSeg('entries');
    if ($('lib-random')) $('lib-random').onclick = () => {
      const old = all.filter(e => e.date < C.addDays(today(), -7));
      const pick = (old.length ? old : all)[Math.floor(Math.random() * (old.length || all.length))];
      openEntry(pick.id, true);
      toast('From ' + C.agoLabel(pick.date, today()));
    };
    $('filters').onclick = ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.f) S.f[b.dataset.f] = !S.f[b.dataset.f];
      if (b.dataset.fm) S.f.mood = S.f.mood === b.dataset.fm ? null : b.dataset.fm;
      if (b.dataset.ft) S.f.tagId = S.f.tagId === b.dataset.ft ? null : b.dataset.ft;
      if (b.dataset.fy) S.f.year = S.f.year === b.dataset.fy ? null : b.dataset.fy;
      if (b.dataset.fh) S.f.hashtag = S.f.hashtag === b.dataset.fh ? null : b.dataset.fh;
      if (b.dataset.fp) S.f.person = S.f.person === b.dataset.fp ? null : b.dataset.fp;
      if (b.dataset.fa) S.f.act = S.f.act === b.dataset.fa ? null : b.dataset.fa;
      if (b.dataset.fj) S.f.project = S.f.project === b.dataset.fj ? null : b.dataset.fj;
      paintEntries();
    };
    $('lib-list').onclick = ev => {
      const lt = ev.target.closest('[data-ltq]'); if (lt) { S.ltq = lt.dataset.ltq; go('letters'); return; }
      const c = ev.target.closest('[data-open]'); if (c) openEntry(c.dataset.open);
    };
    paintList(restoreY);
  }
  function paintList(restoreY) {
    stopList();
    const ai = C.actIndex(C.cats(db()));
    const list = C.search(entries(), Object.assign({ q: S.q }, S.f), tagName, a => (ai[a] || {}).name || '');
    const all = entries().filter(written).length;
    const filtered = S.q || Object.keys(S.f).some(k => S.f[k]);
    $('lib-count').textContent = filtered ? `${plural(list.length, 'page')} of ${fmtN(all)}` : plural(all, 'page');
    const el = $('lib-list');
    /* opened letters that match the search, as a way across to them (sealed ones stay sealed) */
    const lm = S.q && JApp.letters ? JApp.letters.search(S.q) : [];
    const hit = lm.length ? `<button class="lt-hit" data-ltq="${esc(S.q)}">${icon('mail')}<span>${plural(lm.length, 'opened letter')} ${lm.length === 1 ? 'has' : 'have'} “${esc(S.q)}” in it</span><b>Letters ${icon('right')}</b></button>` : '';
    if (!all) { el.innerHTML = emptyState('Your first page is waiting', 'Everything you write lands here, newest first.'); return; }
    if (!list.length) { el.innerHTML = hit + emptyState('Nothing matches', 'Try fewer words, or clear a filter.'); return; }
    const toks = C.tokens(S.q).filter(t => t.length > 1);
    const mark = s => {
      let h = esc(s);
      toks.forEach(t => { const re = new RegExp('(' + esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'); h = h.replace(re, '<mark>$1</mark>'); });
      return h;
    };
    /* months carry their totals from the whole list; cards come in as you scroll */
    const months = {};
    list.forEach(e => { const ym = (e.date || '').slice(0, 7), m = months[ym] || (months[ym] = { n: 0, w: 0 }); m.n++; m.w += C.entryWords(e); });
    let shown = 0, lastYm = '';
    const chunk = n => list.slice(shown, shown + n).map(e => {
      shown++;
      const ym = (e.date || '').slice(0, 7);
      let h = '';
      if (ym !== lastYm) { lastYm = ym; h = `<div class="month"><h2>${esc(C.monthLabel(ym))}</h2><span>${plural(months[ym].n, 'page')} · ${fmtN(months[ym].w)} words</span></div>`; }
      return h + card(e, mark, ai);
    }).join('');
    // Keep a screenful in reserve. On Back, rebuild enough rows for the
    // saved scroll offset before the browser tries to restore it.
    const batch = Math.max(20, Math.ceil(window.innerHeight / 40));
    el.innerHTML = hit + chunk(window.IntersectionObserver ? batch : list.length) + (shown < list.length ? '<div class="lib-more" id="lib-more" aria-hidden="true"></div>' : '');
    const more = $('lib-more');
    if (more) {
      const append = () => more.insertAdjacentHTML('beforebegin', chunk(batch));
      while (shown < list.length && restoreY > 0 && more.getBoundingClientRect().top + window.scrollY < restoreY + window.innerHeight) append();
      if (shown >= list.length) { more.remove(); return; }
      const io = listObserver = new IntersectionObserver(es => {
        if (listObserver !== io || !more.isConnected) { io.disconnect(); return; }
        if (!es.some(x => x.isIntersecting)) return;
        io.unobserve(more);
        append();
        if (shown >= list.length) { stopList(); more.remove(); }
        else io.observe(more);
      }, { rootMargin: '900px 0px' });
      io.observe(more);
    }
  }
  function card(e, mark, ai) {
    mark = mark || esc;
    const t = tag(e.tagId), m = C.mood(e.mood), w = C.entryWords(e);
    const day = +e.date.slice(8, 10), wd = C.WEEKDAYS[C.weekday(e.date)].slice(0, 3);
    ai = ai || C.actIndex(C.cats(db()));
    const an = (e.acts || []).map(a => (ai[a] || {}).name).filter(Boolean);
    const l = C.lead(e), title = l.title || (an.length ? an.slice(0, 4).join(', ') : m ? m.label + ' day' : 'Untitled'), text = S.q ? C.snippet(e, S.q) : l.rest;
    return `<button class="card" data-open="${e.id}" style="--c:${m ? m.hex : t ? t.hex : 'transparent'}">
      <div class="card-date"><b>${day}</b><span>${wd}</span></div>
      <div class="card-main"><h3>${mark(title)}</h3>${text ? `<p>${mark(text)}</p>` : ''}
        <div class="meta">${m ? `<span>${m.label}</span>` : ''}${t ? `<span class="tag" style="--c:${t.hex}">${esc(t.name)}</span>` : ''}
          <span>${plural(w, 'word')}</span>${(e.photos || []).length ? `<span>${plural(e.photos.length, 'photo')}</span>` : ''}${(e.audio || []).length ? `<span>${plural(e.audio.length, 'voice memo')}</span>` : ''}${e.weather ? `<span>${esc(C.weatherLabel(e.weather))}</span>` : ''}${e.place ? `<span>${esc(e.place)}</span>` : ''}${an.length && (e.title || C.snippet(e, '', 5)) ? `<span class="acts">${esc(an.slice(0, 3).join(', '))}${an.length > 3 ? ' +' + (an.length - 3) : ''}</span>` : ''}${e.star ? '<span class="st">★</span>' : ''}</div></div>
      ${(e.photos || []).length ? `<img class="card-thumb" src="${esc(e.photos[0])}" alt="" loading="lazy">` : ''}
    </button>`;
  }
  function emptyState(h, p) {
    return `<div class="empty-state">${lotus()}<h3>${esc(h)}</h3><p>${esc(p)}</p></div>`;
  }

  /* ═════════════ Calendar ═════════════ */
  function paintCalendar() {
    const t = today();
    if (S.calMode === 'insights' && JApp.views.insights) { JApp.views.insights(); return; }
    if (!S.calYm) S.calYm = t.slice(0, 7);
    if (!S.year) S.year = +t.slice(0, 4);
    if (!S.calSel && S.calYm === t.slice(0, 7)) S.calSel = t;
    const bd = C.byDay(entries().filter(written));
    const head = S.calMode === 'year'
      ? `<button class="icon-btn" data-nav="-1" title="Previous year">${icon('left')}</button><h1 class="h1">${S.year}</h1><button class="icon-btn" data-nav="1" title="Next year">${icon('right')}</button>`
      : `<button class="icon-btn" data-nav="-1" title="Previous month">${icon('left')}</button><h1 class="h1">${esc(C.monthLabel(S.calYm))}</h1><button class="icon-btn" data-nav="1" title="Next month">${icon('right')}</button>`;
    $('view').innerHTML = `<section class="cal">
      <div class="cal-head">${head}<span class="grow"></span>
        <button class="btn ghost" id="cal-today">Today</button>
        <div class="seg"><button data-mode="month" class="${S.calMode === 'month' ? 'on' : ''}">Month</button><button data-mode="year" class="${S.calMode === 'year' ? 'on' : ''}">Year in pixels</button><button data-mode="insights" class="${S.calMode === 'insights' ? 'on' : ''}">Insights</button></div></div>
      <div class="cal-cols cal-${S.calMode}"><div>
      <div id="cal-body">${S.calMode === 'year' ? yearHTML(bd, t) : monthHTML(bd, t)}</div>
      <div class="legend">${C.MOODS.map(m => `<span><i style="--c:${m.hex}"></i>${m.label}</span>`).join('')}<span><i style="--c:var(--pad)"></i>Wrote, no mood</span></div></div>
      <div id="cal-day" class="cal-day"></div></div></section>`;
    $('view').querySelector('.cal-head').onclick = ev => {
      const n = ev.target.closest('[data-nav]'), md = ev.target.closest('[data-mode]');
      if (n) {
        if (S.calMode === 'year') S.year += +n.dataset.nav;
        else { const [y, m] = S.calYm.split('-').map(Number); S.calYm = C.addMonths(`${y}-${String(m).padStart(2, '0')}-01`, +n.dataset.nav).slice(0, 7); }
        S.calSel = null; paintCalendar();
      } else if (md) { S.calMode = md.dataset.mode; paintCalendar(); }
      else if (ev.target.closest('#cal-today')) { S.calYm = t.slice(0, 7); S.year = +t.slice(0, 4); S.calSel = t; paintCalendar(); }
    };
    $('cal-body').onclick = ev => {
      const bk = ev.target.closest('[data-book]');
      if (bk) { S.bookYear = +bk.dataset.book; go('book'); return; }
      const d = ev.target.closest('[data-day]'); if (!d) return;
      S.calSel = d.dataset.day;
      if (S.calMode === 'year') { S.calMode = 'month'; S.calYm = S.calSel.slice(0, 7); paintCalendar(); return; }
      document.querySelectorAll('.day.sel').forEach(x => x.classList.remove('sel')); d.classList.add('sel');
      paintCalDay();
    };
    paintCalDay();
  }
  function monthHTML(bd, t) {
    const [y, m] = S.calYm.split('-').map(Number);
    const first = `${S.calYm}-01`, lead = C.weekday(first);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let cells = C.WEEKDAYS.map(w => `<div class="wd">${w.slice(0, 3)}</div>`).join('');
    for (let i = 0; i < lead; i++) cells += '<div class="day out"></div>';
    for (let d = 1; d <= days; d++) {
      const dk = `${S.calYm}-${String(d).padStart(2, '0')}`, list = bd[dk] || [], mood = C.dayMood(list), hex = moodHex(mood);
      const cls = ['day', 'in', list.length ? 'wrote' : '', hex ? 'm' : '', dk === t ? 'today' : '', dk === S.calSel ? 'sel' : '', dk > t ? 'future' : ''].join(' ');
      cells += `<button class="${cls}" data-day="${dk}" style="${hex ? `--c:${hex}` : ''}" title="${esc(C.longDate(dk))}${list.length ? ' · ' + plural(list.length, 'page') : ''}">${d}${list.length > 1 ? `<span class="n">${'<i></i>'.repeat(Math.min(3, list.length))}</span>` : ''}</button>`;
    }
    const inMonth = Object.keys(bd).filter(k => k.slice(0, 7) === S.calYm);
    const words = inMonth.reduce((a, k) => a + bd[k].reduce((x, e) => x + C.entryWords(e), 0), 0);
    return `<p class="count" style="margin:-10px 0 18px">${inMonth.length ? `You wrote on ${plural(inMonth.length, 'day')} this month · ${fmtN(words)} words` : 'No pages this month yet.'}</p><div class="grid">${cells}</div>`;
  }
  function yearHTML(bd, t) {
    const y = S.year;
    let html = '<div class="pixels"><div></div>' + C.MONTHS.map(m => `<div class="mh">${m[0]}</div>`).join('');
    for (let d = 1; d <= 31; d++) {
      html += `<div class="dn">${d % 5 === 0 || d === 1 ? d : ''}</div>`;
      for (let m = 1; m <= 12; m++) {
        const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
        if (d > last) { html += '<div class="px none"></div>'; continue; }
        const dk = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, list = bd[dk] || [], hex = moodHex(C.dayMood(list));
        html += `<div class="px ${list.length ? 'wrote' : ''} ${hex ? 'm' : ''} ${dk === t ? 'today' : ''}" data-day="${dk}" style="${hex ? `--c:${hex}` : ''}" title="${esc(C.longDate(dk))}${list.length ? ' · ' + plural(list.length, 'page') : ''}"></div>`;
      }
    }
    html += '</div>';
    const inYear = Object.keys(bd).filter(k => +k.slice(0, 4) === y);
    const words = inYear.reduce((a, k) => a + bd[k].reduce((x, e) => x + C.entryWords(e), 0), 0);
    const moods = {};
    inYear.forEach(k => { const md = C.dayMood(bd[k]); if (md) moods[md] = (moods[md] || 0) + 1; });
    const top = Object.keys(moods).sort((a, b) => moods[b] - moods[a])[0];
    return `<div class="year-sum">
      <div><b>${inYear.length}</b><span>days written</span></div>
      <div><b>${fmtN(inYear.reduce((a, k) => a + bd[k].length, 0))}</b><span>pages</span></div>
      <div><b>${fmtN(words)}</b><span>words</span></div>
      ${top ? `<div><b style="color:${moodHex(top)}">${C.mood(top).label}</b><span>most common mood</span></div>` : ''}
      ${inYear.length && JApp.views.book ? `<button class="btn soft yb-btn" data-book="${y}">${icon('book')}Make ${y}'s book</button>` : ''}
    </div>${html}`;
  }
  function paintCalDay() {
    const el = $('cal-day'); if (!el) return;
    if (!S.calSel || S.calMode !== 'month') { el.innerHTML = ''; return; }
    const d = S.calSel, list = dayEntries(d), future = d > today();
    el.innerHTML = `<h2>${esc(C.longDate(d, true))}</h2>
      ${list.map(e => card(e)).join('') || `<p class="count">${future ? 'This day hasn\'t happened yet.' : 'Nothing written this day.'}</p>`}
      ${future ? '' : `<button class="btn soft" id="cal-write" style="margin-top:6px">${icon('pen')}${list.length ? 'Another page for this day' : 'Write for this day'}</button>`}`;
    el.onclick = ev => {
      const c = ev.target.closest('[data-open]'); if (c) { openEntry(c.dataset.open); return; }
      if (ev.target.closest('#cal-write')) { newDraft(d); go('write'); }
    };
  }

  /* ═════════════ Settings ═════════════ */
  function paintSettings() {
    const t = today(), s = C.stats(entries(), t), pr = ST.prefs();
    const theme = pr.theme || 'auto', font = pr.font || 'book', size = pr.size || 19, g = goal();
    const longest = s.longest && byId(s.longest.id);
    const SW = { auto: ['#f4efe6', '#0c181b'], paper: ['#f4efe6', '#fbf8f2'], dusk: ['#efe3df', '#f9f2ef'], night: ['#0c181b', '#112228'] };
    const ink = { auto: '#7a8a84', paper: '#c9c0ae', dusk: '#cdb7bd', night: '#2b4a4e' };
    $('view').innerHTML = `<section class="set">
      <div class="lib-head"><h1 class="h1">Settings</h1></div>
      <div class="group"><h2>Your journal</h2><p class="sub">Every page here is also in Catching Days → Journal.</p>
        <div class="stats">
          <div><b>${fmtN(s.entries)}</b><span>pages</span></div>
          <div><b>${fmtN(s.words)}</b><span>words in all</span></div>
          <div><b>${fmtN(s.days)}</b><span>days written</span></div>
          <div><b>${s.current}</b><span>day streak now</span></div>
          <div><b>${s.best}</b><span>best streak</span></div>
          <div><b>${fmtN(s.month)}</b><span>words this month</span></div>
        </div>
        ${longest ? `<p class="sub" style="margin:16px 0 0">Your longest page: <a class="link" href="#" data-open="${longest.id}">${esc(longest.title || shortDate(longest.date))}</a>, ${fmtN(s.longest.words)} words.</p>` : ''}
      </div>
      <div class="group"><h2>Look</h2><p class="sub">Just for this device.</p>
        <div class="opt-row" id="themes">${['auto', 'paper', 'dusk', 'night'].map(k => `<button class="swatch ${theme === k ? 'on' : ''}" data-theme="${k}">
          <div class="sw" style="background:${k === 'auto' ? `linear-gradient(135deg,${SW.auto[0]} 50%,${SW.auto[1]} 50%)` : SW[k][0]}"><i style="background:${ink[k]}"></i><i style="background:${ink[k]}"></i><i style="background:${ink[k]}"></i></div>
          ${k === 'auto' ? 'Match device' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
        <div class="opt-row" id="faces" style="margin-top:16px">
          <button class="facebtn ${font === 'book' ? 'on' : ''}" data-font="book"><b style="font-family:var(--book)">Aa</b><span>Book · Newsreader</span></button>
          <button class="facebtn ${font === 'clean' ? 'on' : ''}" data-font="clean"><b style="font-family:var(--sans)">Aa</b><span>Clean · Outfit</span></button>
          <button class="facebtn ${font === 'type' ? 'on' : ''}" data-font="type"><b style="font-family:var(--type)">Aa</b><span>Typewriter</span></button>
        </div>
        <label class="toggle" style="border:0;cursor:default"><div><b>Text size</b><span id="size-lbl">${size}px</span></div></label>
        <input type="range" class="range" id="size" min="15" max="25" step="1" value="${size}">
      </div>
      <div class="group"><h2>Writing</h2><p class="sub">The daily goal travels with your journal to your other devices.</p>
        <b style="font-weight:500">Daily word goal</b>
        <div class="opt-row" id="goals" style="margin:10px 0 14px">${GOALS.map(n => `<button class="chip ${g === n ? 'on' : ''}" data-goal="${n}">${n ? fmtN(n) : 'Off'}</button>`).join('')}</div>
        ${toggle('spark', 'Daily spark', 'A prompt and your memories on an empty page', pref('spark', true) !== false)}
        ${toggle('typewriter', 'Typewriter scrolling', 'Keeps the line you are writing near the middle of the screen', pref('typewriter', true) !== false)}
        ${toggle('fade', 'Quiet while typing', 'Menus fade away as you write and come back when you move the mouse', pref('fade', true) !== false)}
        ${toggle('fullscreen', 'Focus mode goes full screen', 'On computers', pref('fullscreen', true) !== false)}
      </div>
      ${(JApp.hooks.settings || []).map(fn => fn()).join('')}
      <div class="group"><h2>Saving and sync</h2>${syncHTML()}</div>
      <div class="group"><h2>Keep a copy</h2><p class="sub">Every page as one Markdown file: readable anywhere, forever. Photos stay in the app. Or make a book of a year's pages, with its photos, to print or save as a PDF.</p>
        <div class="row"><button class="btn soft" id="export-md">${icon('down')}Download as Markdown</button>
        ${JApp.views.book ? `<button class="btn soft" id="export-book">${icon('book')}Make a year book</button>` : ''}
        <a class="btn ghost" href="../catching-days.html">Open Catching Days</a></div></div>
    </section>`;
    const v = $('view');
    v.querySelector('#themes').onclick = ev => { const b = ev.target.closest('[data-theme]'); if (b) { ST.setPrefs({ theme: b.dataset.theme }); applyLook(); paintSettings(); } };
    v.querySelector('#faces').onclick = ev => { const b = ev.target.closest('[data-font]'); if (b) { ST.setPrefs({ font: b.dataset.font }); applyLook(); paintSettings(); } };
    $('size').oninput = () => { ST.setPrefs({ size: +$('size').value }); $('size-lbl').textContent = $('size').value + 'px'; applyLook(); };
    v.querySelector('#goals').onclick = ev => { const b = ev.target.closest('[data-goal]'); if (b) { J().goal = +b.dataset.goal; ST.save(); paintSettings(); } };
    v.querySelectorAll('[data-pref]').forEach(el => el.onclick = () => { const k = el.dataset.pref; ST.setPrefs({ [k]: pref(k, true) === false }); paintSettings(); });
    $('export-md').onclick = exportMd;
    if ($('export-book')) $('export-book').onclick = () => { S.bookYear = null; go('book'); };
    v.onclick = ev => { const a = ev.target.closest('[data-open]'); if (a) { ev.preventDefault(); openEntry(a.dataset.open); } };
    bindSync();
    (JApp.hooks.bindSettings || []).forEach(fn => fn());
  }
  function toggle(k, title, sub, on) {
    return `<div class="toggle" data-pref="${k}" role="switch" aria-checked="${on}" tabindex="0"><div><b>${esc(title)}</b><span>${esc(sub)}</span></div><span class="switch ${on ? 'on' : ''}"></span></div>`;
  }
  function syncHTML() {
    if (ST.MODE === 'server') return !ST.fileOk ? `<div class="sync-line"><i class="warn"></i>Not saving to disk right now</div>
      <p class="sub" style="margin:0">New pages are only in this browser until <code>focus-data.json</code> can be written again.</p>` : `<div class="sync-line"><i class="ok"></i>Saving to <code>focus-data.json</code> on this computer</div>
      <p class="sub" style="margin:0">The same file Catching Days uses, so both always agree.</p>`;
    if (ST.MODE === 'file') return `<div class="sync-line"><i class="warn"></i>Nothing can be saved here</div>
      <p class="sub" style="margin:0">This page was opened straight from the disk. Start Catching Days with its launcher and open the Journal from there.</p>`;
    const st = ST.sync.state();
    if (!st || !st.connected) return `<p class="sub">Pages are kept in this browser. Turn on cloud sync to carry them to your other devices, through the same private GitHub repository as Catching Days.</p>
      <p class="sub">In Catching Days on a device that already syncs, open <b>Settings → Cloud sync → Copy setup code</b>, then paste it here.</p>
      <input class="field" id="sync-code" placeholder="RLS1…" autocomplete="off" autocapitalize="off" spellcheck="false">
      <div class="row" style="margin-top:10px"><button class="btn primary" id="sync-go">${icon('cloud')}Connect</button></div>
      <p class="sub" id="sync-msg" style="margin:10px 0 0;color:var(--koi)"></p>`;
    const dot = st.status === 'ok' ? 'ok' : (st.status === 'error' || st.status === 'auth' || st.status === 'offline' || st.status === 'review') ? 'warn' : '';
    const words = { ok: 'Up to date', syncing: 'Syncing…', offline: 'Offline: pages are safe here and sync when you are back', auth: 'Needs attention', error: 'Needs attention', review: 'Paused: open Catching Days to review a large change', idle: 'Connected' };
    return `<div class="sync-line"><i class="${dot}"></i>${esc(words[st.status] || 'Connected')}${st.lastSyncAt ? ` · synced ${esc(ago(st.lastSyncAt))}` : ''}</div>
      ${st.message && st.status !== 'ok' ? `<p class="sub">${esc(st.message)}</p>` : ''}
      <p class="sub">Syncing with <code>${esc(st.repo)}</code>, the same as Catching Days.</p>
      <div class="row"><button class="btn soft" id="sync-now">${icon('cloud')}Sync now</button></div>`;
  }
  function ago(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    return s < 10 ? 'just now' : s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(ms).toLocaleDateString();
  }
  function bindSync() {
    if ($('sync-go')) $('sync-go').onclick = () => {
      $('sync-go').disabled = true; $('sync-msg').textContent = '';
      ST.sync.connectCode($('sync-code').value.trim()).then(() => { toast('Sync connected'); paintSettings(); },
        e => { $('sync-go').disabled = false; $('sync-msg').textContent = (e && e.message) || 'Could not connect.'; });
    };
    if ($('sync-now')) $('sync-now').onclick = () => { $('sync-now').disabled = true; ST.sync.now().then(() => S.view === 'settings' && paintSettings()); };
  }
  function exportMd() {
    const t = today();
    const ai = C.actIndex(C.cats(db()));
    const md = C.toMarkdown(entries(), { title: 'Journal · Catching Days', exportedOn: t, tagName, actName: a => (ai[a] || {}).name });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `journal-${t}.md`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Journal downloaded');
  }
  function applyLook() {
    const pr = ST.prefs(), root = document.documentElement;
    let t = pr.theme || 'auto';
    if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper';
    root.dataset.theme = t; root.dataset.font = pr.font || 'book';
    root.style.setProperty('--fs', (pr.size || (innerWidth <= 760 ? 18 : 19)) + 'px');
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    const meta = document.querySelector('meta[name=theme-color]'); if (meta && bg) meta.content = bg;
    grow();
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);

  /* ── sheets ── */
  let guard = null;                       // a sheet holding unsaved work asks before a stray tap closes it
  const askClose = () => { if (!guard || guard()) closeSheet(); };
  function sheet(html, bind) {
    const sh = $('sheet');
    closeSheet();
    sh.className = 'sheet';
    sh.innerHTML = `<div class="box">${html}</div>`;
    sh.onclick = ev => { if (ev.target === sh) askClose(); };
    if (bind) bind(sh.firstChild);
    const f = sh.querySelector('input,button'); if (f && !matchMedia('(pointer:coarse)').matches) f.focus();
  }
  function closeSheet() {
    guard = null;
    const sh = $('sheet');
    if (sh.galleryKey) document.removeEventListener('keydown', sh.galleryKey);
    sh.galleryKey = sh.onclick = sh.ontouchstart = sh.ontouchend = null;
    sh.className = 'sheet hide';
    sh.replaceChildren();
  }

  /* ── wiring ── */
  $('rail').onclick = ev => {
    const b = ev.target.closest('[data-v]'); if (!b) return;
    if (b.dataset.v === 'write') {
      /* today's page, unless you were in the middle of writing another one */
      const p = page(), mid = p && !S.reading && (p.date === today() || Date.now() - lastInput < 6e5);
      if (S.view === 'write' || !mid) openToday();
      go('write');
    }
    else go(b.dataset.v);
  };
  /* the chrome comes back as soon as you reach for the mouse */
  let mx = 0, my = 0;
  document.addEventListener('mousemove', e => {
    if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 8) $('app').classList.remove('typing');
    mx = e.clientX; my = e.clientY;
  });
  document.addEventListener('touchstart', e => { if (!e.target.closest('textarea,input')) $('app').classList.remove('typing'); }, { passive: true });
  document.addEventListener('focusout', e => { if (e.target.id === 'w-body') setTimeout(() => { if (document.activeElement !== $('w-body')) $('app').classList.remove('typing'); }, 200); });
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if ((e.key === ' ' || e.key === 'Enter') && e.target.matches && e.target.matches('[role=switch]')) { e.preventDefault(); e.target.click(); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && !e.altKey && S.view === 'write' && S.reading && $('sheet').classList.contains('hide') && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
      const to = beside()[e.key === 'ArrowLeft' ? 0 : 1]; if (to) openEntry(to.id, true, 'replace'); return;
    }
    if (e.key === 'Escape') {
      if (!$('sheet').classList.contains('hide')) { askClose(); return; }
      const ms = document.querySelector('.milestone'); if (ms) { ms.click(); return; }
      if (S.focus) { exitFocus(); return; }
    }
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (S.view !== 'entries') go('entries'); setTimeout(() => { const q = $('q'); if (q) { q.focus(); q.select(); } }, 0); }
    else if (mod && e.key === '.') { e.preventDefault(); if (S.view !== 'write') go('write'); S.focus ? exitFocus() : enterFocus(); }
    else if (mod && e.key.toLowerCase() === 'e' && S.view === 'write' && cur()) { e.preventDefault(); toggleRead(); }
    else if (e.altKey && e.code === 'KeyN') { e.preventDefault(); if (S.view !== 'write' || cur()) { newDraft(S.view === 'write' ? page().date : today()); go('write'); focusEnd(); } }
  });
  window.addEventListener('resize', () => grow());

  /* another tab or the cloud changed the journal */
  ST.on('external', why => {
    if (why === 'erase') { S.entryId = null; S.draft = null; S.made.clear(); openToday(); render(); return; }
    if (S.view !== 'write') {
      const q = document.activeElement && document.activeElement.id === 'q';
      if (document.querySelector('.lt-compose,.lt-read')) paintRail();       // a letter being written or read stays as it is
      else if (S.view === 'entries' && q) paintList(); else if (S.view !== 'settings' || !document.activeElement || document.activeElement.tagName !== 'INPUT') render();
      return;
    }
    const typing = document.activeElement && (document.activeElement.id === 'w-body' || document.activeElement.id === 'w-title');
    /* the page you're on was deleted elsewhere. Mid-sentence, what's on screen
       stays as a new page so no typing is lost; otherwise the delete stands. */
    if (S.entryId && !cur()) {
      if (typing && Date.now() - lastInput < 10000) {
        const ta = $('w-body'), ti = $('w-title');
        S.draft = { date: today(), title: ti ? ti.value : '', body: ta ? ta.value : '', mood: null, tagId: null, photos: [], star: false };
        S.entryId = null;
        if (written(S.draft)) commit();
      } else { S.entryId = null; openToday(); paintWrite(); return; }
    }
    if (!typing && $('sheet').classList.contains('hide')) paintWrite();
    else { paintRail(); updateCount(); }
  });
  ST.on('error', msg => toast(msg));
  /* the save file can't be written: say so, and stay up until it can */
  function paintDisk() {
    let el = $('nodisk');
    const sv = $('saved'); if (sv && cur()) sv.textContent = savedWord();
    if (S.view === 'settings') paintSettings();
    if (!ST.SERVER || ST.fileOk) { if (el) { el.remove(); toast('Saving to disk again'); } return; }
    if (!el) { el = document.createElement('div'); el.id = 'nodisk'; el.className = 'nodisk'; el.setAttribute('role', 'alert'); $('app').before(el); }
    el.innerHTML = ST.fileWhy === 'bad'
      ? '<b>The save file can\'t be read.</b> Your pages are kept in this browser. Open Catching Days and it will repair the file. <a class="link" href="../catching-days.html">Open Catching Days</a>'
      : '<b>Not saving to disk.</b> The little server behind the Journal isn\'t answering, so new pages are only in this browser. Open it with its launcher again and they go into the file by themselves. <button>Try again</button>';
    const b = el.querySelector('button'); if (b) b.onclick = () => { b.disabled = true; ST.retryFile().then(() => { b.disabled = false; }); };
  }
  ST.on('file', paintDisk);
  ST.on('sync', () => { if (S.view === 'settings' && !(document.activeElement && document.activeElement.id === 'sync-code')) paintSettings(); });

  /* midnight: a blank page becomes the new day's. So does a window left open on
     yesterday's page, once you've been away from it for half an hour. */
  let lastDay = null, hiddenAt = 0;
  function newDay() {
    const t = today();
    if (lastDay && t !== lastDay) {
      const p = S.view === 'write' && $('sheet').classList.contains('hide') ? page() : null;
      if (p && p.date === lastDay && !cur() && !written(p)) { p.date = t; paintWrite(); }
      else if (p && p.date === lastDay && cur() && !S.reading && Date.now() - lastInput > 30 * 6e4) { openToday(); keepPlace(); paintWrite(); window.scrollTo(0, 0); }
      else if (S.view === 'calendar') render();
      paintRail();
      lastDay = t; return true;
    }
    lastDay = t;
  }
  setInterval(newDay, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    /* back after a while: "Good morning" may be out of date */
    if (!newDay() && Date.now() - hiddenAt > 36e5 && S.view === 'write' && !written(page() || {}) && $('sheet').classList.contains('hide')) paintWrite();
  });

  /* ── for the other journal files (letters, insights, recap, lock, voice, reminder) ── */
  const JApp = window.JApp = {
    S, C, P, ST, $, esc, db, today, tz, hour, uid, icon, lotus, toast, sheet, closeSheet, askClose, guardSheet: fn => { guard = fn; }, go, render, paintRail,
    plural, fmtN, shortDate, moodHex, tags, tag, entries, byId, written, openEntry, newDraft, page, edit, focusEnd, grow,
    afterType: () => afterType(), updateCount: () => updateCount(), libSeg, bindLibSeg, cur, applyLook, bloom, ripple, emptyState, pref, applyTemplate,
    views: {}, hooks: { gone: [], rail: [], spark: [], tools: [], bindWrite: [], start: [], settings: [], bindSettings: [] }
  };

  /* ── start ── */
  applyLook();
  function hashPlace() {
    const h = (location.hash || '').slice(1);
    if (h === 'insights') return { v: 'calendar', cal: 'insights' };
    return { v: ['entries', 'calendar', 'settings', 'letters', 'recap', 'book', 'gallery', 'highlights', 'year', 'paths'].indexOf(h) >= 0 ? h : 'write' };
  }
  { const h = hashPlace(); S.view = h.v; if (h.cal) S.calMode = h.cal; }
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  document.addEventListener('DOMContentLoaded', () => ST.ready.then(() => {
    lastDay = today();
    openToday();
    render();
    keepPlace();
    if (!ST.fileOk) paintDisk();
    JApp.hooks.start.forEach(fn => fn());
  }));
  if (ST.MODE === 'hosted' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('../sw.js').catch(() => {}); });
  }
})();
