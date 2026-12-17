/* journal-lock.js · Catching Days Journal · a passcode on this device
   A privacy screen, not encryption: it keeps the pages from a glance over
   your shoulder or a borrowed phone. The pages themselves stay readable in
   Catching Days on this device, and the passcode never leaves it (only a
   salted hash is kept, in this browser, under catchingdays.journal.lock). */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { $, esc, icon } = A;
  const KEY = 'catchingdays.journal.lock';
  const AFTER = [[0, 'Right away'], [1, 'After 1 minute'], [5, 'After 5 minutes'], [15, 'After 15 minutes']];

  const cfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const setCfg = c => { try { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); } catch (e) {} };

  async function hash(salt, pin) {
    const txt = salt + ':' + pin;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
  const salt = () => [...(crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(12)) : Array.from({ length: 12 }, () => Math.random() * 256 | 0))].map(b => (b & 255).toString(16).padStart(2, '0')).join('');

  /* ── the keypad screen, used to unlock and to choose a passcode ── */
  let pad = null;
  function keypad(o) {
    close();
    pad = document.createElement('div');
    pad.className = 'lock' + (o.cancel ? ' setting' : '');
    pad.innerHTML = `<div class="lock-box">
      <img src="../icons/journal-192.png" alt="" class="lock-icon">
      <h2 id="lk-h">${esc(o.title)}</h2><p class="sub" id="lk-s">${esc(o.sub || '')}</p>
      <div class="dots" id="lk-dots"></div>
      <div class="keys-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}
        <button data-k="ok" class="k-ok" title="Done">${icon('right')}</button><button data-k="0">0</button><button data-k="del" title="Delete">${icon('left')}</button></div>
      <div class="row lock-foot">${o.cancel ? '<button class="btn ghost" data-k="cancel">Cancel</button>' : '<button class="btn ghost" data-k="forgot">Forgot it?</button>'}</div>
    </div>`;
    document.body.appendChild(pad);
    let v = '';
    const dots = () => { const el = pad && pad.querySelector('.dots'); if (el) el.innerHTML = Array.from({ length: Math.max(4, v.length) }, (_, i) => `<i class="${i < v.length ? 'on' : ''}"></i>`).join(''); };
    const press = async k => {
      if (k === 'cancel') { close(); o.cancel(); return; }
      if (k === 'forgot') { forgot(); return; }
      if (k === 'del') v = v.slice(0, -1);
      else if (k === 'ok') { if (v.length >= 4) { const r = await o.enter(v); if (r === false) { shake(); v = ''; } } }
      else if (/^\d$/.test(k) && v.length < 8) {
        v += k;
        if (o.auto && v.length === o.auto.length) { dots(); const r = await o.enter(v); if (r === false) { shake(); v = ''; } }
      }
      dots();
    };
    pad.onclick = ev => { const b = ev.target.closest('[data-k]'); if (b) press(b.dataset.k); };
    pad.onkeydown = ev => {
      if (/^\d$/.test(ev.key)) press(ev.key);
      else if (ev.key === 'Backspace') press('del');
      else if (ev.key === 'Enter') press('ok');
      else if (ev.key === 'Escape' && o.cancel) press('cancel');
      else return;
      ev.preventDefault(); ev.stopPropagation();
    };
    pad.tabIndex = -1; pad.focus();
    pad.api = { reset: (h, s) => { v = ''; if (!pad) return; pad.querySelector('#lk-h').textContent = h; pad.querySelector('#lk-s').textContent = s || ''; dots(); } };
    dots();
    return pad.api;
  }
  function shake() { const b = pad && pad.querySelector('.dots'); if (!b) return; b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); if (navigator.vibrate) navigator.vibrate(60); }
  function close() { if (pad) { pad.remove(); pad = null; } }

  /* ── locking and unlocking ── */
  let locked = false;
  function lock() {
    const c = cfg(); if (!c || locked) return;
    locked = true;
    document.documentElement.classList.add('locked');
    if (A.S.focus && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    keypad({
      title: 'Your journal is locked', sub: 'Enter your passcode',
      auto: { length: c.len || 0 },
      enter: async v => {
        if ((await hash(c.salt, v)) !== c.hash) return false;
        locked = false; close(); document.documentElement.classList.remove('locked');
        return true;
      }
    });
  }
  function forgot() {
    const box = pad.querySelector('.lock-box');
    box.innerHTML = `<h2>Forgot your passcode?</h2>
      <p class="sub">The lock only covers this app on this device. Your pages are safe, and you can read them any time in Catching Days → Journal.</p>
      <p class="sub">Removing the lock lets you straight in; you can set a new passcode in Settings.</p>
      <div class="row" style="justify-content:center"><button class="btn danger" id="lk-rm">Remove the lock</button><button class="btn ghost" id="lk-back">Back</button></div>`;
    $('lk-back').onclick = () => { locked = false; close(); lock(); };
    $('lk-rm').onclick = () => { setCfg(null); locked = false; close(); document.documentElement.classList.remove('locked'); A.toast('Lock removed'); };
  }
  function choose(done) {
    let first = null;
    const k = keypad({
      title: 'Choose a passcode', sub: '4 to 8 digits, then the arrow',
      cancel: () => done(false),
      enter: async v => {
        if (!first) { first = v; k.reset('Once more', 'Type the same passcode again'); return true; }
        if (v !== first) { first = null; k.reset('Those didn\'t match', 'Choose a passcode'); return false; }
        const c = cfg() || {}, s = salt();
        setCfg({ salt: s, hash: await hash(s, v), len: v.length, after: c.after == null ? 0 : c.after });
        close(); done(true); return true;
      }
    });
  }

  /* lock again when you come back after a while */
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    const c = cfg(); if (!c) return;
    if (document.hidden) { hiddenAt = Date.now(); if (!c.after) lock(); }
    else if (hiddenAt && Date.now() - hiddenAt >= (c.after || 0) * 60000) lock();
  });

  /* ── Settings ── */
  A.hooks.settings.push(() => {
    const c = cfg();
    return `<div class="group"><h2>Privacy</h2><p class="sub">A passcode for this app on this device. It hides your pages from a glance, but it doesn't encrypt them: Catching Days on this device can still open your Journal.</p>
      <div class="toggle" id="lk-toggle" role="switch" aria-checked="${!!c}" tabindex="0"><div><b>Lock with a passcode</b><span>${c ? 'On' : 'Off'}</span></div><span class="switch ${c ? 'on' : ''}"></span></div>
      ${c ? `<div class="opt-row" id="lk-after" style="margin:6px 0 12px">${AFTER.map(([m, n]) => `<button class="chip ${(c.after || 0) === m ? 'on' : ''}" data-m="${m}">${n}</button>`).join('')}</div>
      <div class="row"><button class="btn soft" id="lk-now">Lock now</button><button class="btn ghost" id="lk-change">Change passcode</button></div>` : ''}
    </div>`;
  });
  A.hooks.bindSettings.push(() => {
    const t = $('lk-toggle'); if (!t) return;
    t.onclick = () => {
      if (cfg()) { setCfg(null); A.toast('Lock turned off'); A.render(); }
      else choose(ok => { if (ok) A.toast('Locked with a passcode'); A.render(); });
    };
    if ($('lk-after')) $('lk-after').onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) return; const c = cfg(); c.after = +b.dataset.m; setCfg(c); A.render(); };
    if ($('lk-now')) $('lk-now').onclick = lock;
    if ($('lk-change')) $('lk-change').onclick = () => choose(ok => { if (ok) A.toast('Passcode changed'); A.render(); });
  });
  A.hooks.start.push(() => { if (cfg()) lock(); else document.documentElement.classList.remove('locked'); });
  A.lock = { lock, isLocked: () => locked };
})();
