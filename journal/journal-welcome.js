/* journal-welcome.js · Catching Days Journal · hello, and the keys
   The first time the Journal opens on a device, a short welcome: what this
   place is, a name for the greeting, a look to write in. After that it never
   comes back (the choice is kept on the device). Press ? anywhere outside
   the page, or open it from Settings, for every keyboard shortcut and the
   bits of formatting the page understands. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, $, esc, icon, plural } = A;
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const MOD = MAC ? '⌘' : 'Ctrl';
  const TOUCH = () => matchMedia('(pointer:coarse)').matches;

  /* ── first run ── */
  function welcome() {
    const n = A.entries().filter(A.written).length, s = A.db().settings || {};
    const look = (A.ST.prefs().theme) || 'auto';
    A.sheet(`<div class="wel">
      <img class="wel-icon" src="../icons/journal-192.png" alt="" width="72" height="72">
      <h2>Your journal</h2>
      <p class="sub">${n ? `Your ${plural(n, 'page')} from Catching Days ${n === 1 ? 'is' : 'are'} already here. This is the same journal, with nothing else on the screen.` : 'A quiet place to write, with nothing else on the screen.'}</p>
      <ul class="wel-list">
        <li>${icon('pen')}<span><b>It saves as you type.</b> No buttons, no drafts to lose.</span></li>
        <li>${icon('focus')}<span><b>Focus mode</b> leaves only the words. ${TOUCH() ? 'Tap the corners at the top of the page.' : `Press ${MOD}+. any time.`}</span></li>
        <li>${icon('cloud')}<span><b>Your pages stay yours.</b> They live on this device and in Catching Days, and sync only if you set that up.</span></li>
      </ul>
      <label class="lbl" for="wel-name">What should the Journal call you?</label>
      <input id="wel-name" class="wel-name" placeholder="Your first name (optional)" maxlength="40" autocomplete="given-name" value="${esc(s.name || '')}">
      <span class="lbl">Write on</span>
      <div class="wel-looks" id="wel-looks">${[['paper', 'Paper'], ['dusk', 'Dusk'], ['night', 'Night']].map(([k, nm]) => `<button class="wel-look ${look === k ? 'on' : ''}" data-look="${k}"><i data-t="${k}"></i>${nm}</button>`).join('')}</div>
      <div class="row" style="justify-content:space-between;margin-top:20px">${TOUCH() ? '<span></span>' : `<button class="btn ghost" id="wel-keys">${icon('layers')}Shortcuts</button>`}<button class="btn primary" id="wel-go">${icon('pen')}Start writing</button></div>
    </div>`, box => {
      box.parentNode.classList.add('wel-sheet');
      const keep = () => {
        const nm = box.querySelector('#wel-name').value.trim();
        if (nm && nm !== (s.name || '')) { const d = A.db(); d.settings = d.settings || {}; d.settings.name = nm; A.ST.save(); }
        A.ST.setPrefs({ welcomed: Date.now() });
      };
      const done = () => { keep(); A.closeSheet(); A.render(); A.focusEnd(); };
      box.querySelector('#wel-looks').onclick = ev => {
        const b = ev.target.closest('[data-look]'); if (!b) return;
        A.ST.setPrefs({ theme: b.dataset.look }); A.applyLook();
        box.querySelectorAll('.wel-look').forEach(x => x.classList.toggle('on', x === b));
      };
      box.querySelector('#wel-go').onclick = done;
      const wk = box.querySelector('#wel-keys'); if (wk) wk.onclick = () => { keep(); A.render(); keys(); };
      box.querySelector('#wel-name').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } };
      /* tapping outside counts as seen too */
      box.parentNode.onclick = ev => {
        if (ev.target !== ev.currentTarget) return;
        A.ST.setPrefs({ welcomed: Date.now() });
        A.closeSheet();
      };
    });
  }

  /* ── shortcuts ── */
  const KEYS = [
    [[MOD, 'K'], 'Search every page'],
    [[MOD, '.'], 'Focus mode, on and off'],
    [[MOD, 'E'], 'Read or edit this page'],
    [['Alt', 'N'], 'Another page for this day'],
    [[MOD, 'B'], 'Bold, and ' + MOD + '+I for italic'],
    [['Esc'], 'Close a sheet, or leave focus mode'],
    [['Tab'], 'Take the suggested @name'],
    [['←', '→'], 'Step through pages you\'re reading, and gallery pictures'],
    [[MOD, 'Z'], 'Undo a stroke while sketching'],
    [['?'], 'This list']
  ];
  const FORMAT = [
    ['**bold**', '<b>bold</b>'], ['*italic*', '<i>italic</i>'], ['# Heading', '<b class="h">Heading</b>'], ['> a quote', '<span class="q">a quote</span>'],
    ['- a list', '• a list'], ['- [ ] a box', '☐ a box'], ['#tag', '<span class="ht">#tag</span>'], ['@Sam', '<span class="pp">@Sam</span>']
  ];
  function keys() {
    A.sheet(`<div class="ksheet"><h2>Shortcuts</h2>
      <div class="keys-grid">${KEYS.map(([k, d]) => `<div class="k-row"><span class="kk">${k.map(x => `<kbd>${esc(x)}</kbd>`).join('<i>+</i>').replace('<kbd>←</kbd><i>+</i><kbd>→</kbd>', '<kbd>←</kbd> <kbd>→</kbd>')}</span><span>${esc(d)}</span></div>`).join('')}</div>
      <h3 class="keys-h">On the page</h3>
      <p class="sub">Type these as you write; read mode and the year book show them formatted. Lists carry on when you press Enter.</p>
      <div class="keys-grid fmt">${FORMAT.map(([a, b]) => `<div class="k-row"><code>${esc(a)}</code><span>${b}</span></div>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn primary" id="keys-ok">Got it</button></div></div>`, box => {
      box.parentNode.classList.add('ks-sheet');
      box.querySelector('#keys-ok').onclick = A.closeSheet;
    });
  }
  document.addEventListener('keydown', e => {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing || !$('sheet').classList.contains('hide')) return;
    e.preventDefault(); keys();
  });

  A.hooks.settings.push(() => `<div class="group"><h2>Shortcuts</h2><p class="sub">Every key the Journal knows, and the formatting a page understands. Press ? to open it from anywhere.</p>
    <div class="row"><button class="btn soft" id="set-keys">${icon('layers')}Show shortcuts</button><button class="btn ghost" id="set-welcome">See the welcome again</button></div></div>`);
  A.hooks.bindSettings.push(() => {
    const k = $('set-keys'); if (k) k.onclick = keys;
    const w = $('set-welcome'); if (w) w.onclick = welcome;
  });
  A.hooks.start.push(() => {
    if (A.ST.prefs().welcomed) return;
    setTimeout(() => { if ($('sheet').classList.contains('hide') && !document.documentElement.classList.contains('locked')) welcome(); }, 500);
  });
  A.welcome = { welcome, keys };
})();
