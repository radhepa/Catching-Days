/* journal-remind.js · Catching Days Journal · a daily nudge to write
   Shared by both apps: Catching Days loads it too, so the reminder still comes
   when only the main app is open. The settings live on this device only
   (localStorage), because notifications are allowed per device.

   Browsers give a web app no way to wake itself at a set time, so the nudge
   comes from whichever of the two apps is open on this device, in a tab or
   installed. It comes once a day, and never on a day you've already written.

   The top level only declares things (Catching Days loads this before its own
   script); start() is what sets it going. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.JournalRemind = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'catchingdays.journal.remind', LAST = 'catchingdays.journal.reminded';
  var DEFAULT = { on: false, time: '20:30', days: [0, 1, 2, 3, 4, 5, 6] };

  function mins(hm) { var m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : -1; }
  /* the date, weekday and minute of the day in a timezone */
  function clock(ts, tz) {
    var o = {};
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
        .formatToParts(new Date(ts)).forEach(function (p) { o[p.type] = p.value; });
    } catch (e) { return clock(ts, 'UTC'); }
    var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
    return { date: o.year + '-' + o.month + '-' + o.day, weekday: wd, mins: (+o.hour % 24) * 60 + +o.minute };
  }
  /* is it time? on, a chosen weekday, past the time, not yet today, nothing written */
  function due(cfg, now, last, wroteToday) {
    if (!cfg || !cfg.on || wroteToday || last === now.date) return false;
    var at = mins(cfg.time);
    return at >= 0 && now.mins >= at && (cfg.days || DEFAULT.days).indexOf(now.weekday) >= 0;
  }
  function written(e) { return !!(e && ((e.body && String(e.body).trim()) || (e.title && String(e.title).trim()) || (e.photos && e.photos.length))); }
  function wrote(entries, date) { return (entries || []).some(function (e) { return e.date === date && written(e); }); }
  function timeLabel(hm) {
    var m = mins(hm); if (m < 0) return '';
    var h = Math.floor(m / 60), mm = m % 60;
    return (h % 12 || 12) + (mm ? ':' + (mm < 10 ? '0' : '') + mm : '') + (h < 12 ? ' AM' : ' PM');
  }
  function daysLabel(days) {
    days = (days || []).slice().sort();
    if (days.length === 7) return 'every day';
    if (days.join() === '1,2,3,4,5') return 'on weekdays';
    if (days.join() === '0,6') return 'on weekends';
    if (!days.length) return 'on no days';
    var N = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    if (days.length === 6) for (var i = 0; i < 7; i++) if (days.indexOf(i) < 0) return 'every day but ' + N[i];
    return 'on ' + days.map(function (d) { return N[d]; }).join(', ');
  }

  /* ── in the browser ── */
  function store() { try { return window.localStorage; } catch (e) { return null; } }
  function get() {
    var ls = store(), c = null;
    try { c = ls && JSON.parse(ls.getItem(KEY) || 'null'); } catch (e) {}
    c = c && typeof c === 'object' ? c : {};
    return { on: !!c.on, time: mins(c.time) >= 0 ? c.time : DEFAULT.time, days: Array.isArray(c.days) ? c.days : DEFAULT.days.slice() };
  }
  function set(c) { var ls = store(); if (ls) try { ls.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
  function supported() { return typeof window !== 'undefined' && 'Notification' in window; }
  function permission() { return supported() ? Notification.permission : 'unsupported'; }

  /* shows a system notification; through the service worker where there is
     one (the only way on Android), else straight from the page */
  function notify(title, body, url) {
    if (permission() !== 'granted') return Promise.resolve(false);
    var opts = { body: body, tag: 'cd-journal-reminder', icon: new URL('../icons/journal-192.png', url).href, data: { url: url } };
    var page = function () {
      try {
        var n = new Notification(title, opts);
        n.onclick = function () { n.close(); if (location.href.indexOf(url) === 0) window.focus(); else window.open(url, 'cd-journal'); };
        return true;
      } catch (e) { return false; }
    };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      return navigator.serviceWorker.ready.then(function (r) { return r.showNotification(title, opts).then(function () { return true; }); }).catch(page);
    }
    return Promise.resolve(page());
  }

  /* opts: tz(), entries(), url (the Journal's address), here (true inside the
     Journal), body() (what to say), toast(msg) (for a visible Catching Days) */
  var timer = null;
  function start(opts) {
    if (timer || typeof document === 'undefined') return;
    var check = function () {
      var cfg = get(); if (!cfg.on) return;
      var now = clock(Date.now(), opts.tz()), ls = store(), last = ls && ls.getItem(LAST);
      if (!due(cfg, now, last, wrote(opts.entries(), now.date))) return;
      var mark = function () { if (ls) try { ls.setItem(LAST, now.date); } catch (e) {} };
      if (document.hidden) {
        /* an open, visible app gets the first minute, so it can say it on the page;
           and a page that can't show a notification leaves it for one you can see */
        if (now.mins < mins(cfg.time) + 1 || permission() !== 'granted') return;
        mark();
        notify('Time to write', opts.body ? opts.body() : 'A few honest lines is plenty.', opts.url);
        return;
      }
      mark();
      /* already in the Journal: nothing to remind you of. In Catching Days: say it on the page */
      if (!opts.here && opts.toast) opts.toast('Time to write: your journal is waiting');
    };
    timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    setTimeout(check, 4000);
  }

  return {
    KEY: KEY, LAST: LAST, DEFAULT: DEFAULT, mins: mins, clock: clock, due: due, wrote: wrote,
    timeLabel: timeLabel, daysLabel: daysLabel, get: get, set: set, supported: supported, permission: permission, notify: notify, start: start
  };
});

