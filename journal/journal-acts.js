/* journal-acts.js · Catching Days Journal · what the day was made of
   A quick check-in beside the words: tap the things the day held (slept
   well, a walk, cooking, rain) and they stay with the page. The lists are
   Catching Days' own Journal activities (db.journalCats), so a tick here is
   a tick there. Over time Insights shows which ones go with your better days.
   A page with only ticks still counts: some days a check-in is all there is. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural } = A;

  /* the lists, written into the save only when you change them */
  const cats = () => C.cats(A.db());
  function own() {
    const db = A.db();
    if (!Array.isArray(db.journalCats)) db.journalCats = C.defaultCats();
    return db.journalCats;
  }
  const index = () => C.actIndex(cats());
  const names = e => { const ix = index(); return (e && e.acts || []).map(a => ix[a]).filter(Boolean); };

  function toolHTML() {
    const n = names(A.page()).length;
    return `<button class="chip ${n ? 'has' : ''}" id="w-acts" title="What was the day made of?">${icon('acts')}Activities${n ? `<span class="n">${n}</span>` : ''}</button>`;
  }
  function metaHTML() {
    const p = A.page(), list = names(p);
    if (!list.length) return '';
    const ro = S.reading;
    return list.map(x => `<${ro ? 'span' : 'button'} class="act-pill" ${ro ? '' : 'data-acts="1"'} title="${esc(x.cat)}">${esc(x.name)}</${ro ? 'span' : 'button'}>`).join('');
  }
  function paintMeta() {
    const m = $('w-meta-acts'); if (m) m.innerHTML = metaHTML();
    const t = $('w-acts'); if (t) t.outerHTML = toolHTML();
    bindTool();
    const meta = $('w-meta'); if (meta) meta.classList.toggle('on', !!meta.textContent.trim() || !!meta.querySelector('.act-pill,.wx-pill'));
  }
  function bindTool() { const b = $('w-acts'); if (b) b.onclick = open; }

  function toggle(id) {
    const p = A.page(), a = (p.acts || []).slice(), i = a.indexOf(id);
    if (i >= 0) a.splice(i, 1); else a.push(id);
    A.edit('acts', a);
    paintMeta();
    const saved = $('saved'); if (saved && A.page() && A.entries().indexOf(A.page()) >= 0) saved.textContent = 'Saved';
  }
  /* used on how many pages, for the "are you sure" */
  const usedOn = ids => A.entries().filter(e => (e.acts || []).some(a => ids.indexOf(a) >= 0)).length;
  function strip(ids) { A.entries().forEach(e => { if (Array.isArray(e.acts) && e.acts.some(a => ids.indexOf(a) >= 0)) e.acts = e.acts.filter(a => ids.indexOf(a) < 0); }); }

  function open() {
    let editing = false;
    A.sheet('<div class="acts" id="acts-box"></div>', box => {
      box.parentNode.classList.add('acts-sheet');
      const root = box.querySelector('#acts-box');
      const paint = () => {
        const on = A.page().acts || [], list = cats();
        root.innerHTML = `<div class="acts-head"><h2>What was the day made of?</h2>
            <p class="sub">${editing ? 'Add your own, or take away what you never use. Changes show in Catching Days too.' : 'Tap any that fit. Insights shows which ones go with your better days.'}</p></div>
          <div class="ag-list">${list.map(c => `<div class="ag" data-cat="${esc(c.id)}">
            <div class="ag-n"><span>${esc(c.name)}</span>${editing ? `<button class="x" data-delcat="${esc(c.id)}" title="Remove ${esc(c.name)}" aria-label="Remove ${esc(c.name)}">${icon('x')}</button>` : ''}</div>
            <div class="ag-items">${(c.items || []).map(it => editing
              ? `<span class="chip ag-it edit">${esc(it.name)}<button class="x" data-del="${esc(it.id)}" data-cat="${esc(c.id)}" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></span>`
              : `<button class="chip ag-it ${on.indexOf(it.id) >= 0 ? 'on' : ''}" data-act="${esc(it.id)}" aria-pressed="${on.indexOf(it.id) >= 0}">${esc(it.name)}</button>`).join('')}
              ${editing ? `<input class="ag-add" data-add="${esc(c.id)}" placeholder="+ add" maxlength="24" autocomplete="off" aria-label="Add to ${esc(c.name)}">` : ''}</div></div>`).join('')
            || '<p class="count">No lists yet. Add one below.</p>'}
            ${editing ? `<div class="ag ag-new"><input id="ag-newcat" placeholder="A new list, like Work or People" maxlength="24" autocomplete="off"><button class="btn soft" id="ag-newcat-go">${icon('plus')}Add list</button></div>` : ''}</div>
          <div class="row acts-foot"><button class="btn ghost" id="acts-edit">${editing ? 'Back to ticking' : 'Edit lists'}</button><span class="grow"></span>
            <span class="count">${on.length ? plural(on.length, 'thing') + ' ticked' : ''}</span>
            <button class="btn primary" id="acts-done">Done</button></div>`;
      };
      paint();
      root.onclick = ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.act) { toggle(b.dataset.act); paint(); return; }
        if (b.id === 'acts-done') { A.closeSheet(); A.render(); return; }
        if (b.id === 'acts-edit') { editing = !editing; paint(); return; }
        if (b.dataset.del) {
          const c = own().find(x => x.id === b.dataset.cat), it = c && c.items.find(x => x.id === b.dataset.del); if (!it) return;
          const n = usedOn([it.id]);
          if (n && !confirm(`Remove ${it.name}? It comes off ${plural(n, 'page')} too. Your writing stays.`)) return;
          c.items = c.items.filter(x => x.id !== it.id); strip([it.id]); A.ST.save(); paint(); paintMeta(); return;
        }
        if (b.dataset.delcat) {
          const c = own().find(x => x.id === b.dataset.delcat); if (!c) return;
          const ids = (c.items || []).map(x => x.id), n = usedOn(ids);
          if ((c.items || []).length && !confirm(`Remove ${c.name} and its ${plural(c.items.length, 'activity').replace('activitys', 'activities')}?${n ? ` They come off ${plural(n, 'page')} too.` : ''} Your writing stays.`)) return;
          A.db().journalCats = own().filter(x => x !== c); strip(ids); A.ST.save(); paint(); paintMeta(); return;
        }
        if (b.id === 'ag-newcat-go') addCat();
      };
      const addCat = () => {
        const inp = root.querySelector('#ag-newcat'), name = inp.value.trim(); if (!name) return;
        if (own().some(c => c.name.toLowerCase() === name.toLowerCase())) { A.toast('That list is already there'); return; }
        own().push({ id: A.uid(), name, items: [] }); A.ST.save(); paint();
        const ni = root.querySelector('.ag:nth-last-child(2) .ag-add'); if (ni) ni.focus();
      };
      root.onkeydown = ev => {
        if (ev.key !== 'Enter') return;
        const t = ev.target;
        if (t.id === 'ag-newcat') { ev.preventDefault(); addCat(); return; }
        if (!t.dataset.add) return;
        ev.preventDefault();
        const c = own().find(x => x.id === t.dataset.add), name = t.value.trim(); if (!c || !name) return;
        if (c.items.some(x => x.name.toLowerCase() === name.toLowerCase())) { A.toast('Already in ' + c.name); return; }
        c.items.push({ id: A.uid(), name }); A.ST.save(); paint();
        const again = root.querySelector(`[data-add="${CSS.escape(c.id)}"]`); if (again) again.focus();
      };
    });
  }

  /* ── Insights: what the days are made of, and what goes with the better ones ── */
  function insightsHTML(list) {
    const cl = cats(), top = C.topActs(list, cl, 10), lift = C.actLift(list, cl, 3);
    if (!top.length) return `<div class="group"><h2>What goes with your better days</h2>
      <p class="sub">Tap <b>Activities</b> on a page to note what the day held: sleep, a walk, friends, the weather. After a couple of weeks with a mood on each day, this shows which ones come with your better days.</p></div>`;
    const up = lift.items.filter(x => x.diff >= 0.3).slice(0, 5), down = lift.items.filter(x => x.diff <= -0.3).reverse().slice(0, 5);
    const max = Math.max(0.5, ...lift.items.map(x => Math.abs(x.diff)));
    const row = (x, cls) => `<div class="hrow lift ${cls}" data-act="${esc(x.id)}" role="link" tabindex="0"
        data-tip="${esc(`${plural(x.n, 'day')} with ${x.name}: mostly ${x.withLabel} (${x.with.toFixed(1)} of 5). The other ${plural(x.rest, 'day')}: ${x.withoutLabel} (${x.without.toFixed(1)}). Tap to read them`)}">
        <span class="hl">${esc(x.name)}</span>
        <span class="ht-track"><i style="width:${(Math.abs(x.diff) / max) * 100}%"></i></span>
        <span class="hv">${x.diff > 0 ? '+' : '−'}${Math.abs(x.diff).toFixed(1)}</span></div>`;
    const tmax = Math.max(1, ...top.map(x => x.n));
    return `<div class="group" id="ins-acts"><h2>What goes with your better days</h2>
      ${lift.items.length ? `<p class="sub">How much higher (or lower) your mood ran on days with each activity, on a five-point scale, against the days without it. It shows what comes together, not what causes what.</p>
        <div class="lift-two">
          <div><h3 class="lift-h up">Come with better days</h3>${up.length ? `<div class="hrows">${up.map(x => row(x, 'up')).join('')}</div>` : '<p class="count">Nothing stands out yet.</p>'}</div>
          <div><h3 class="lift-h down">Come with harder days</h3>${down.length ? `<div class="hrows">${down.map(x => row(x, 'down')).join('')}</div>` : '<p class="count">Nothing stands out yet.</p>'}</div>
        </div>
        <details class="nums"><summary>See the numbers</summary><table><thead><tr><th>Activity</th><th>Days with</th><th>Mood with</th><th>Mood without</th><th>Difference</th></tr></thead>
          <tbody>${lift.items.map(x => `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${x.with.toFixed(1)} ${esc(x.withLabel)}</td><td>${x.without.toFixed(1)} ${esc(x.withoutLabel)}</td><td>${x.diff > 0 ? '+' : ''}${x.diff.toFixed(1)}</td></tr>`).join('')}</tbody></table></details>`
      : `<p class="sub">Each activity needs three days with a mood, and three without, before it says anything. ${plural(lift.days, 'day')} with a mood so far.</p>`}
      <h3 class="lift-h" style="margin-top:22px">What your days are made of</h3>
      <div class="hrows">${top.map(x => `<div class="hrow" data-act="${esc(x.id)}" role="link" tabindex="0" data-tip="${esc(`${x.name}: ${plural(x.n, 'day')}. Tap to read them`)}">
        <span class="hl">${esc(x.name)}</span><span class="ht-track"><i style="width:${(x.n / tmax) * 100}%"></i></span><span class="hv">${x.n}</span></div>`).join('')}</div>
    </div>`;
  }
  function bindInsights() {
    const g = $('ins-acts'); if (!g) return;
    const go = r => { if (r) { S.q = ''; S.f = { act: r.dataset.act }; A.go('entries'); } };
    g.onclick = ev => go(ev.target.closest('[data-act]'));
    g.onkeydown = ev => { if (ev.key === 'Enter') go(ev.target.closest('[data-act]')); };
  }

  A.hooks.tools.push(toolHTML);
  A.hooks.bindWrite.push(() => {
    bindTool(); paintMeta();
    const m = $('w-meta-acts'); if (m) m.onclick = ev => { if (ev.target.closest('[data-acts]')) open(); };
  });
  A.acts = { open, names, paintMeta, insightsHTML, bindInsights, toggle };
})();
