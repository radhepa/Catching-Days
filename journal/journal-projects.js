/* journal-projects.js · Catching Days Journal · your projects and finished tasks
   The Journal and Catching Days share one save, so a page can be about a
   project: tap Projects on the page to link it (e.projects, a list of project
   ids), and it shows on that project's Timeline in Catching Days. The same
   sheet lists what you finished that day (tasks, project cards, milestones)
   so you can write a line about each. Catching Days links here with
   ?project=<id> (a new page about that project) or ?open=<entry id>. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon, plural } = A;

  const projects = () => (Array.isArray(A.db().projects) ? A.db().projects : []);
  const proj = id => projects().find(p => p.id === id) || null;
  const linked = p => (p && p.projects || []).filter(proj);
  const done = date => C.doneOn(A.db(), date, A.tz());
  const KIND = { task: 'Task', card: 'Card', milestone: 'Milestone' };
  const line = x => (x.kind === 'milestone' ? '★ Milestone: ' : '✓ ') + x.title;
  const onPage = x => (A.page().body || '').indexOf(line(x)) >= 0;

  function toolHTML() {
    const n = linked(A.page()).length;
    if (!projects().length && !done(A.page().date).length) return '';
    return `<button class="chip ${n ? 'has' : ''}" id="w-proj" title="Link this page to a project, or write about what you finished">${icon('layers')}Projects${n ? `<span class="n">${n}</span>` : ''}</button>`;
  }
  function metaHTML() {
    return linked(A.page()).map(id => `<${S.reading ? 'span' : 'button'} class="act-pill pj-pill" ${S.reading ? '' : 'data-pj="1"'}><i style="background:${esc(proj(id).color || '#2f7a74')}"></i>${esc(proj(id).name)}</${S.reading ? 'span' : 'button'}>`).join('');
  }
  function paintMeta() {
    const m = $('w-meta-pj'); if (m) m.innerHTML = metaHTML();
    const t = $('w-proj'); if (t) t.outerHTML = toolHTML();
    bindTool();
  }
  function bindTool() { const b = $('w-proj'); if (b) b.onclick = open; }

  function link(id, on) {
    const ids = (A.page().projects || []).slice(), i = ids.indexOf(id);
    if (on === undefined) on = i < 0;
    if (on && i < 0) ids.push(id); else if (!on && i >= 0) ids.splice(i, 1); else return;
    A.edit('projects', ids);
  }
  function writeAbout(x) {
    if (S.reading) S.reading = false;
    const body = (A.page().body || '').replace(/\s+$/, '');
    A.edit('body', (body ? body + '\n\n' : '') + line(x) + ' ');
    if (x.projectId && proj(x.projectId)) link(x.projectId, true);
  }

  function open() {
    A.sheet('<div class="acts" id="pj-box"></div>', box => {
      box.parentNode.classList.add('acts-sheet');
      const root = box.querySelector('#pj-box');
      const paint = () => {
        const p = A.page(), on = p.projects || [], d = done(p.date);
        const list = projects().filter(x => x.status !== 'shipped' || on.indexOf(x.id) >= 0);
        const day = p.date === A.today() ? 'today' : 'on ' + A.shortDate(p.date);
        root.innerHTML = `<div class="acts-head"><h2>What is this page about?</h2>
            <p class="sub">Link it to a project and it shows on that project’s Timeline in Catching Days.</p></div>
          <div class="ag-list">
            <div class="ag"><div class="ag-n"><span>Your projects</span></div><div class="ag-items">${list.map(x => `<button class="chip ag-it ${on.indexOf(x.id) >= 0 ? 'on' : ''}" data-link="${esc(x.id)}" aria-pressed="${on.indexOf(x.id) >= 0}"><span class="dot" style="--c:${esc(x.color || '#2f7a74')}"></span>${esc(x.name)}</button>`).join('')
              || '<p class="count">No projects yet. Start one under Plan → Projects in Catching Days.</p>'}</div></div>
            <div class="ag"><div class="ag-n"><span>Finished ${esc(day)}</span></div>${d.length ? `<div class="pj-done">${d.map((x, i) => {
                const pr = x.projectId && proj(x.projectId), has = onPage(x);
                return `<div class="pj-row"><span class="k">${KIND[x.kind]}</span><span class="t">${esc(x.title)}${pr ? `<small>${esc(pr.name)}</small>` : ''}</span>
                  <button class="btn ${has ? 'ghost' : 'soft'}" data-about="${i}" ${has ? 'disabled' : ''}>${has ? 'On the page' : icon('pen') + 'Write about it'}</button></div>`;
              }).join('')}</div>` : `<p class="count">Nothing ticked off ${esc(day)} in Catching Days.</p>`}</div>
          </div>
          <div class="row acts-foot"><span class="count">${on.length ? plural(on.length, 'project') + ' linked' : ''}</span><span class="grow"></span>
            <button class="btn primary" id="pj-done">Done</button></div>`;
      };
      paint();
      root.onclick = ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.link) { link(b.dataset.link); paint(); paintMeta(); return; }
        if (b.dataset.about) { writeAbout(done(A.page().date)[+b.dataset.about]); A.closeSheet(); A.render(); A.focusEnd(); return; }
        if (b.id === 'pj-done') { A.closeSheet(); A.render(); }
      };
    });
  }

  /* an empty page on a day you finished things gets a nudge */
  A.hooks.spark.push(() => {
    const d = done(A.page().date).filter(x => !onPage(x));
    if (!d.length) return '';
    const names = d.slice(0, 3).map(x => x.title).join(', ') + (d.length > 3 ? ` and ${d.length - 3} more` : '');
    return `<button class="recap-arrived pj-arrived"><div><span class="eyebrow">From Catching Days</span>
      <b>You finished ${plural(d.length, 'thing')}: ${esc(names)}</b></div><span class="btn primary">Write about them</span></button>`;
  });
  A.hooks.tools.push(toolHTML);
  A.hooks.bindWrite.push(() => {
    const meta = $('w-meta'); if (meta && !$('w-meta-pj')) meta.insertAdjacentHTML('afterbegin', '<span id="w-meta-pj"></span>');
    bindTool(); paintMeta();
    const m = $('w-meta-pj'); if (m) m.onclick = ev => { if (ev.target.closest('[data-pj]')) open(); };
    const n = document.querySelector('.pj-arrived'); if (n) n.onclick = ev => { ev.stopPropagation(); open(); };
  });

  /* Entries: a chip per project that has pages */
  function filterHTML(all) {
    const n = {}; all.forEach(e => (e.projects || []).forEach(id => { n[id] = (n[id] || 0) + 1; }));
    const list = projects().filter(p => n[p.id]);
    return list.length ? '<span class="sep"></span>' + list.map(p => `<button class="chip ${S.f.project === p.id ? 'on' : ''}" data-fj="${esc(p.id)}" title="${plural(n[p.id], 'page')}"><span class="dot" style="--c:${esc(p.color || '#2f7a74')}"></span>${esc(p.name)}</button>`).join('') : '';
  }

  /* links in from Catching Days */
  A.hooks.start.push(() => {
    const u = new URL(location.href), pid = u.searchParams.get('project'), eid = u.searchParams.get('open');
    if (!pid && !eid) return;
    u.searchParams.delete('project'); u.searchParams.delete('open');
    try { history.replaceState(null, '', u.pathname + u.search); } catch (e) {}
    if (eid && A.byId(eid)) { A.openEntry(eid, true); return; }
    const p = pid && proj(pid); if (!p) return;
    const cur = A.page();
    /* today's page is still blank: use it, otherwise start another for today */
    if (A.written(cur) || cur.date !== A.today()) { A.newDraft(A.today()); }
    link(p.id, true);
    A.go('write'); A.focusEnd();
    A.toast('This page is linked to ' + p.name);
  });

  A.projects = { open, filterHTML, link };
})();
