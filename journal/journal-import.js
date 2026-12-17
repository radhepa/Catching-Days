/* journal-import.js · Catching Days Journal · bring pages in
   Markdown or text files from anywhere: this app's own Markdown export,
   notes with a date heading per day, or a folder of dated files. Shows what
   it found before it adds anything, and skips pages you already have (same
   day, same words), so importing the same file twice does nothing. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, esc, icon, plural } = A;

  const fileDate = f => (f.lastModified ? C.dayKey(f.lastModified, A.tz()) : A.today());
  const same = (a, b) => a.date === b.date && String(a.body || '').trim() === String(b.body || '').trim();

  function pick() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.md,.markdown,.txt,text/markdown,text/plain'; inp.multiple = true;
    inp.onchange = () => read([...inp.files]);
    inp.click();
  }
  function read(files) {
    if (!files.length) return;
    Promise.all(files.map(f => f.text().then(t => C.parseImport(t, { name: f.name, today: A.today(), fileDate: fileDate(f) }))))
      .then(lists => preview(lists.flat(), files.length))
      .catch(() => A.toast('Those files couldn\'t be read'));
  }
  function preview(found, nFiles) {
    const have = A.entries();
    const fresh = found.filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !have.some(e => same(e, p))).sort((a, b) => a.date.localeCompare(b.date));
    const dupes = found.length - fresh.length;
    if (!found.length) { A.toast('No pages found in ' + (nFiles === 1 ? 'that file' : 'those files')); return; }
    const dates = fresh.map(p => p.date).sort();
    A.sheet(`<h2>${fresh.length ? 'Import ' + plural(fresh.length, 'page') + '?' : 'Nothing new to import'}</h2>
      <p class="sub">${esc(plural(found.length, 'page'))} found in ${plural(nFiles, 'file')}${fresh.length ? `, from ${esc(A.shortDate(dates[0]))} to ${esc(A.shortDate(dates[dates.length - 1]))}` : ''}.${dupes ? ` ${dupes === 1 ? 'One is' : dupes + ' are'} already in your journal and won't be added again.` : ''}</p>
      ${fresh.length ? `<div class="imp-list">${fresh.slice(0, 6).map(p => `<div><b>${esc(A.shortDate(p.date))}</b><span>${esc(p.title || C.snippet(p, '', 70))}</span></div>`).join('')}${fresh.length > 6 ? `<div class="more">and ${fresh.length - 6} more</div>` : ''}</div>` : ''}
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="imp-no">${fresh.length ? 'Cancel' : 'Close'}</button>
        ${fresh.length ? `<button class="btn primary" id="imp-yes">${icon('down')}Import</button>` : ''}</div>`, box => {
      box.querySelector('#imp-no').onclick = A.closeSheet;
      const yes = box.querySelector('#imp-yes');
      if (yes) yes.onclick = () => {
        const byName = n => (A.tags().find(t => t.name.toLowerCase() === String(n || '').toLowerCase()) || {}).id || null;
        const now = Date.now();
        fresh.forEach((p, i) => {
          const e = { id: A.uid(), mood: p.mood || null, tagId: byName(p.tagName) || (p.mood ? 'daily' : null), title: p.title || '', body: p.body || '',
            date: p.date, createdAt: now + i, photos: [], sessionId: null, bioEntryId: null, acts: [], imported: now };
          if (p.star) e.star = true;
          if (p.place) e.place = p.place;
          if (p.actNames && p.actNames.length) {
            const idx = C.actIndex(C.cats(A.db())), by = {};
            Object.keys(idx).forEach(id => { by[idx[id].name.toLowerCase()] = id; });
            e.acts = p.actNames.map(n => by[n.toLowerCase()]).filter(Boolean);
          }
          A.entries().push(e);
        });
        A.ST.save(); A.closeSheet();
        A.toast(plural(fresh.length, 'page') + ' imported');
        A.render();
      };
    });
  }

  A.hooks.bindSettings.push(() => {
    const ex = document.getElementById('export-md'); if (!ex || document.getElementById('import-md')) return;
    const b = document.createElement('button');
    b.className = 'btn soft'; b.id = 'import-md'; b.innerHTML = icon('plus') + 'Import pages';
    b.title = 'Markdown or text files: this app\'s export, notes with a date heading per day, or files named by date';
    b.onclick = pick;
    ex.after(b);
  });
  A.importer = { read, preview };
})();
