/* journal-people.js · Catching Days Journal · @people as you write
   Type @ and the people you've written about before are offered underneath,
   most-mentioned first; tap one, or press Tab for the first. Names you've
   never used are fine too: just keep typing. Finding them again (Entries
   filters, Insights, Your week) lives with the rest of the app. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, esc } = A;
  const AT = /(^|[^\p{L}\p{N}_.@/&])@([\p{L}][\p{L}\p{N}_\-]*)?$/u;

  let bar = null, ta = null, sugg = [], from = -1;
  function hide() { if (bar) { bar.classList.remove('show'); bar.innerHTML = ''; } sugg = []; }
  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'mention-bar';
    bar.setAttribute('role', 'listbox');
    bar.setAttribute('aria-label', 'People you have written about');
    bar.addEventListener('mousedown', e => e.preventDefault()); /* keep the caret in the page */
    bar.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); });
    document.body.appendChild(bar);
    return bar;
  }
  function look() {
    if (!ta || ta !== document.activeElement) return hide();
    const pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return hide();
    const m = AT.exec(ta.value.slice(0, pos));
    if (!m) return hide();
    const typed = (m[2] || '').toLowerCase();
    from = pos - typed.length - 1;
    sugg = C.topPeople(A.entries(), 200).filter(p => p.key.indexOf(typed) === 0 && p.key !== typed).slice(0, 5);
    if (!sugg.length) return hide();
    ensureBar().innerHTML = `<span class="lbl">People</span>${sugg.map((p, i) => `<button class="chip pp-chip" role="option" data-i="${i}">@${esc(p.name)}</button>`).join('')}<kbd>Tab</kbd>`;
    bar.classList.add('show');
  }
  function pick(i) {
    const p = sugg[i]; if (!p || !ta) return;
    const pos = ta.selectionStart, after = ta.value.slice(pos);
    const ins = '@' + p.name + (/^[\s.,!?;:)]/.test(after) ? '' : ' ');
    ta.value = ta.value.slice(0, from) + ins + after;
    const c = from + ins.length;
    ta.setSelectionRange(c, c);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
    ta.focus();
  }

  A.hooks.bindWrite.push(() => {
    hide();
    ta = document.getElementById('w-body');
    if (!ta) return;
    ta.addEventListener('input', look);
    ta.addEventListener('click', look);
    ta.addEventListener('blur', () => setTimeout(hide, 120));
    /* capture, so Tab and Escape reach us before the list keys do */
    ta.addEventListener('keydown', e => {
      if (!bar || !bar.classList.contains('show')) return;
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); pick(0); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); hide(); }
    }, true);
  });
  A.people = { look, hide };
})();
