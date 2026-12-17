/* journal-core.js · Catching Days Journal · the parts with no page
   Dates, words, streaks, memories, search and export for the Journal app.
   No DOM and no storage, so it runs the same in the browser and under
   `node --test`. Entries are the main app's db.diary records:
     {id, date:'YYYY-MM-DD', title, body, mood, tagId, photos[], acts[], createdAt, …}
   and everything here only reads them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JournalCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  /* Mood is a colour, not an emoji, the same five the main app uses: the
     Daily entry's colour fills that day on the calendar. */
  var MOODS = [
    { k: 'great', label: 'Great', hex: '#6fb07d' },
    { k: 'good', label: 'Good', hex: '#a3c96e' },
    { k: 'okay', label: 'Okay', hex: '#c9a227' },
    { k: 'rough', label: 'Rough', hex: '#c98a52' },
    { k: 'bad', label: 'Bad', hex: '#a96464' }
  ];
  function mood(k) { for (var i = 0; i < MOODS.length; i++) if (MOODS[i].k === k) return MOODS[i]; return null; }

  /* ── dates ── always 'YYYY-MM-DD' strings, with calendar maths done in UTC
     so a timezone can never shift a day. Only dayKey() looks at a clock. */
  var fmtCache = {};
  function dayKey(ts, tz) {
    try {
      var f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz }));
      return f.format(ts);
    } catch (e) { return new Date(ts).toISOString().slice(0, 10); }
  }
  function hourIn(ts, tz) {
    try { return +new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false }).format(ts) % 24; }
    catch (e) { return new Date(ts).getHours(); }
  }
  function parts(dk) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dk || ''); return m ? [+m[1], +m[2], +m[3]] : null; }
  function ymd(u) {
    var d = new Date(u);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function utc(dk) { var p = parts(dk); return p ? Date.UTC(p[0], p[1] - 1, p[2]) : NaN; }
  function addDays(dk, n) { return ymd(utc(dk) + n * DAY); }
  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }
  function weekday(dk) { return new Date(utc(dk)).getUTCDay(); }
  /* the same day n months away, pinned to the month's last day (Mar 31 − 1 month = Feb 28/29) */
  function addMonths(dk, n) {
    var p = parts(dk), y = p[0], m = p[1] - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return ymd(Date.UTC(y, m, Math.min(p[2], last)));
  }
  function ord(n) { n = +n; if (n % 100 >= 11 && n % 100 <= 13) return n + 'th'; return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); }
  /* Dates read like a person wrote them: "Thursday, December 17th" */
  function longDate(dk, withYear) {
    var p = parts(dk); if (!p) return '';
    return WEEKDAYS[weekday(dk)] + ', ' + MONTHS[p[1] - 1] + ' ' + ord(p[2]) + (withYear ? ', ' + p[0] : '');
  }
  function monthLabel(ym) { var p = /^(\d{4})-(\d{2})/.exec(ym); return p ? MONTHS[+p[2] - 1] + ' ' + p[1] : ''; }
  function partOfDay(h) { return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night'; }

  /* ── words ── */
  function words(text) {
    var m = String(text || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu);
    return m ? m.length : 0;
  }
  function entryWords(e) { return words(e && e.body) + words(e && e.title); }
  function readMinutes(n) { return Math.max(1, Math.round(n / 230)); }

  /* ── days you wrote ── */
  function byDay(entries) {
    var m = {};
    (entries || []).forEach(function (e) { if (e && e.date) (m[e.date] = m[e.date] || []).push(e); });
    return m;
  }
  function written(e) { return !!(e && ((e.body && e.body.trim()) || (e.title && e.title.trim()) || (e.photos && e.photos.length))); }
  /* Current streak counts back from today, or from yesterday when today is
     still unwritten (the evening isn't over yet). */
  function streak(entries, today) {
    var days = {};
    (entries || []).forEach(function (e) { if (written(e) && e.date) days[e.date] = 1; });
    var list = Object.keys(days).sort();
    var best = 0, run = 0, prev = null;
    list.forEach(function (d) {
      run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    var wroteToday = !!days[today];
    var cur = 0, d = wroteToday ? today : addDays(today, -1);
    while (days[d]) { cur++; d = addDays(d, -1); }
    return { current: cur, best: best, wroteToday: wroteToday, days: list.length };
  }
  var MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 500, 730, 1000];
  function isMilestone(n) { return MILESTONES.indexOf(n) >= 0 || (n > 1000 && n % 100 === 0); }
  /* the last `n` days ending today, oldest first: [{date, wrote, mood}] */
  function recentDays(entries, today, n) {
    var bd = byDay(entries), out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = addDays(today, -i), list = (bd[d] || []).filter(written);
      out.push({ date: d, wrote: list.length > 0, mood: dayMood(list) });
    }
    return out;
  }
  /* A day's colour: its Daily entry's mood, else the newest mood that day. */
  function dayMood(list) {
    var daily = null, any = null;
    (list || []).forEach(function (e) {
      if (!e.mood) return;
      if (e.tagId === 'daily' && (!daily || (e.createdAt || 0) > (daily.createdAt || 0))) daily = e;
      if (!any || (e.createdAt || 0) > (any.createdAt || 0)) any = e;
    });
    return (daily || any || {}).mood || null;
  }

  /* ── on this day ── the same date a week, a month, six months and every
     year back, newest first. Only looks where you actually wrote. */
  function onThisDay(entries, today) {
    var bd = byDay(entries), out = [], seen = {};
    function look(d, label) {
      if (seen[d]) return; seen[d] = 1;
      var list = (bd[d] || []).filter(written);
      if (list.length) out.push({ date: d, label: label, entries: list });
    }
    look(addDays(today, -7), 'A week ago');
    look(addMonths(today, -1), 'A month ago');
    look(addMonths(today, -6), 'Six months ago');
    for (var y = 1; y <= 30; y++) look(addMonths(today, -12 * y), y === 1 ? 'A year ago' : y + ' years ago');
    return out;
  }

  /* ── search ── every word must appear somewhere in the title, the body,
     the type or the mood; quotes keep a phrase together. */
  function tokens(q) {
    var out = [], re = /"([^"]+)"|(\S+)/g, m;
    while ((m = re.exec(String(q || '').toLowerCase()))) out.push(m[1] || m[2]);
    return out;
  }
  function matches(e, toks, extra) {
    if (!toks.length) return true;
    var hay = ((e.title || '') + '\n' + (e.body || '') + '\n' + (extra || '')).toLowerCase();
    return toks.every(function (t) { return hay.indexOf(t) >= 0; });
  }
  /* filters: {q, mood, tagId, starred, photos, year} — tagName(id) names a type for the search text */
  function search(entries, f, tagName) {
    f = f || {};
    var toks = tokens(f.q);
    return (entries || []).filter(function (e) {
      if (!written(e)) return false;
      if (f.mood && e.mood !== f.mood) return false;
      if (f.tagId && e.tagId !== f.tagId) return false;
      if (f.starred && !e.star) return false;
      if (f.photos && !(e.photos && e.photos.length)) return false;
      if (f.year && String(e.date || '').slice(0, 4) !== String(f.year)) return false;
      var extra = (tagName ? tagName(e.tagId) || '' : '') + ' ' + ((mood(e.mood) || {}).label || '');
      return matches(e, toks, extra);
    }).sort(newestFirst);
  }
  function newestFirst(a, b) {
    return (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0);
  }
  function groupByMonth(list) {
    var out = [], cur = null;
    list.forEach(function (e) {
      var ym = (e.date || '').slice(0, 7);
      if (!cur || cur.ym !== ym) { cur = { ym: ym, label: monthLabel(ym), entries: [] }; out.push(cur); }
      cur.entries.push(e);
    });
    return out;
  }
  /* a line or two of the entry for lists, with the search words found first */
  /* the words without the light formatting marks, for lists and previews */
  function plain(text) {
    return String(text || '')
      .replace(/^\s*(#{1,3}\s+|>\s?|[-*•]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, '')
      .replace(/\*\*([^*\n]+)\*\*|~~([^~\n]+)~~/g, '$1$2')
      .replace(/(^|[^*\w])\*(\S(?:[^*\n]*\S)?)\*(?!\w)/g, '$1$2')
      .replace(/(^|[^_\w])_(\S(?:[^_\n]*\S)?)_(?!\w)/g, '$1$2');
  }
  function snippet(e, q, n) {
    n = n || 180;
    var body = plain(e.body).replace(/\s+/g, ' ').trim();
    var toks = tokens(q), at = -1;
    toks.some(function (t) { at = body.toLowerCase().indexOf(t); return at >= 0; });
    if (at > 60) { var s = body.lastIndexOf(' ', at - 40); body = '…' + body.slice(s < 0 ? at - 40 : s + 1); }
    return body.length > n ? body.slice(0, n).replace(/\s+\S*$/, '') + '…' : body;
  }

  /* ── numbers for the year ── */
  function stats(entries, today) {
    var list = (entries || []).filter(written), total = 0, longest = null, month = 0, year = 0, hours = {};
    var ym = today.slice(0, 7), y = today.slice(0, 4);
    list.forEach(function (e) {
      var w = entryWords(e); total += w;
      if (!longest || w > longest.words) longest = { id: e.id, words: w, date: e.date };
      if ((e.date || '').slice(0, 7) === ym) month += w;
      if ((e.date || '').slice(0, 4) === y) year += w;
    });
    var s = streak(list, today);
    return { entries: list.length, words: total, month: month, year: year, longest: longest,
      days: s.days, current: s.current, best: s.best, average: list.length ? Math.round(total / list.length) : 0 };
  }

  /* ── prompts ── one a day, the same all day, never one you've answered
     lately; `skip` moves through the deck from there. */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function promptFor(prompts, today, skip, used) {
    if (!prompts || !prompts.length) return null;
    used = used || {};
    var n = prompts.length, start = hash(today) % n, order = [];
    for (var i = 0; i < n; i++) order.push(prompts[(start + i) % n]);
    var fresh = order.filter(function (p) { return !used[p.id]; });
    var deck = fresh.length ? fresh : order;
    return deck[((skip || 0) % deck.length + deck.length) % deck.length];
  }

  /* ── export ── every entry as a Markdown file you can keep anywhere */
  function toMarkdown(entries, opts) {
    opts = opts || {};
    var tagName = opts.tagName || function () { return ''; };
    var list = (entries || []).filter(written).slice().sort(function (a, b) {
      return (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0);
    });
    var out = ['# ' + (opts.title || 'Journal'), ''];
    if (opts.exportedOn) out.push('_Exported ' + longDate(opts.exportedOn, true) + ' · ' + list.length + ' entr' + (list.length === 1 ? 'y' : 'ies') + '_', '');
    var lastMonth = '';
    list.forEach(function (e) {
      var ym = (e.date || '').slice(0, 7);
      if (ym !== lastMonth) { out.push('## ' + monthLabel(ym), ''); lastMonth = ym; }
      out.push('### ' + longDate(e.date, true) + (e.title ? ' · ' + e.title.trim() : ''));
      var meta = [];
      var md = mood(e.mood); if (md) meta.push('Mood: ' + md.label);
      var tn = tagName(e.tagId); if (tn) meta.push('Type: ' + tn);
      if (e.star) meta.push('★ Starred');
      if (e.photos && e.photos.length) meta.push(e.photos.length + ' photo' + (e.photos.length === 1 ? '' : 's') + ' (not included)');
      if (meta.length) out.push('', '_' + meta.join(' · ') + '_');
      out.push('', String(e.body || '').trim(), '');
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ── light formatting for reading ── **bold**, *italic*, # headings,
     > quotes, - lists, [ ] and [x] boxes. Escapes everything first, so an
     entry can never inject markup. */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function inline(s) {
    return s
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(\S(?:[^*\n]*\S)?)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_(\S(?:[^_\n]*\S)?)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  }
  function renderText(text) {
    var lines = esc(text).split('\n'), html = [], list = null, para = [];
    function flushPara() { if (para.length) { html.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } }
    function flushList() { if (list) { html.push(list === 'ol' ? '</ol>' : '</ul>'); list = null; } }
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, ''), m;
      if (!line.trim()) { flushPara(); flushList(); return; }
      if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) { flushPara(); flushList(); html.push('<h' + (m[1].length + 2) + '>' + inline(m[2]) + '</h' + (m[1].length + 2) + '>'); return; }
      if ((m = /^&gt;\s?(.*)$/.exec(line))) { flushPara(); flushList(); html.push('<blockquote>' + inline(m[1]) + '</blockquote>'); return; }
      if ((m = /^\s*[-*•]\s+\[( |x|X)\]\s+(.*)$/.exec(line))) {
        flushPara(); if (list !== 'checks') { flushList(); html.push('<ul class="checks">'); list = 'checks'; }
        html.push('<li class="' + (m[1] === ' ' ? 'todo' : 'done') + '">' + inline(m[2]) + '</li>'); return;
      }
      if ((m = /^\s*[-*•]\s+(.*)$/.exec(line))) { flushPara(); if (list !== 'ul') { flushList(); html.push('<ul>'); list = 'ul'; } html.push('<li>' + inline(m[1]) + '</li>'); return; }
      if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) { flushPara(); if (list !== 'ol') { flushList(); html.push('<ol>'); list = 'ol'; } html.push('<li>' + inline(m[1]) + '</li>'); return; }
      flushList(); para.push(line);
    });
    flushPara(); flushList();
    return html.join('');
  }

  /* ── greeting ── */
  function greeting(h, name) {
    var g = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Late night';
    return g + (name ? ', ' + name : '') + '.';
  }

  return {
    MOODS: MOODS, MONTHS: MONTHS, WEEKDAYS: WEEKDAYS, MILESTONES: MILESTONES,
    mood: mood, dayKey: dayKey, hourIn: hourIn, addDays: addDays, addMonths: addMonths, daysBetween: daysBetween,
    weekday: weekday, ord: ord, longDate: longDate, monthLabel: monthLabel, partOfDay: partOfDay,
    words: words, entryWords: entryWords, readMinutes: readMinutes, written: written,
    byDay: byDay, streak: streak, isMilestone: isMilestone, recentDays: recentDays, dayMood: dayMood,
    onThisDay: onThisDay, tokens: tokens, search: search, newestFirst: newestFirst, groupByMonth: groupByMonth,
    plain: plain, snippet: snippet, stats: stats, promptFor: promptFor, toMarkdown: toMarkdown,
    esc: esc, renderText: renderText, greeting: greeting
  };
});