/* ── inside the Journal: the Settings group, and starting the check ── */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.JApp || !window.JournalRemind) return;
  const A = window.JApp, R = window.JournalRemind, { C, P, S, $, esc } = A;
  const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  /* what the notification says: a memory from this day if there is one, then
     the streak if there is one to keep, else the day's prompt */
  function body() {
    const t = A.today(), s = C.streak(A.entries(), t), mem = C.memoryNudge(A.entries(), t);
    if (mem) return mem.text + ' Today\'s page is waiting.';
    if (s.current >= 2) return `Your ${s.current}-day streak is waiting for today's page.`;
    const pr = C.promptFor(P.PROMPTS, t, 0, (A.db().journalApp || {}).used);
    return pr ? 'Today\'s spark: ' + pr.text : 'A few honest lines is plenty.';
  }
  function status(c) {
    const p = R.permission();
    if (!c.on) return 'Off';
    const when = `${R.timeLabel(c.time)}, ${R.daysLabel(c.days)}`;
    if (p === 'granted') return when;
    if (p === 'denied') return when + ' · notifications are blocked for this site, so it only shows inside Catching Days';
    if (p === 'unsupported') return when + ' · this browser can\'t show notifications, so it only shows inside Catching Days';
    return when + ' · allow notifications to get it outside the app';
  }

  A.hooks.settings.push(() => {
    const c = R.get();
    return `<div class="group" id="rm-group"><h2>Reminder</h2>
      <p class="sub">A nudge at the time you choose, on days you haven't written yet. It comes while Catching Days or this Journal is open on this device, in a tab or as an installed app.</p>
      <div class="toggle" id="rm-toggle" role="switch" aria-checked="${c.on}" tabindex="0"><div><b>Remind me to write</b><span>${esc(status(c))}</span></div><span class="switch ${c.on ? 'on' : ''}"></span></div>
      ${c.on ? `<div class="rm-row">
        <label class="chip rm-time"><span>At</span><input type="time" id="rm-time" value="${esc(c.time)}" aria-label="Reminder time"></label>
        <div class="rm-days" id="rm-days" role="group" aria-label="Days">${DAYS.map((d, i) => `<button class="chip ${c.days.indexOf(i) >= 0 ? 'on' : ''}" data-d="${i}" aria-pressed="${c.days.indexOf(i) >= 0}" title="${C.WEEKDAYS[i]}">${d}</button>`).join('')}</div>
      </div>
      <div class="row">${R.permission() === 'default' ? '<button class="btn primary" id="rm-allow">Allow notifications</button>' : ''}
        ${R.permission() === 'granted' ? '<button class="btn soft" id="rm-test">Send a test</button>' : ''}</div>` : ''}
    </div>`;
  });
  A.hooks.bindSettings.push(() => {
    const t = $('rm-toggle'); if (!t) return;
    const save = c => { R.set(c); A.render(); };
    const ask = () => (R.permission() === 'default' ? Notification.requestPermission().catch(() => 'default') : Promise.resolve(R.permission()));
    t.onclick = () => {
      const c = R.get(); c.on = !c.on;
      if (!c.on) { save(c); A.toast('Reminder off'); return; }
      R.set(c);
      ask().then(() => { A.render(); A.toast(`I'll remind you at ${R.timeLabel(c.time)}`); });
    };
    t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } };
    if ($('rm-time')) $('rm-time').onchange = ev => { const v = ev.target.value; if (R.mins(v) < 0) return; const c = R.get(); c.time = v; save(c); };
    if ($('rm-days')) $('rm-days').onclick = ev => {
      const b = ev.target.closest('[data-d]'); if (!b) return;
      const c = R.get(), d = +b.dataset.d, i = c.days.indexOf(d);
      if (i >= 0) c.days.splice(i, 1); else c.days.push(d);
      c.days.sort(); save(c);
    };
    if ($('rm-allow')) $('rm-allow').onclick = () => ask().then(() => A.render());
    if ($('rm-test')) $('rm-test').onclick = () => R.notify('Time to write', body(), location.href.split('#')[0].split('?')[0])
      .then(ok => A.toast(ok ? 'Sent. It should appear in a moment.' : 'Your browser didn\'t show it'));
  });
  A.hooks.start.push(() => R.start({ tz: A.tz, entries: A.entries, here: true, body, url: location.href.split('#')[0].split('?')[0] }));
})();
