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
    try {
      var f = fmtCache['h ' + tz] || (fmtCache['h ' + tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false }));
      return +f.format(ts) % 24;
    }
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
  /* counted once per page and kept until its text changes: Insights and
     Entries ask again and again, and years of pages add up */
  var memo = typeof WeakMap === 'function' ? new WeakMap() : null;
  function remember(e, key, fn) {
    if (!memo || !e || typeof e !== 'object') return fn();
    var c = memo.get(e);
    if (!c || c.b !== e.body || c.t !== e.title) { c = { b: e.body, t: e.title }; memo.set(e, c); }
    if (!(key in c)) c[key] = fn();
    return c[key];
  }
  function entryWords(e) { return remember(e, 'n', function () { return words(e && e.body) + words(e && e.title); }); }
  function readMinutes(n) { return Math.max(1, Math.round(n / 230)); }

  /* ── days you wrote ── */
  function byDay(entries) {
    var m = {};
    (entries || []).forEach(function (e) { if (e && e.date) (m[e.date] = m[e.date] || []).push(e); });
    return m;
  }
  function written(e) { return !!(e && ((e.body && e.body.trim()) || (e.title && e.title.trim()) || (e.photos && e.photos.length) || (e.audio && e.audio.length) || (e.acts && e.acts.length) || e.mood)); }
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
    var hay = remember(e, 'lc', function () { return ((e.title || '') + '\n' + (e.body || '')).toLowerCase(); }) + '\n' + String(extra || '').toLowerCase();
    return toks.every(function (t) { return hay.indexOf(t) >= 0; });
  }
  /* filters: {q, mood, tagId, starred, photos, year} — tagName(id) names a type for the search text */
  function search(entries, f, tagName, actName) {
    f = f || {};
    var toks = tokens(f.q);
    return (entries || []).filter(function (e) {
      if (!written(e)) return false;
      if (f.mood && e.mood !== f.mood) return false;
      if (f.tagId && e.tagId !== f.tagId) return false;
      if (f.starred && !e.star) return false;
      if (f.photos && !(e.photos && e.photos.length)) return false;
      if (f.year && String(e.date || '').slice(0, 4) !== String(f.year)) return false;
      if (f.hashtag && entryTags(e).indexOf(f.hashtag) < 0) return false;
      if (f.person && personKeys(e).indexOf(f.person) < 0) return false;
      if (f.act && (e.acts || []).indexOf(f.act) < 0) return false;
      if (f.project && (e.projects || []).indexOf(f.project) < 0) return false;
      var extra = (tagName ? tagName(e.tagId) || '' : '') + ' ' + ((mood(e.mood) || {}).label || '') +
        (actName ? ' ' + (e.acts || []).map(actName).join(' ') : '') + (e.place ? ' ' + e.place : '');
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
      .replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, function (all, name, shown) { return (shown || name).trim(); })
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

  /* what a page goes by in a list: its own title, else its opening sentence,
     with `rest` picking up where that left off */
  function lead(e) {
    if (e.title && e.title.trim()) return { title: e.title.trim(), rest: snippet(e) };
    var lines = plain(e.body).split('\n').map(function (l) { return l.trim(); }).filter(Boolean), first = lines.shift() || '', more = '';
    var m = /^(.{12,70}?)([.!?…])\s+/.exec(first);
    if (m) { more = first.slice(m[0].length); first = m[1] + (m[2] === '.' ? '' : m[2]); }
    else if (first.length > 70) { var cut = first.slice(0, 70).replace(/\s+\S*$/, ''); more = '…' + first.slice(cut.length).trim(); first = cut + '…'; }
    return { title: first, rest: snippet({ body: [more].concat(lines).join(' ') }) };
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
      var an = (e.acts || []).map(function (a) { return opts.actName ? opts.actName(a) : ''; }).filter(Boolean);
      if (an.length) meta.push('Activities: ' + an.join(', '));
      if (e.weather) meta.push('Weather: ' + weatherLabel(e.weather) + (e.weather.t != null ? ', ' + Math.round(e.weather.t) + '°C' : ''));
      if (e.place) meta.push('At: ' + String(e.place).replace(/[_·\n]/g, ' ').trim());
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
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
      .replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, function (all, name, shown) { return '<span class="wk-t">' + (shown || name).trim() + '</span>'; })   // vault topics
      .replace(TAG_RE, '$1<span class="ht">#$2</span>')
      .replace(PERSON_RE, function (all, pre, name) { return name ? pre + '<span class="pp">@' + name + '</span>' : all; });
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

  /* ── insights ── what the writing looks like over time */
  function since(entries, from) { return (entries || []).filter(function (e) { return written(e) && (!from || (e.date || '') >= from); }); }
  /* Sunday-start weeks ending with this one: [{start, end, words, pages}] */
  function weeklyWords(entries, today, n) {
    n = n || 12;
    var thisWeek = addDays(today, -weekday(today)), out = [];
    for (var i = n - 1; i >= 0; i--) out.push({ start: addDays(thisWeek, -7 * i), end: addDays(thisWeek, -7 * i + 6), words: 0, pages: 0 });
    var first = out[0].start;
    (entries || []).forEach(function (e) {
      if (!written(e) || !e.date || e.date < first || e.date > out[n - 1].end) return;
      var w = out[Math.floor(daysBetween(first, e.date) / 7)];
      if (w) { w.words += entryWords(e); w.pages++; }
    });
    return out;
  }
  var PARTS = ['morning', 'afternoon', 'evening', 'night'];
  /* when pages were started, by the clock in your timezone */
  function timeOfDay(entries, tz) {
    var c = { morning: 0, afternoon: 0, evening: 0, night: 0 };
    (entries || []).forEach(function (e) { if (written(e) && e.createdAt) c[partOfDay(hourIn(e.createdAt, tz))]++; });
    return PARTS.map(function (k) { return { k: k, n: c[k] }; });
  }
  function byWeekday(entries) {
    var c = [0, 0, 0, 0, 0, 0, 0], seen = {};
    (entries || []).forEach(function (e) { if (written(e) && e.date && !seen[e.date]) { seen[e.date] = 1; c[weekday(e.date)]++; } });
    return c;
  }
  /* how many days felt each way (a day's mood, as on the calendar) */
  function moodDays(entries) {
    var bd = byDay((entries || []).filter(written)), c = {};
    MOODS.forEach(function (m) { c[m.k] = 0; });
    Object.keys(bd).forEach(function (d) { var m = dayMood(bd[d]); if (m) c[m]++; });
    return MOODS.map(function (m) { return { k: m.k, label: m.label, hex: m.hex, n: c[m.k] }; });
  }
  var STOP = ('a,about,above,after,again,against,all,also,am,an,and,any,are,as,at,back,be,because,been,before,being,below,between,both,but,by,can,could,did,do,does,doing,done,down,during,each,even,ever,every,few,for,from,further,get,got,had,has,have,having,he,her,here,hers,herself,him,himself,his,how,i,if,in,into,is,it,its,itself,just,know,like,lot,made,make,many,me,more,most,much,must,my,myself,need,never,no,nor,not,now,of,off,on,once,one,only,or,other,our,ours,ourselves,out,over,own,really,said,same,see,she,should,so,some,still,such,than,that,the,their,theirs,them,themselves,then,there,these,they,thing,things,think,this,those,through,to,today,too,under,until,up,us,very,want,was,way,we,well,went,were,what,when,where,which,while,who,whom,why,will,with,would,yet,you,your,yours,yourself,yourselves,day,feel,felt,going,little,maybe,also,around,again,tomorrow,yesterday,time,good,dont,didnt,im,ive,its,thats,cant,wasnt,isnt,lot,bit,kind,pretty,actually,something,anything,everything,nothing,someone,first,last,next,new,two,three')
    .split(',').reduce(function (o, w) { o[w] = 1; return o; }, {});
  /* the words you come back to; quoted prompt lines don't count */
  function topWords(entries, n) {
    var c = {};
    (entries || []).forEach(function (e) {
      if (!written(e)) return;
      remember(e, 'tw', function () {
        var text = String(e.body || '').split('\n').filter(function (l) { return !/^\s*>/.test(l); }).join(' ') + ' ' + (e.title || '');
        text = text.replace(TAG_RE, '$1').replace(PERSON_RE, '$1'); /* tags and @people have their own lists */
        var m = text.toLowerCase().replace(/[’']/g, '').match(/[\p{L}][\p{L}\-]{2,}/gu) || [], out = [];
        m.forEach(function (w) { w = w.replace(/^-+|-+$/g, ''); if (w.length > 2 && !STOP[w]) out.push(w); });
        return out;
      }).forEach(function (w) { c[w] = (c[w] || 0) + 1; });
    });
    return Object.keys(c).filter(function (w) { return c[w] > 1; })
      .sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); }).slice(0, n || 24)
      .map(function (w) { return { w: w, n: c[w] }; });
  }

  /* ── #hashtags in the text, a light way to tag a page as you write ── */
  var TAG_RE = /(^|[^\p{L}\p{N}&#/])#([\p{L}][\p{L}\p{N}_\-]*)/gu;
  function hashtags(text) {
    var out = [], seen = {}, m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(String(text || '')))) { var t = m[2].toLowerCase(); if (!seen[t]) { seen[t] = 1; out.push(t); } }
    return out;
  }
  function entryTags(e) { return remember(e, 'ht', function () { return hashtags((e.title || '') + ' ' + (e.body || '')); }); }
  function topHashtags(entries, n) {
    var c = {};
    (entries || []).forEach(function (e) { if (written(e)) entryTags(e).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
    return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); }).slice(0, n || 10).map(function (t) { return { tag: t, n: c[t] }; });
  }

  /* ── @people: name someone and find every page they're in. Not inside an
     email address (a@b.com) or a link; Sam and sam are the same person, shown
     as you last wrote them ── */
  var PERSON_RE = /(^|[^\p{L}\p{N}_.@/&])@([\p{L}][\p{L}\p{N}_\-]*[\p{L}\p{N}])?/gu;
  function people(text) {
    var out = [], seen = {}, m;
    PERSON_RE.lastIndex = 0;
    while ((m = PERSON_RE.exec(String(text || '')))) {
      var name = m[2] || ''; if (!name) continue;
      var k = name.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push({ key: k, name: name }); }
    }
    return out;
  }
  function entryPeople(e) { return remember(e, 'pp', function () { return people((e.title || '') + ' ' + (e.body || '')); }); }
  function personKeys(e) { return entryPeople(e).map(function (p) { return p.key; }); }
  function topPeople(entries, n) {
    var c = {};
    (entries || []).filter(written).sort(function (a, b) { return newestFirst(b, a); }).forEach(function (e) {
      entryPeople(e).forEach(function (p) {
        var x = c[p.key] || (c[p.key] = { key: p.key, name: p.name, n: 0, last: '' });
        x.n++; x.name = p.name; if ((e.date || '') > x.last) x.last = e.date || '';
      });
    });
    return Object.keys(c).map(function (k) { return c[k]; })
      .sort(function (a, b) { return b.n - a.n || (b.last > a.last ? 1 : b.last < a.last ? -1 : 0) || a.key.localeCompare(b.key); }).slice(0, n || 12);
  }

  /* ── letters to your future self ──
     {id, title, body, writtenOn, openOn, createdAt, openedOn} — sealed until openOn */
  function letterState(l, today) { return l.openedOn ? 'opened' : (l.openOn || '') <= today ? 'ready' : 'sealed'; }
  function untilLabel(today, d) {
    var n = daysBetween(today, d);
    if (n <= 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n < 14) return 'in ' + n + ' days';
    if (n < 60) return 'in ' + Math.round(n / 7) + ' weeks';
    if (n < 700) return 'in ' + Math.round(n / 30.44) + ' months';
    return 'in ' + Math.round(n / 365.25) + ' years';
  }
  function agoLabel(from, today) {
    var n = daysBetween(from, today);
    if (n <= 0) return 'today';
    if (n === 1) return 'yesterday';
    if (n < 14) return n + ' days ago';
    if (n < 60) return Math.round(n / 7) + ' weeks ago';
    if (n < 700) return Math.round(n / 30.44) + ' months ago';
    return Math.round(n / 365.25) + ' years ago';
  }

  /* ── the week in review ── weeks run Sunday to Saturday, as in Insights */
  function weekStart(dk) { return addDays(dk, -weekday(dk)); }
  function weekLabel(start) {
    var a = parts(start), end = addDays(start, 6), b = parts(end), M = function (p) { return MONTHS[p[1] - 1].slice(0, 3); };
    if (a[0] !== b[0]) return M(a) + ' ' + a[2] + ', ' + a[0] + ' – ' + M(b) + ' ' + b[2] + ', ' + b[0];
    return M(a) + ' ' + a[2] + ' – ' + (a[1] === b[1] ? '' : M(b) + ' ') + b[2];
  }
  /* whole sentences from your own words: no quoted prompts, headings or list
     stubs, nothing too short to mean much or too long to read at a glance */
  function sentences(text) {
    var out = [];
    String(text || '').split('\n').forEach(function (line) {
      if (/^\s*(>|#)/.test(line)) return;
      plain(line).split(/(?<=[.!?…])\s+/).forEach(function (x) {
        x = x.trim();
        if (x.length >= 24 && x.length <= 180 && words(x) >= 5 && !/[:]$/.test(x) && !/#\p{L}/u.test(x)) out.push(x);
      });
    });
    return out;
  }
  /* one line worth reading again: from a starred page if there is one, and the
     same line every time you look at that week */
  function weekLine(list, seed) {
    var all = [], starred = [];
    list.forEach(function (e) {
      sentences(e.body).forEach(function (t) { var c = { text: t, id: e.id, date: e.date }; all.push(c); if (e.star) starred.push(c); });
    });
    var pool = starred.length ? starred : all;
    return pool.length ? pool[hash(seed + '|' + pool.length) % pool.length] : null;
  }
  function weekRecap(entries, start) {
    var end = addDays(start, 6), prev = addDays(start, -7);
    var list = (entries || []).filter(function (e) { return written(e) && e.date >= start && e.date <= end; });
    var bd = byDay(list), total = 0, photos = 0, longest = null, prevWords = 0;
    list.forEach(function (e) {
      var w = entryWords(e); total += w; photos += (e.photos || []).length;
      if (!longest || w > longest.words) longest = { id: e.id, title: e.title || '', date: e.date, words: w };
    });
    (entries || []).forEach(function (e) { if (written(e) && e.date >= prev && e.date < start) prevWords += entryWords(e); });
    var days = [];
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i), es = bd[d] || [];
      days.push({ date: d, wrote: es.length > 0, mood: dayMood(es), words: es.reduce(function (a, e) { return a + entryWords(e); }, 0), pages: es.length });
    }
    return {
      start: start, end: end, label: weekLabel(start), days: days, pages: list.length, words: total, photos: photos,
      daysWritten: days.filter(function (d) { return d.wrote; }).length, prevWords: prevWords,
      longest: longest, line: weekLine(list, start), moods: moodDays(list).filter(function (m) { return m.n; }),
      topWords: topWords(list, 8), tags: topHashtags(list, 6), people: topPeople(list, 6)
    };
  }

  /* ── a year in the journal ── everything the Your year story shows.
     opts: {tz, cats, highlights, today}. Days after `today` don't exist yet. */
  function yearReview(entries, year, opts) {
    opts = opts || {};
    var y = String(year), from = y + '-01-01', to = y + '-12-31';
    if (opts.today && opts.today < to) to = opts.today;
    var list = (entries || []).filter(function (e) { return written(e) && e.date >= from && e.date <= to; });
    var bd = byDay(list), dayList = Object.keys(bd).sort(), total = 0, photos = 0, memos = 0, longest = null, months = {};
    list.forEach(function (e) {
      var w = entryWords(e); total += w; photos += (e.photos || []).length; memos += (e.audio || []).length;
      if (!longest || w > longest.words) longest = { id: e.id, title: e.title || '', date: e.date, words: w };
      var ym = e.date.slice(0, 7), m = months[ym] || (months[ym] = { ym: ym, words: 0, pages: 0, sum: 0, n: 0 });
      m.words += w; m.pages++;
    });
    /* longest run of days in a row inside the year */
    var best = 0, run = 0, prev = null, bestEnd = null;
    dayList.forEach(function (d) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; if (run > best) { best = run; bestEnd = d; } prev = d; });
    var moodsByDay = {};
    dayList.forEach(function (d) {
      var md = dayMood(bd[d]); if (!md) return;
      moodsByDay[d] = md;
      var m = months[d.slice(0, 7)]; m.sum += MOOD_SCORE[md]; m.n++;
    });
    var ml = Object.keys(months).sort().map(function (k) { return months[k]; });
    var busiest = ml.reduce(function (a, m) { return !a || m.words > a.words ? m : a; }, null);
    var brightest = ml.filter(function (m) { return m.n >= 3; }).reduce(function (a, m) { return !a || m.sum / m.n > a.sum / a.n ? m : a; }, null);
    var wd = byWeekday(list), tod = timeOfDay(list, opts.tz || 'UTC');
    var topWd = wd.indexOf(Math.max.apply(null, wd)), topPart = tod.reduce(function (a, x) { return x.n > a.n ? x : a; }, tod[0]);
    var moods = moodDays(list), moodTotal = moods.reduce(function (a, m) { return a + m.n; }, 0);
    var topMood = moods.reduce(function (a, m) { return m.n > a.n ? m : a; }, moods[0]);
    var hl = (opts.highlights || []).filter(function (h) { return h && h.date >= from && h.date <= to && h.text; });
    var lines = hl.length ? hl.slice().sort(function (a, b) { return (a.date < b.date ? -1 : 1); }).map(function (h) { return { text: h.text, date: h.date, id: h.entryId, kept: true }; })
      : (function () { var l = weekLine(list, y); return l ? [{ text: l.text, date: l.date, id: l.id, kept: false }] : []; })();
    var pics = [];
    list.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (e) { (e.photos || []).forEach(function (src) { pics.push({ src: src, date: e.date, id: e.id }); }); });
    /* nine spread across the year, not the first nine */
    var picks = pics.length <= 9 ? pics : [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return pics[Math.round(i * (pics.length - 1) / 8)]; });
    return {
      year: +y, from: from, to: to, wrote: dayList.reduce(function (o, d) { o[d] = 1; return o; }, {}), pages: list.length, words: total, days: dayList.length, first: dayList[0] || null,
      bestStreak: best, bestStreakEnd: bestEnd, longest: longest, photos: photos, memos: memos,
      months: ml.map(function (m) { return { ym: m.ym, words: m.words, pages: m.pages, avg: m.n ? Math.round((m.sum / m.n) * 10) / 10 : null }; }),
      busiest: busiest ? { ym: busiest.ym, words: busiest.words } : null,
      brightest: brightest ? { ym: brightest.ym, avg: Math.round((brightest.sum / brightest.n) * 10) / 10 } : null,
      weekday: wd.some(Boolean) ? WEEKDAYS[topWd] : null, part: topPart && topPart.n ? topPart.k : null,
      moods: moods, moodDays: moodTotal, topMood: topMood && topMood.n ? topMood : null, moodsByDay: moodsByDay,
      words8: topWords(list, 8), people: topPeople(list, 5), tags: topHashtags(list, 5),
      acts: opts.cats ? topActs(list, opts.cats, 5) : [], lines: lines.slice(0, 3), kept: hl.length, pics: picks
    };
  }
  /* which year the story is about: December looks at this year, January at the last */
  function reviewYear(today) { var y = +today.slice(0, 4), m = +today.slice(5, 7); return m === 1 ? y - 1 : y; }
  function inReviewSeason(today) { var m = +today.slice(5, 7); return m === 12 || m === 1; }

  /* ── guided paths ──
     run = { id, start, steps: [{ id, n, date, entryId }] }. One step a day, in
     order: the next step opens on a later day than the last one you took. A
     missed day just waits, so a path never breaks. */
  function pathProgress(path, run, today) {
    var total = path.steps.length, seen = {}, last = '', todayStep = null;
    ((run && run.steps) || []).forEach(function (s) {
      if (!s || !(s.n >= 1 && s.n <= total) || seen[s.n]) return;
      seen[s.n] = s;
      if (s.date > last) last = s.date;
      if (s.date === today) todayStep = s;
    });
    var done = 0; while (seen[done + 1]) done++;
    var finished = done >= total;
    return {
      done: done, total: total, finished: finished, last: last || null, todayStep: todayStep,
      next: finished ? null : path.steps[done],
      canStep: !finished && (!last || last < today),
      days: run && run.start ? daysBetween(run.start, today) + 1 : 0
    };
  }

  /* a memory worth a nudge: the same day six months or years back */
  function memoryNudge(entries, today) {
    var m = onThisDay(entries, today).filter(function (x) { return /year|Six/.test(x.label); })[0];
    if (!m) return null;
    var e = m.entries[m.entries.length - 1], what = (e.title || '').trim() || snippet(e, '', 60);
    return { date: m.date, id: e.id, text: m.label + ' today, you wrote “' + what + '”.' };
  }

  /* ── bringing pages in ── from Markdown or plain text: this app's own
     export (### Wednesday, December 16th, 2026 · Title, then _Mood: … _),
     headings that start with a date (## 2024-03-05 Title), a file named by
     its date (2024-03-05 Trip.md), or failing all that, one page dated by
     the file. Returns [{date, title, body, mood, star, tagName}]. */
  var MONTH_RE = MONTHS.join('|');
  var LONG_HEAD = new RegExp('^#{1,4}\\s+(?:[A-Z][a-z]+,\\s+)?(' + MONTH_RE + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?:\\s*[·—–:-]\\s*(.*))?\\s*$');
  var MONTH_HEAD = new RegExp('^#{1,3}\\s+(' + MONTH_RE + ')\\s+\\d{4}\\s*$');
  var ISO_HEAD = /^#{1,4}\s+(\d{4}-\d{2}-\d{2})(?:\s*[·—–:-]?\s*(.*))?\s*$/;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function headDate(line) {
    var m = LONG_HEAD.exec(line);
    if (m) return { date: m[3] + '-' + pad2(MONTHS.indexOf(m[1]) + 1) + '-' + pad2(+m[2]), title: (m[4] || '').trim() };
    m = ISO_HEAD.exec(line);
    if (m && parts(m[1])) return { date: m[1], title: (m[2] || '').trim() };
    return null;
  }
  function readMeta(body, page) {
    var m = /^\s*_([^_\n]*(?:Mood:|Type:|★ Starred|Activities:|Weather:|At:)[^_\n]*)_\s*(\n|$)/.exec(body);
    if (!m) return body;
    m[1].split(' · ').forEach(function (bit) {
      var mm;
      if ((mm = /^Mood:\s*(.+)$/.exec(bit))) { MOODS.forEach(function (x) { if (x.label.toLowerCase() === mm[1].trim().toLowerCase()) page.mood = x.k; }); }
      else if ((mm = /^Type:\s*(.+)$/.exec(bit))) page.tagName = mm[1].trim();
      else if ((mm = /^Activities:\s*(.+)$/.exec(bit))) page.actNames = mm[1].split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      else if ((mm = /^At:\s*(.+)$/.exec(bit))) page.place = mm[1].trim();
      else if (/Starred/.test(bit)) page.star = true;
    });
    return body.slice(m[0].length);
  }
  function parseImport(text, opts) {
    opts = opts || {};
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), pages = [], cur = null;
    lines.forEach(function (line) {
      if (MONTH_HEAD.test(line)) return; /* the export's month dividers */
      var h = headDate(line);
      if (h) { cur = { date: h.date, title: h.title, body: [], mood: null, star: false, tagName: '' }; pages.push(cur); return; }
      if (cur) cur.body.push(line);
    });
    if (pages.length) {
      return pages.map(function (p) {
        var body = p.body.join('\n').replace(/^\s*\n/, '');
        body = readMeta(body, p).replace(/^\s+|\s+$/g, '');
        p.body = body; return p;
      }).filter(function (p) { return p.body || p.title || (p.actNames && p.actNames.length); });
    }
    /* one page for the whole file */
    var name = String(opts.name || '').replace(/\.(md|markdown|txt)$/i, ''), date = opts.today || '', title = '';
    var dm = /^(\d{4}-\d{2}-\d{2})[\s_\-·]*(.*)$/.exec(name);
    if (dm && parts(dm[1])) { date = dm[1]; title = dm[2].replace(/[_]+/g, ' ').trim(); }
    else if (opts.fileDate) { date = opts.fileDate; title = name.replace(/[_]+/g, ' ').trim(); }
    else title = name.replace(/[_]+/g, ' ').trim();
    var body = lines.join('\n'), t1 = /^\s*#\s+(.+)\n/.exec(body);
    if (t1) { title = t1[1].trim(); body = body.slice(t1[0].length); }
    body = body.replace(/^\s+|\s+$/g, '');
    return body ? [{ date: date, title: title, body: body, mood: null, star: false, tagName: '' }] : []; /* an empty file brings nothing */
  }

  /* ── activities: what a day was made of ──
     The same lists as Catching Days → Journal (db.journalCats), so a tick in
     one app is a tick in the other. An entry keeps item ids in e.acts. */
  var CATS_DEFAULT = [
    { id: 'jc-feel', name: 'Feelings', items: ['Happy', 'Calm', 'Proud', 'Excited', 'Grateful', 'Tired', 'Stressed', 'Anxious', 'Sad', 'Annoyed'] },
    { id: 'jc-sleep', name: 'Sleep', items: ['Slept early', 'Slept well', 'Medium sleep', 'Bad sleep', 'Nap'] },
    { id: 'jc-health', name: 'Health', items: ['Exercise', 'Walk', 'Ate well', 'Drank water', 'Sick'] },
    { id: 'jc-hobby', name: 'Hobbies', items: ['Reading', 'Gaming', 'Music', 'Movies & TV', 'Drawing', 'Outdoors'] },
    { id: 'jc-chores', name: 'Chores', items: ['Cleaning', 'Laundry', 'Cooking', 'Shopping', 'Errands'] },
    { id: 'jc-weather', name: 'Weather', items: ['Sunny', 'Cloudy', 'Rain', 'Snow', 'Hot', 'Cold'] }
  ];
  function defaultCats() {
    return CATS_DEFAULT.map(function (c) {
      return { id: c.id, name: c.name, items: c.items.map(function (n, i) { return { id: c.id + '-' + i, name: n }; }) };
    });
  }
  /* an old save with no lists gets the defaults; an empty list stays empty */
  function cats(db) { return db && Array.isArray(db.journalCats) ? db.journalCats : defaultCats(); }
  function actIndex(list) {
    var m = {};
    (list || []).forEach(function (c) { (c.items || []).forEach(function (it) { m[it.id] = { id: it.id, name: it.name, cat: c.name }; }); });
    return m;
  }
  var MOOD_SCORE = { great: 5, good: 4, okay: 3, rough: 2, bad: 1 };
  function scoreLabel(v) { return MOODS[Math.max(0, Math.min(4, 5 - Math.round(v)))].label; }
  /* how often each activity comes up, by days */
  function topActs(entries, list, n) {
    var idx = actIndex(list), days = byDay((entries || []).filter(written)), c = {};
    Object.keys(days).forEach(function (d) {
      var seen = {};
      days[d].forEach(function (e) { (e.acts || []).forEach(function (a) { if (idx[a] && !seen[a]) { seen[a] = 1; c[a] = (c[a] || 0) + 1; } }); });
    });
    return Object.keys(c).map(function (a) { return { id: a, name: idx[a].name, cat: idx[a].cat, n: c[a] }; })
      .sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); }).slice(0, n || 12);
  }
  /* What goes with your better days: for each activity, the average mood of
     the days it was ticked against the days it wasn't. Only days with a mood
     count, and an activity needs `min` days on both sides to say anything. */
  function actLift(entries, list, min) {
    min = min || 3;
    var idx = actIndex(list), days = byDay((entries || []).filter(written)), rows = [], tot = 0, cnt = 0, per = {};
    Object.keys(days).forEach(function (d) {
      var m = dayMood(days[d]), s = MOOD_SCORE[m];
      if (!s) return;
      tot += s; cnt++;
      var seen = {};
      days[d].forEach(function (e) { (e.acts || []).forEach(function (a) { if (idx[a]) seen[a] = 1; }); });
      Object.keys(seen).forEach(function (a) { var x = per[a] = per[a] || { n: 0, sum: 0 }; x.n++; x.sum += s; });
    });
    Object.keys(per).forEach(function (a) {
      var x = per[a], rest = cnt - x.n;
      if (x.n < min || rest < min) return;
      var w = x.sum / x.n, wo = (tot - x.sum) / rest;
      rows.push({ id: a, name: idx[a].name, cat: idx[a].cat, n: x.n, rest: rest,
        with: Math.round(w * 10) / 10, without: Math.round(wo * 10) / 10, diff: Math.round((w - wo) * 10) / 10,
        withLabel: scoreLabel(w), withoutLabel: scoreLabel(wo) });
    });
    rows.sort(function (a, b) { return b.diff - a.diff || b.n - a.n; });
    return { days: cnt, items: rows };
  }

  /* ── mood over time ──
     Each day counts once (its Daily mood, as on the calendar), scored
     Great 5 … Bad 1, then averaged by week, or by month over long spans. */
  function moodSeries(entries, from, today) {
    var days = byDay((entries || []).filter(written)), keys = Object.keys(days).sort();
    var start = from || keys[0] || today;
    var unit = daysBetween(start, today) > 400 ? 'month' : 'week';
    var bucket = function (d) { return unit === 'week' ? weekStart(d) : d.slice(0, 7); };
    var acc = {};
    keys.forEach(function (d) {
      if (d < start || d > today) return;
      var s = MOOD_SCORE[dayMood(days[d])]; if (!s) return;
      var k = bucket(d), a = acc[k] = acc[k] || { sum: 0, n: 0 };
      a.sum += s; a.n++;
    });
    var points = [], k = bucket(start), end = bucket(today), guard = 0;
    while (k <= end && guard++ < 2000) {
      var a = acc[k];
      points.push({ key: k, avg: a ? Math.round((a.sum / a.n) * 100) / 100 : null, n: a ? a.n : 0 });
      k = unit === 'week' ? addDays(k, 7) : addMonths(k + '-01', 1).slice(0, 7);
    }
    return { unit: unit, points: points };
  }

  /* ── highlights: lines you kept ── */
  /* a selection worth keeping: trimmed, single-spaced, at least a few letters */
  function cleanQuote(t) {
    t = String(t || '').replace(/\s+/g, ' ').replace(/^[\s"“”'‘’\-–—*_>#]+|[\s"“”'‘’\-–—*_]+$/g, '').trim();
    return t.length >= 8 && /[a-z]/i.test(t) ? t.slice(0, 600) : '';
  }
  /* one for the day, steady through it, from lines kept more than `older` days ago when there are any */
  function quoteOfDay(list, today, older) {
    var pool = (list || []).filter(function (h) { return h && h.text && (!older || (h.date && daysBetween(h.date, today) >= older)); });
    if (!pool.length) return null;
    var seed = 0; for (var i = 0; i < today.length; i++) seed = (seed * 31 + today.charCodeAt(i)) >>> 0;
    return pool.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; })[seed % pool.length];
  }

  /* ── weather (WMO codes, as Open-Meteo gives them) ── */
  function weatherKind(code) {
    code = +code;
    if (code === 0 || code === 1) return 'sun';
    if (code === 2) return 'part';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloud';
  }
  var WEATHER_LABEL = { sun: 'Clear', part: 'Partly cloudy', cloud: 'Cloudy', fog: 'Fog', rain: 'Rain', snow: 'Snow', storm: 'Thunder' };
  function weatherLabel(w) { return w ? WEATHER_LABEL[weatherKind(w.code)] : ''; }
  /* the Weather activities a reading points to, by name (Sunny, Cloudy, Rain, Snow, Hot, Cold) */
  function weatherActs(w, list) {
    if (!w) return [];
    var k = weatherKind(w.code), names = [];
    if (k === 'sun') names.push('sunny'); else if (k === 'rain' || k === 'storm') names.push('rain');
    else if (k === 'snow') names.push('snow'); else names.push('cloudy');
    var hi = w.hi != null ? w.hi : w.t;
    if (hi != null && hi >= 28) names.push('hot');
    if (hi != null && hi <= 5) names.push('cold');
    var out = [];
    (list || []).forEach(function (c) {
      if (!/weather/i.test(c.name || '')) return;
      (c.items || []).forEach(function (it) { if (names.indexOf(String(it.name).toLowerCase()) >= 0) out.push(it.id); });
    });
    return out;
  }
  function temp(c, unit) { return c == null ? '' : Math.round(unit === 'F' ? c * 9 / 5 + 32 : c) + '°'; }

  /* ── what Catching Days says got finished on a day: tasks, project cards, milestones ── */
  function doneOn(db, date, tz) {
    var out = [], on = function (t) { return !!t && dayKey(t, tz) === date; };
    (db.assignments || []).forEach(function (a) {
      if (a.done && !a.ann && on(a.doneAt)) out.push({ kind: 'task', id: a.id, title: a.title, at: a.doneAt, projectId: a.projectId || null });
    });
    (db.projects || []).forEach(function (p) {
      var cols = p.cols || [], done = cols.filter(function (c) { return c.done; });
      if (!done.length && cols.length) done = [cols[cols.length - 1]];
      var ids = done.map(function (c) { return c.id; });
      (p.cards || []).forEach(function (c) {
        if (ids.indexOf(c.col) >= 0 && on(c.doneAt)) out.push({ kind: 'card', id: c.id, title: c.title, at: c.doneAt, projectId: p.id });
      });
      (p.miles || []).forEach(function (m) {
        if (m.done && on(m.doneAt)) out.push({ kind: 'milestone', id: m.id, title: m.name, at: m.doneAt, projectId: p.id });
      });
    });
    return out.sort(function (a, b) { return a.at - b.at; });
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
    plain: plain, snippet: snippet, lead: lead, stats: stats,
    since: since, weeklyWords: weeklyWords, timeOfDay: timeOfDay, byWeekday: byWeekday, moodDays: moodDays, topWords: topWords,
    hashtags: hashtags, topHashtags: topHashtags, people: people, topPeople: topPeople, weekStart: weekStart, weekLabel: weekLabel, sentences: sentences, weekRecap: weekRecap, letterState: letterState, untilLabel: untilLabel, agoLabel: agoLabel, promptFor: promptFor, toMarkdown: toMarkdown,
    esc: esc, renderText: renderText, greeting: greeting, memoryNudge: memoryNudge, parseImport: parseImport,
    defaultCats: defaultCats, cats: cats, actIndex: actIndex, topActs: topActs, actLift: actLift, MOOD_SCORE: MOOD_SCORE,
    moodSeries: moodSeries, yearReview: yearReview, reviewYear: reviewYear, inReviewSeason: inReviewSeason, pathProgress: pathProgress, cleanQuote: cleanQuote, quoteOfDay: quoteOfDay,
    doneOn: doneOn, weatherKind: weatherKind, weatherLabel: weatherLabel, weatherActs: weatherActs, temp: temp
  };
});
