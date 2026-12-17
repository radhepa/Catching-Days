/* journal-weather.js · Catching Days Journal · weather and place
   The sky over a page, the way paper journals start: "Tuesday, rain, 9°".
   Tap Weather and the day's weather is looked up for where you are (today's
   right now, an older page's for that day), and the matching Weather
   activity is ticked. Where you were is a few words you type, with the
   places you've written from before one tap away.
   Your position goes only to Open-Meteo (rounded to about a kilometre) and
   is kept on this device; pages keep the weather and the place name only. */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const { C, S, $, esc, icon } = A;
  const COORDS = 'catchingdays.journal.coords';
  const ICON = { sun: 'sun', part: 'part', cloud: 'cloud', fog: 'fog', rain: 'rain', snow: 'snow', storm: 'storm' };

  const cfg = () => Object.assign({ auto: false, unit: '' }, A.ST.prefs().weather || {});
  const setCfg = c => A.ST.setPrefs({ weather: Object.assign(cfg(), c) });
  const unit = () => cfg().unit || (/-(US|LR|MM)\b/i.test(navigator.language || '') ? 'F' : 'C');

  /* ── where: asked once, then reused for a few hours ── */
  function cached() { try { const c = JSON.parse(localStorage.getItem(COORDS) || 'null'); return c && c.lat != null ? c : null; } catch (e) { return null; } }
  function coords(fresh) {
    const c = cached();
    if (c && !fresh && Date.now() - c.at < 3 * 3600e3) return Promise.resolve(c);
    if (!navigator.geolocation) return c ? Promise.resolve(c) : Promise.reject(new Error('nogeo'));
    return new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => {
      const o = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100, at: Date.now() };
      try { localStorage.setItem(COORDS, JSON.stringify(o)); } catch (e) {}
      res(o);
    }, err => (c ? res(c) : rej(err)), { timeout: 12000, maximumAge: 30 * 60e3 }));
  }
  function granted() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve(!!cached());
    return navigator.permissions.query({ name: 'geolocation' }).then(s => s.state === 'granted', () => false);
  }

  /* ── the weather for a day ── */
  function lookup(date) {
    const t = A.today();
    if (date > t) return Promise.reject(new Error('future'));
    return coords().then(c => {
      const q = `latitude=${c.lat}&longitude=${c.lon}&timezone=auto&daily=weather_code,temperature_2m_max,temperature_2m_min`;
      const ago = C.daysBetween(date, t);
      const url = date === t ? `https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,weather_code,is_day&forecast_days=1`
        : ago > 80 ? `https://archive-api.open-meteo.com/v1/archive?${q}&start_date=${date}&end_date=${date}`
        : `https://api.open-meteo.com/v1/forecast?${q}&start_date=${date}&end_date=${date}`;
      return fetch(url).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(j => {
        const d = j.daily || {}, cur = j.current;
        const code = cur && date === t ? cur.weather_code : (d.weather_code || [])[0];
        if (code == null) throw new Error('empty');
        const w = { code, hi: round((d.temperature_2m_max || [])[0]), lo: round((d.temperature_2m_min || [])[0]) };
        if (cur && date === t) { w.t = round(cur.temperature_2m); w.night = cur.is_day === 0; }
        w.at = Date.now();
        return w;
      });
    });
  }
  const round = v => (v == null || isNaN(v) ? null : Math.round(v * 10) / 10);

  const kindIcon = w => icon(ICON[C.weatherKind(w.code)] || 'cloud');
  function shortText(w) {
    const u = unit(), t = w.t != null ? C.temp(w.t, u) : w.hi != null ? C.temp(w.hi, u) : '';
    return (t ? t + ' ' : '') + C.weatherLabel(w);
  }
  function longText(w) {
    const u = unit(), bits = [C.weatherLabel(w)];
    if (w.t != null) bits.push(C.temp(w.t, u) + ' now');
    if (w.hi != null && w.lo != null) bits.push(`high ${C.temp(w.hi, u)}, low ${C.temp(w.lo, u)}`);
    return bits.join(' · ');
  }

  /* put a reading on the page; tick the Weather activities only when the
     page is already yours, or when you asked for it */
  function apply(w, asked) {
    const p = A.page(); if (!p) return;
    A.edit('weather', w);
    const cl = C.cats(A.db()), ticked = p.acts || [], wx = C.weatherActs(w, cl);
    const already = [].concat(...cl.filter(c => /weather/i.test(c.name || '')).map(c => (c.items || []).map(it => it.id)));
    if (wx.length && !ticked.some(a => already.indexOf(a) >= 0) && (asked || A.entries().indexOf(p) >= 0)) A.edit('acts', ticked.concat(wx));
  }
  function fetchFor(asked) {
    const p = A.page(), id = p.id || 'draft:' + p.date;
    return lookup(p.date).then(w => {
      const now = A.page(); if (!now || (now.id || 'draft:' + now.date) !== id) return;
      apply(w, asked);
      if (asked) setCfg({ auto: cfg().auto || !cfg().asked, asked: true });
      paintMeta(); if (A.acts) A.acts.paintMeta();
      return w;
    });
  }
  function why(err) {
    if (err && err.code === 1) return 'Location is off for this site, so the weather can\'t be looked up';
    if (err && err.message === 'future') return 'No weather for days that haven\'t happened yet';
    if (err && err.message === 'nogeo') return 'This browser can\'t share a location';
    return 'Couldn\'t reach the weather just now';
  }

  /* ── on the page ── */
  function metaHTML() {
    const p = A.page(); if (!p) return '';
    const ro = S.reading, tag = ro ? 'span' : 'button', at = ro ? '' : 'data-wx="1"';
    return (p.weather ? `<${tag} class="wx-pill" ${at} title="${esc(longText(p.weather))}">${kindIcon(p.weather)}<span>${esc(shortText(p.weather))}</span></${tag}>` : '')
      + (p.place ? `<${tag} class="wx-pill place" ${at} title="Where you were">${icon('pin')}<span>${esc(p.place)}</span></${tag}>` : '');
  }
  function paintMeta() {
    const m = $('w-meta-wx'); if (m) m.innerHTML = metaHTML();
    const t = $('w-wx'), p = A.page();
    if (t) t.hidden = !!(p && (p.weather || p.place));
  }
  function toolHTML() {
    const p = A.page();
    return `<button class="chip" id="w-wx" title="Weather and where you were" ${p && (p.weather || p.place) ? 'hidden' : ''}>${icon('sun')}Weather</button>`;
  }

  function places() {
    const n = {};
    A.entries().forEach(e => { if (e.place) { const k = e.place.trim(); if (k) n[k] = Math.max(n[k] || 0, e.createdAt || 0) + 0; } });
    return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 6);
  }
  function open() {
    const p = A.page();
    A.sheet(`<div class="wx" id="wx-box"></div>`, box => {
      const root = box.querySelector('#wx-box');
      let busy = false, err = '';
      const paint = () => {
        const q = A.page(), w = q.weather, pl = places().filter(x => x !== q.place);
        root.innerHTML = `<h2>Weather and place</h2>
          <div class="wx-now ${w ? '' : 'none'}">${w ? `<span class="wx-ic">${kindIcon(w)}</span><div><b>${esc(shortText(w))}</b><span>${esc(w.hi != null && w.lo != null ? `High ${C.temp(w.hi, unit())}, low ${C.temp(w.lo, unit())}` : longText(w))}</span></div>`
            : `<span class="wx-ic">${icon('sun')}</span><div><b>${busy ? 'Looking at the sky…' : 'No weather on this page'}</b><span>${esc(err || (q.date === A.today() ? 'Right now, where you are.' : 'For ' + A.shortDate(q.date) + ', where you are now.'))}</span></div>`}
            <button class="btn ${w ? 'ghost' : 'primary'}" id="wx-get" ${busy ? 'disabled' : ''}>${w ? 'Look again' : 'Add the weather'}</button>
            ${w ? `<button class="icon-btn" id="wx-del" title="Take the weather off this page" aria-label="Remove the weather">${icon('x')}</button>` : ''}</div>
          <label class="lbl" for="wx-place">Where were you?</label>
          <div class="wx-place">${icon('pin')}<input id="wx-place" value="${esc(q.place || '')}" placeholder="Home, a café, the train to Leeds…" maxlength="60" autocomplete="off"></div>
          ${pl.length ? `<div class="wx-recent">${pl.map(x => `<button class="chip" data-pl="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
          <div class="toggle" id="wx-auto" role="switch" aria-checked="${cfg().auto}" tabindex="0"><div><b>Add the weather to today's page</b><span>When the Journal opens, once you've allowed your location. Your position goes only to Open-Meteo and stays on this device.</span></div><span class="switch ${cfg().auto ? 'on' : ''}"></span></div>
          <div class="row" style="justify-content:space-between"><div class="seg" id="wx-unit"><button data-u="C" class="${unit() === 'C' ? 'on' : ''}">°C</button><button data-u="F" class="${unit() === 'F' ? 'on' : ''}">°F</button></div>
            <button class="btn primary" id="wx-done">Done</button></div>`;
      };
      const get = () => {
        busy = true; err = ''; paint();
        fetchFor(true).then(() => { busy = false; paint(); }, e => { busy = false; err = why(e); paint(); });
      };
      const savePlace = () => {
        const inp = root.querySelector('#wx-place'); if (!inp) return;
        const v = inp.value.trim().replace(/\s+/g, ' ');
        if ((A.page().place || '') !== v) { A.edit('place', v || undefined); if (!v) delete A.page().place; paintMeta(); }
      };
      paint();
      if (!p.weather && p.date <= A.today()) get();
      root.onclick = ev => {
        const b = ev.target.closest('button,.toggle'); if (!b) return;
        if (b.id === 'wx-get') get();
        else if (b.id === 'wx-del') { A.edit('weather', undefined); delete A.page().weather; paintMeta(); paint(); }
        else if (b.dataset.pl) { root.querySelector('#wx-place').value = b.dataset.pl; savePlace(); paint(); }
        else if (b.id === 'wx-auto') { setCfg({ auto: !cfg().auto, asked: true }); savePlace(); paint(); }
        else if (b.dataset.u) { setCfg({ unit: b.dataset.u }); savePlace(); paint(); paintMeta(); }
        else if (b.id === 'wx-done') { savePlace(); A.closeSheet(); A.render(); }
      };
      root.addEventListener('change', ev => { if (ev.target.id === 'wx-place') savePlace(); });
      root.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'wx-place') { ev.preventDefault(); savePlace(); A.closeSheet(); A.render(); } });
      root.addEventListener('focusout', ev => { if (ev.target.id === 'wx-place') savePlace(); });
    });
  }

  /* today's page fills itself in when you've said yes before (no prompt) */
  const tried = new Set();
  function auto() {
    const p = A.page();
    if (!cfg().auto || !p || p.weather || S.reading || p.date !== A.today()) return;
    const key = (p.id || 'draft') + p.date; if (tried.has(key)) return; tried.add(key);
    granted().then(ok => { if (ok) fetchFor(false).catch(() => {}); });
  }

  A.hooks.tools.push(toolHTML);
  A.hooks.bindWrite.push(() => {
    paintMeta();
    const t = $('w-wx'); if (t) t.onclick = open;
    const m = $('w-meta-wx'); if (m) m.onclick = ev => { if (ev.target.closest('[data-wx]')) open(); };
    auto();
  });
  A.weather = { open, lookup, apply, unit, metaHTML };
})();
