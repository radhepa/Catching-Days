'use strict';
// The Journal app's page-free logic: dates, words, streaks, memories, search, export, prompts.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../journal/journal-core.js');
const P = require('../journal/journal-prompts.js');

const E = (date, body, o) => Object.assign({ id: date + ':' + (body || '').slice(0, 6), date, body, title: '', createdAt: Date.parse(date + 'T12:00:00Z') }, o || {});

test('dates: adding days and months stays on the calendar', () => {
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(C.addMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(C.addMonths('2024-03-31', -1), '2024-02-29');
  assert.equal(C.addMonths('2026-12-17', -12), '2025-12-17');
  assert.equal(C.daysBetween('2026-12-01', '2026-12-17'), 16);
  assert.equal(C.longDate('2026-12-17'), 'Thursday, December 17th');
  assert.equal(C.longDate('2026-12-22', true), 'Tuesday, December 22nd, 2026');
});

test('dayKey follows the timezone, not the machine', () => {
  const ts = Date.parse('2026-12-17T03:30:00Z');
  assert.equal(C.dayKey(ts, 'America/New_York'), '2026-12-16');
  assert.equal(C.dayKey(ts, 'Asia/Tokyo'), '2026-12-17');
});

test('words: counts words, not spaces or punctuation', () => {
  assert.equal(C.words(''), 0);
  assert.equal(C.words('  Hello,   world!  '), 2);
  assert.equal(C.words("It's a well-known café — très bien."), 6);
  assert.equal(C.words('- [ ] one\n- [x] two'), 3);
  assert.equal(C.entryWords({ title: 'A day', body: 'went well' }), 4);
});

test('streak: today or yesterday keeps it alive; a gap ends it; best is remembered', () => {
  const list = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-15', '2026-12-16'].map(d => E(d, 'x'));
  let s = C.streak(list, '2026-12-17');
  assert.deepEqual([s.current, s.best, s.wroteToday, s.days], [2, 3, false, 6]);
  s = C.streak(list.concat([E('2026-12-17', 'y')]), '2026-12-17');
  assert.deepEqual([s.current, s.wroteToday], [3, true]);
  s = C.streak(list, '2026-12-18');
  assert.equal(s.current, 0, 'two days without a page ends the run');
  s = C.streak([E('2026-12-17', '   ')], '2026-12-17');
  assert.equal(s.current, 0, 'an empty page does not count');
  s = C.streak([E('2026-12-17', '', { photos: ['data:x'] })], '2026-12-17');
  assert.equal(s.current, 1, 'a photo-only page counts');
});

test('milestones', () => {
  assert.ok(C.isMilestone(7) && C.isMilestone(100) && C.isMilestone(1200));
  assert.ok(!C.isMilestone(8) && !C.isMilestone(1250));
});

test('day mood: the Daily entry wins, otherwise the newest mood', () => {
  assert.equal(C.dayMood([E('2026-12-17', 'a', { mood: 'bad', createdAt: 5 }), E('2026-12-17', 'b', { mood: 'great', createdAt: 1, tagId: 'daily' })]), 'great');
  assert.equal(C.dayMood([E('2026-12-17', 'a', { mood: 'bad', createdAt: 5 }), E('2026-12-17', 'b', { mood: 'good', createdAt: 9 })]), 'good');
  assert.equal(C.dayMood([E('2026-12-17', 'a')]), null);
});

test('on this day: a week, a month, six months and years back, only where you wrote', () => {
  const list = [E('2026-12-10', 'week'), E('2026-11-17', 'month'), E('2026-06-17', 'half'), E('2025-12-17', 'year'), E('2023-12-17', 'three'), E('2026-12-16', 'yesterday')];
  const got = C.onThisDay(list, '2026-12-17').map(m => m.label);
  assert.deepEqual(got, ['A week ago', 'A month ago', 'Six months ago', 'A year ago', '3 years ago']);
  assert.deepEqual(C.onThisDay([], '2026-12-17'), []);
});

test('search: every word must match, quotes keep phrases, filters narrow, newest first', () => {
  const list = [
    E('2026-12-01', 'Walked by the river with Sam', { mood: 'great', tagId: 'daily' }),
    E('2026-12-05', 'The river was frozen', { star: true }),
    E('2026-12-07', 'Rain all day', { photos: ['p'], tagId: 'rant' }),
    E('2026-12-08', '   ')
  ];
  assert.deepEqual(C.search(list, { q: 'river' }).map(e => e.date), ['2026-12-05', '2026-12-01']);
  assert.deepEqual(C.search(list, { q: 'river sam' }).map(e => e.date), ['2026-12-01']);
  assert.deepEqual(C.search(list, { q: '"river with"' }).map(e => e.date), ['2026-12-01']);
  assert.deepEqual(C.search(list, { starred: true }).map(e => e.date), ['2026-12-05']);
  assert.deepEqual(C.search(list, { photos: true }).map(e => e.date), ['2026-12-07']);
  assert.deepEqual(C.search(list, { mood: 'great' }).map(e => e.date), ['2026-12-01']);
  assert.deepEqual(C.search(list, { q: 'rant' }, id => (id === 'rant' ? 'Rant' : '')).map(e => e.date), ['2026-12-07'], 'the type name is searchable');
  assert.deepEqual(C.search(list, { q: 'great' }).map(e => e.date), ['2026-12-01'], 'the mood name is searchable');
  assert.equal(C.search(list, {}).length, 3, 'empty pages are left out');
});

test('snippet starts near the first match', () => {
  const e = { body: 'a '.repeat(80) + 'the lighthouse at the end of the pier was lit' };
  assert.match(C.snippet(e, 'lighthouse'), /^…/);
  assert.match(C.snippet(e, 'lighthouse'), /lighthouse/);
  assert.equal(C.snippet({ body: 'short' }, ''), 'short');
});

test('groupByMonth keeps order and labels months', () => {
  const g = C.groupByMonth([E('2026-12-05', 'a'), E('2026-12-01', 'b'), E('2026-11-30', 'c')]);
  assert.deepEqual(g.map(x => [x.label, x.entries.length]), [['December 2026', 2], ['November 2026', 1]]);
});

test('renderText escapes everything and adds light formatting', () => {
  const h = C.renderText('# Big day\nHello **bold** and *soft* <script>x</script>\n\n> a quote\n- one\n- two\n- [x] done\n- [ ] todo\n1. first\n2. second');
  assert.ok(!/<script>/.test(h), 'no raw markup gets through');
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /<h3>Big day<\/h3>/);
  assert.match(h, /<strong>bold<\/strong>/);
  assert.match(h, /<em>soft<\/em>/);
  assert.match(h, /<blockquote>a quote<\/blockquote>/);
  assert.match(h, /<ul><li>one<\/li><li>two<\/li><\/ul><ul class="checks"><li class="done">done<\/li><li class="todo">todo<\/li><\/ul>/);
  assert.match(h, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.ok(!/<em>/.test(C.renderText('2 * 3 * 4')), 'arithmetic is not italics');
  assert.match(C.renderText('" onerror="x'), /&quot; onerror=&quot;x/);
});

test('toMarkdown: oldest first, grouped by month, with mood, type and star', () => {
  const md = C.toMarkdown([
    E('2026-12-05', 'Second', { title: 'Snow', mood: 'good', tagId: 'daily', star: true }),
    E('2026-11-30', 'First'),
    E('2026-12-06', '  ')
  ], { title: 'Journal', exportedOn: '2026-12-17', tagName: id => (id === 'daily' ? 'Daily' : '') });
  assert.match(md, /^# Journal\n\n_Exported Thursday, December 17th, 2026 · 2 entries_/);
  assert.ok(md.indexOf('## November 2026') < md.indexOf('## December 2026'));
  assert.match(md, /### Saturday, December 5th, 2026 · Snow\n\n_Mood: Good · Type: Daily · ★ Starred_\n\nSecond/);
  assert.ok(!/December 6th/.test(md), 'empty pages are not exported');
});

test('prompts: same all day, different across days, skips ones you answered, ids unique', () => {
  const ids = new Set(P.PROMPTS.map(p => p.id));
  assert.equal(ids.size, P.PROMPTS.length);
  assert.ok(P.PROMPTS.length >= 100);
  P.PROMPTS.forEach(p => assert.ok(P.THEMES[p.theme], 'every prompt has a known theme: ' + p.id));
  const a = C.promptFor(P.PROMPTS, '2026-12-17', 0, {});
  assert.equal(C.promptFor(P.PROMPTS, '2026-12-17', 0, {}).id, a.id);
  const week = new Set(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map(d => C.promptFor(P.PROMPTS, d, 0, {}).id));
  assert.ok(week.size >= 4, 'days get different prompts');
  assert.notEqual(C.promptFor(P.PROMPTS, '2026-12-17', 1, {}).id, a.id, 'Another moves on');
  assert.notEqual(C.promptFor(P.PROMPTS, '2026-12-17', 0, { [a.id]: '2026-12-01' }).id, a.id, 'an answered prompt is skipped');
  const all = {}; P.PROMPTS.forEach(p => { all[p.id] = 1; });
  assert.ok(C.promptFor(P.PROMPTS, '2026-12-17', 0, all), 'when every prompt is used, they come round again');
});

test('templates have unique ids and bodies', () => {
  assert.equal(new Set(P.TEMPLATES.map(t => t.id)).size, P.TEMPLATES.length);
  P.TEMPLATES.forEach(t => assert.ok(t.name && t.body));
});

test('stats add up', () => {
  const s = C.stats([E('2026-12-16', 'one two three'), E('2026-12-17', 'four five', { title: 'six' }), E('2025-01-01', 'old')], '2026-12-17');
  assert.deepEqual([s.entries, s.words, s.month, s.year, s.current, s.days], [3, 7, 6, 6, 2, 3]);
  assert.equal(s.longest.words, 3);
});

test('weeklyWords: Sunday weeks ending this week, words and pages counted', () => {
  const w = C.weeklyWords([E('2026-12-13', 'one two'), E('2026-12-17', 'three'), E('2026-12-06', 'four five six'), E('2026-09-01', 'too old')], '2026-12-17', 3);
  assert.deepEqual(w.map(x => [x.start, x.end, x.words, x.pages]), [
    ['2026-11-29', '2026-12-05', 0, 0], ['2026-12-06', '2026-12-12', 3, 1], ['2026-12-13', '2026-12-19', 3, 2]]);
});

test('timeOfDay, byWeekday and moodDays', () => {
  const at = h => Date.parse(`2026-12-10T${String(h).padStart(2, '0')}:00:00Z`);
  const tod = C.timeOfDay([E('2026-12-10', 'a', { createdAt: at(13) }), E('2026-12-10', 'b', { createdAt: at(23) }), E('2026-12-10', 'c', { createdAt: at(2) })], 'UTC');
  assert.deepEqual(tod.map(x => x.n), [0, 1, 0, 2]);
  const wd = C.byWeekday([E('2026-12-13', 'a'), E('2026-12-13', 'b'), E('2026-12-14', 'c')]);
  assert.deepEqual(wd, [1, 1, 0, 0, 0, 0, 0], 'two pages on one Sunday count as one day');
  const md = C.moodDays([E('2026-12-13', 'a', { mood: 'good' }), E('2026-12-14', 'b', { mood: 'good' }), E('2026-12-15', 'c', { mood: 'bad' })]);
  assert.deepEqual(md.map(x => x.n), [0, 2, 0, 0, 1]);
});

test('topWords leaves out small words and answered prompts', () => {
  const tw = C.topWords([E('2026-12-13', '> What made you happy today?\nThe river was calm. River walks help.'), E('2026-12-14', 'Another river evening, calm again.')]);
  assert.deepEqual(tw.slice(0, 2), [{ w: 'river', n: 3 }, { w: 'calm', n: 2 }]);
  assert.ok(!tw.some(x => x.w === 'happy'), 'the quoted prompt does not count');
});

test('hashtags: found anywhere, case-folded, not inside words or entities', () => {
  assert.deepEqual(C.hashtags('Run with #Sam, then #gratitude. a#b &#39; #2x #gratitude'), ['sam', 'gratitude']);
  assert.deepEqual(C.topHashtags([E('2026-12-13', '#run #sleep'), E('2026-12-14', '#run')]), [{ tag: 'run', n: 2 }, { tag: 'sleep', n: 1 }]);
  assert.deepEqual(C.search([E('2026-12-13', 'a #run'), E('2026-12-14', 'running')], { hashtag: 'run' }).map(e => e.date), ['2026-12-13']);
  assert.match(C.renderText('a #walk'), /<span class="ht">#walk<\/span>/);
});

test('letters: sealed until their day, then ready, then opened', () => {
  assert.equal(C.letterState({ openOn: '2027-12-17' }, '2026-12-17'), 'sealed');
  assert.equal(C.letterState({ openOn: '2026-12-17' }, '2026-12-17'), 'ready');
  assert.equal(C.letterState({ openOn: '2026-12-17', openedOn: '2026-12-17' }, '2026-12-17'), 'opened');
  assert.equal(C.untilLabel('2026-12-17', '2026-12-18'), 'tomorrow');
  assert.equal(C.untilLabel('2026-12-17', '2027-01-17'), 'in 4 weeks');
  assert.equal(C.untilLabel('2026-12-17', '2027-06-17'), 'in 6 months');
  assert.equal(C.untilLabel('2026-12-17', '2031-12-17'), 'in 5 years');
  assert.equal(C.agoLabel('2025-12-17', '2026-12-17'), '12 months ago');
  assert.equal(C.agoLabel('2024-12-17', '2026-12-17'), '2 years ago');
});

test('week recap: Sunday to Saturday, days, moods, words and a line worth keeping', () => {
  assert.equal(C.weekStart('2026-12-17'), '2026-12-13', 'a Thursday belongs to the week from Sunday');
  assert.equal(C.weekStart('2026-12-13'), '2026-12-13');
  assert.equal(C.weekLabel('2026-12-13'), 'Dec 13 – 19');
  assert.equal(C.weekLabel('2026-11-29'), 'Nov 29 – Dec 5');
  assert.equal(C.weekLabel('2026-12-27'), 'Dec 27, 2026 – Jan 2, 2027');
  const list = [
    E('2026-12-06', 'one two three four'),
    E('2026-12-13', 'Walked to the river after class and sat a while. Short.', { mood: 'good', tagId: 'daily' }),
    E('2026-12-13', '> What made you smile today?\nThe river again', { id: 'b' }),
    E('2026-12-15', '# Highlights\n- milk\nThe exam went better than I feared it would, honestly.', { star: true, id: 'star', photos: ['x'] }),
    E('2026-12-20', 'next week, not this one')
  ];
  const r = C.weekRecap(list, '2026-12-13');
  assert.equal(r.end, '2026-12-19');
  assert.equal(r.pages, 3);
  assert.equal(r.daysWritten, 2);
  assert.equal(r.photos, 1);
  assert.equal(r.prevWords, 4);
  assert.deepEqual(r.days.map(d => d.wrote), [true, false, true, false, false, false, false]);
  assert.equal(r.days[0].mood, 'good');
  assert.equal(r.days[0].pages, 2);
  assert.deepEqual(r.moods.map(m => [m.k, m.n]), [['good', 1]]);
  assert.equal(r.line.id, 'star', 'a starred page gives the line');
  assert.equal(r.line.text, 'The exam went better than I feared it would, honestly.');
  assert.deepEqual(C.weekRecap(list, '2026-12-13').line, r.line, 'the same line every time');
  assert.equal(r.longest.id, 'star');
  assert.ok(r.topWords.some(w => w.w === 'river'));
  const empty = C.weekRecap(list, '2026-11-01');
  assert.equal(empty.pages, 0);
  assert.equal(empty.line, null);
});

test('sentences skip prompts, headings, list stubs and fragments', () => {
  assert.deepEqual(C.sentences('> A quoted prompt that is long enough to count.\n# A heading that is also long enough\n- milk\nOk.\nI finally called my grandmother back today. She laughed.'),
    ['I finally called my grandmother back today.']);
});

test('@people: found in text, not in emails, the same person whatever the case', () => {
  assert.deepEqual(C.people('Lunch with @Sam and @lin. Mail a@b.com, @sam again, @ alone, (@Mo-Li)'),
    [{ key: 'sam', name: 'Sam' }, { key: 'lin', name: 'lin' }, { key: 'mo-li', name: 'Mo-Li' }]);
  assert.deepEqual(C.people('@x and x@y and https://a.b/@handle'), [], 'one letter, emails and links are left alone');
  const list = [E('2026-12-01', 'Coffee with @sam'), E('2026-12-03', '@Sam and @Lin at the river'), E('2026-12-04', 'alone')];
  assert.deepEqual(C.topPeople(list), [{ key: 'sam', name: 'Sam', n: 2, last: '2026-12-03' }, { key: 'lin', name: 'Lin', n: 1, last: '2026-12-03' }]);
  assert.deepEqual(C.search(list, { person: 'sam' }).map(e => e.date), ['2026-12-03', '2026-12-01']);
  assert.match(C.renderText('Met @Sam at #cafe, a@b.com'), /Met <span class="pp">@Sam<\/span> at <span class="ht">#cafe<\/span>, a@b\.com/);
  assert.deepEqual(C.weekRecap(list, '2026-11-29').people.map(p => p.key), ['sam', 'lin']);
});

test('topWords leaves #tags and @people to their own lists', () => {
  const tw = C.topWords([E('2026-12-13', 'river with @Sam #walks'), E('2026-12-14', 'river again @sam #walks')]);
  assert.deepEqual(tw.map(x => x.w), ['river']);
});

test('a page with only a voice memo counts as written', () => {
  assert.equal(C.written({ body: '', title: '', audio: [{ id: 'm', src: 'data:audio/webm;base64,AA', dur: 3 }] }), true);
  assert.equal(C.written({ body: '', title: '', audio: [] }), false);
});

test('memory nudge: the same day six months or years back, never last week', () => {
  const list = [E('2025-12-17', 'snow', { title: 'First snow', id: 'y1' }), E('2026-12-10', 'last week')];
  assert.deepEqual(C.memoryNudge(list, '2026-12-17'), { date: '2025-12-17', id: 'y1', text: 'A year ago today, you wrote “First snow”.' });
  assert.equal(C.memoryNudge([E('2026-12-10', 'last week')], '2026-12-17'), null);
  assert.match(C.memoryNudge([E('2026-06-17', 'Summer started with a long swim at the lake')], '2026-12-17').text, /^Six months ago today, you wrote “Summer started/);
});

test('import: the Markdown export comes back as the same pages', () => {
  const src = [E('2026-11-30', 'Last of November.'), E('2026-12-16', 'Finished it.\n\n- a', { title: 'Done!', mood: 'good', tagId: 'daily', star: true })];
  const md = C.toMarkdown(src, { title: 'Journal', exportedOn: '2026-12-17', tagName: id => (id === 'daily' ? 'Daily' : '') });
  assert.deepEqual(C.parseImport(md, { today: '2026-12-17' }), [
    { date: '2026-11-30', title: '', body: 'Last of November.', mood: null, star: false, tagName: '' },
    { date: '2026-12-16', title: 'Done!', body: 'Finished it.\n\n- a', mood: 'good', star: true, tagName: 'Daily' }
  ]);
});

test('import: date headings, dated file names, and plain files', () => {
  assert.deepEqual(C.parseImport('## 2024-03-05 Lake\nA\n## 2024-03-06\nB').map(p => [p.date, p.title, p.body]), [['2024-03-05', 'Lake', 'A'], ['2024-03-06', '', 'B']]);
  assert.deepEqual(C.parseImport('# Trip\nWe went.', { name: '2024-03-05 Lake trip.md', today: '2026-12-17' })[0], { date: '2024-03-05', title: 'Trip', body: 'We went.', mood: null, star: false, tagName: '' });
  const plain = C.parseImport('Just words.\r\nMore.', { name: 'notes_from_camp.txt', today: '2026-12-17', fileDate: '2025-07-01' })[0];
  assert.deepEqual([plain.date, plain.title, plain.body], ['2025-07-01', 'notes from camp', 'Just words.\nMore.']);
  assert.equal(C.parseImport('   ', { name: 'empty.md', today: '2026-12-17' }).length, 0, 'an empty file brings nothing');
});

/* ── round 7: activities, weather, place ── */
test('a mood on its own is a page too, and keeps the streak', () => {
  assert.equal(C.written({ body: '', mood: 'good' }), true);
  assert.equal(C.streak([{ date: '2026-12-23', body: 'x' }, { date: '2026-12-24', body: '', mood: 'okay' }], '2026-12-24').current, 2);
});

test('lead: an untitled page goes by its opening sentence, and the rest follows on', () => {
  assert.deepEqual(C.lead({ title: ' Lab day ', body: 'It **worked**.' }), { title: 'Lab day', rest: 'It worked.' });
  assert.deepEqual(C.lead({ body: 'Woke up late but got to class. Talked with Maya.\n\n- one' }), { title: 'Woke up late but got to class', rest: 'Talked with Maya. one' });
  assert.deepEqual(C.lead({ body: '> What went well?\n\nThe lab.' }), { title: 'What went well?', rest: 'The lab.' });
  assert.deepEqual(C.lead({ body: 'short' }), { title: 'short', rest: '' });
  assert.deepEqual(C.lead({ body: '', mood: 'good' }), { title: '', rest: '' });
  const l = C.lead({ body: 'word '.repeat(40) });
  assert.ok(l.title.length <= 71 && l.title.endsWith('word…') && l.rest.startsWith('…word'));
});

test('[[Topic]] links read as their name', () => {
  assert.equal(C.plain('Went to [[Chemistry]] and [[Calc|the maths]]'), 'Went to Chemistry and the maths');
  assert.match(C.renderText('[[Calc|the maths]] <b>'), /<span class="wk-t">the maths<\/span> &lt;b&gt;/);
});

test('a page with only activities ticked counts as written', () => {
  assert.equal(C.written({ body: '', acts: ['jc-health-1'] }), true);
  assert.equal(C.written({ body: '', acts: [] }), false);
});

test('default activity lists match Catching Days ids, and an empty list stays empty', () => {
  const d = C.defaultCats();
  assert.equal(d[2].items[1].id, 'jc-health-1');
  assert.equal(d[2].items[1].name, 'Walk');
  assert.equal(C.cats({}).length, 6);
  assert.equal(C.cats({ journalCats: [] }).length, 0);
});

test('actLift compares mood on days with and without an activity', () => {
  const cats = C.defaultCats(), walk = 'jc-health-1', bad = 'jc-sleep-3', es = [];
  const day = i => '2026-11-' + String(i + 1).padStart(2, '0');
  for (let i = 0; i < 12; i++) {
    const acts = [];
    if (i < 5) acts.push(walk);
    if (i >= 8) acts.push(bad);
    es.push({ id: 'e' + i, date: day(i), body: 'x', mood: i < 5 ? 'great' : i >= 8 ? 'rough' : 'okay', tagId: 'daily', acts, createdAt: i });
  }
  es.push({ id: 'n', date: day(20), body: 'no mood', acts: [walk] });
  const r = C.actLift(es, cats, 3);
  assert.equal(r.days, 12);
  const w = r.items.find(x => x.id === walk), b = r.items.find(x => x.id === bad);
  assert.equal(w.n, 5); assert.equal(w.with, 5); assert.equal(w.withLabel, 'Great');
  assert.ok(w.diff > 2);
  assert.ok(b.diff < 0); assert.equal(b.withLabel, 'Rough');
  assert.equal(r.items[0].id, walk);
  assert.equal(r.items[r.items.length - 1].id, bad);
  /* too few days on one side says nothing */
  assert.equal(C.actLift(es.slice(0, 4), cats, 3).items.length, 0);
});

test('topActs counts days, not pages, and search filters by activity', () => {
  const cats = C.defaultCats(), es = [
    { id: 'a', date: '2026-12-01', body: 'one', acts: ['jc-hobby-0'] },
    { id: 'b', date: '2026-12-01', body: 'two', acts: ['jc-hobby-0', 'jc-chores-2'] },
    { id: 'c', date: '2026-12-02', body: 'three', acts: ['jc-hobby-0'], place: 'Lisbon' }
  ];
  const top = C.topActs(es, cats);
  assert.deepEqual(top.map(x => [x.name, x.n]), [['Reading', 2], ['Cooking', 1]]);
  assert.equal(C.search(es, { act: 'jc-chores-2' }).length, 1);
  const ix = C.actIndex(cats);
  assert.equal(C.search(es, { q: 'cooking' }, null, a => ix[a].name).length, 1);
  assert.equal(C.search(es, { q: 'lisbon' }).length, 1);
});

test('weather codes map to labels and to the Weather activities', () => {
  const cats = C.defaultCats();
  assert.equal(C.weatherLabel({ code: 0 }), 'Clear');
  assert.equal(C.weatherLabel({ code: 63 }), 'Rain');
  assert.equal(C.weatherLabel({ code: 95 }), 'Thunder');
  assert.deepEqual(C.weatherActs({ code: 1, hi: 31 }, cats), ['jc-weather-0', 'jc-weather-4']);
  assert.deepEqual(C.weatherActs({ code: 73, hi: -2 }, cats), ['jc-weather-3', 'jc-weather-5']);
  assert.deepEqual(C.weatherActs({ code: 3, hi: 12 }, cats), ['jc-weather-1']);
  assert.deepEqual(C.weatherActs({ code: 3 }, []), []);
  assert.equal(C.temp(10, 'F'), '50°');
  assert.equal(C.temp(9.6, 'C'), '10°');
});

test('export writes activities, weather and place; import reads activities and place back', () => {
  const ix = C.actIndex(C.defaultCats());
  const md = C.toMarkdown([{ id: 'a', date: '2026-12-02', title: 'Walk day', body: 'Long walk.', mood: 'good', acts: ['jc-health-1', 'jc-hobby-0'], weather: { code: 61, t: 8.4 }, place: 'Leeds', createdAt: 1 }],
    { actName: a => ix[a].name });
  assert.match(md, /_Mood: Good · Activities: Walk, Reading · Weather: Rain, 8°C · At: Leeds_/);
  const back = C.parseImport(md, { today: '2026-12-17' });
  assert.equal(back.length, 1);
  assert.deepEqual(back[0].actNames, ['Walk', 'Reading']);
  assert.equal(back[0].place, 'Leeds');
  assert.equal(back[0].mood, 'good');
  assert.equal(back[0].body, 'Long walk.');
  /* an italic first line that isn't the meta line stays in the page */
  const p = C.parseImport('## 2024-03-05 Beach\n\n_At the beach all day_\n\nSun.', {});
  assert.match(p[0].body, /At the beach all day/);
});

/* ── round 9: mood over time, highlights ── */
test('moodSeries averages day moods by week, with empty weeks left as gaps', () => {
  const es = [
    E('2026-12-14', 'a', { mood: 'great', tagId: 'daily' }), E('2026-12-15', 'b', { mood: 'okay' }),
    E('2026-12-01', 'c', { mood: 'bad' }),
    E('2026-12-16', 'd', { mood: 'rough' }), E('2026-12-16', 'e', { mood: 'good', tagId: 'daily', createdAt: 1 })
  ];
  const s = C.moodSeries(es, '2026-11-30', '2026-12-17');
  assert.equal(s.unit, 'week');
  assert.deepEqual(s.points.map(p => p.key), [C.weekStart('2026-11-30'), C.weekStart('2026-12-07'), C.weekStart('2026-12-14')].filter((v, i, a) => a.indexOf(v) === i));
  const last = s.points[s.points.length - 1];
  assert.equal(last.n, 3);
  assert.equal(last.avg, 4); /* great 5, okay 3, the 16th's Daily good 4 */
  assert.equal(s.points.find(p => p.key === C.weekStart('2026-12-07')).avg, null); /* a week with no moods is a gap */
  const long = C.moodSeries(es, '2024-01-01', '2026-12-17');
  assert.equal(long.unit, 'month');
  assert.equal(long.points[0].key, '2024-01');
  assert.equal(long.points[long.points.length - 1].key, '2026-12');
});

test('cleanQuote trims selections and quoteOfDay is steady for a day', () => {
  assert.equal(C.cleanQuote('  “The light came in   sideways.”\n'), 'The light came in sideways.');
  assert.equal(C.cleanQuote('ok'), '');
  assert.equal(C.cleanQuote('- **Kept this one**'), 'Kept this one');
  const hs = [{ id: 'a', text: 'one line kept', date: '2026-01-01' }, { id: 'b', text: 'another line kept', date: '2026-12-16' }];
  assert.equal(C.quoteOfDay(hs, '2026-12-17', 30).id, 'a');
  assert.equal(C.quoteOfDay(hs, '2026-12-17').id, C.quoteOfDay(hs.slice().reverse(), '2026-12-17').id);
  assert.equal(C.quoteOfDay([], '2026-12-17'), null);
});

/* ── round 11: your year ── */
test('yearReview sums a year, finds its best run, busiest month and lines', () => {
  const es = [
    E('2025-12-31', 'last year one two three'),
    E('2026-01-01', 'New year. The light was low and gold over the river this morning.', { mood: 'great', tagId: 'daily', photos: ['a'] }),
    E('2026-01-02', 'one two three four', { mood: 'good', tagId: 'daily', acts: ['jc-health-1'] }),
    E('2026-01-03', 'one two #walk @Sam', { mood: 'good', tagId: 'daily', acts: ['jc-health-1'] }),
    E('2026-03-10', 'a much longer page with many many words in it to be the longest of all', { mood: 'rough', photos: ['b', 'c'] }),
    E('2026-12-20', 'future page that has not happened'),
  ];
  const r = C.yearReview(es, 2026, { tz: 'UTC', cats: C.defaultCats(), highlights: [{ id: 'h', entryId: 'x', date: '2026-01-02', text: 'kept this' }], today: '2026-12-17' });
  assert.equal(r.pages, 4);
  assert.equal(r.days, 4);
  assert.equal(r.bestStreak, 3);
  assert.equal(r.bestStreakEnd, '2026-01-03');
  assert.equal(r.first, '2026-01-01');
  assert.equal(r.photos, 3);
  assert.equal(r.longest.date, '2026-03-10');
  assert.equal(r.busiest.ym, '2026-01');
  assert.equal(r.topMood.k, 'good');
  assert.equal(r.acts[0].name, 'Walk');
  assert.equal(r.people[0].name, 'Sam');
  assert.equal(r.tags[0].tag, 'walk');
  assert.equal(r.lines[0].text, 'kept this');
  assert.equal(r.kept, 1);
  assert.equal(r.pics.length, 3);
  assert.equal(r.moodsByDay['2026-01-01'], 'great');
  /* without kept lines, a line of its own comes from the pages */
  const r2 = C.yearReview(es, 2026, { today: '2026-12-17' });
  assert.equal(r2.lines.length, 1);
  assert.equal(r2.lines[0].kept, false);
  assert.equal(C.reviewYear('2027-01-05'), 2026);
  assert.equal(C.reviewYear('2026-12-17'), 2026);
  assert.equal(C.inReviewSeason('2026-06-01'), false);
  assert.equal(C.yearReview([], 2020, {}).pages, 0);
});

test('guided paths: ids are unique and steps go one a day, in order', () => {
  const ids = P.PATHS.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  P.PATHS.forEach(p => {
    assert.ok(p.steps.length >= 5 && p.steps.length <= 10, p.id);
    p.steps.forEach((s, i) => { assert.equal(s.n, i + 1); assert.ok(s.title && s.text); });
  });
  const p = P.PATHS.find(x => x.id === 'hardweek5');
  let r = C.pathProgress(p, { start: '2026-12-01', steps: [] }, '2026-12-01');
  assert.equal(r.done, 0); assert.equal(r.canStep, true); assert.equal(r.next.n, 1); assert.equal(r.days, 1);
  // a step taken today: the next one waits for tomorrow
  r = C.pathProgress(p, { start: '2026-12-01', steps: [{ id: 's1', n: 1, date: '2026-12-01' }] }, '2026-12-01');
  assert.equal(r.done, 1); assert.equal(r.canStep, false); assert.equal(r.todayStep.n, 1); assert.equal(r.next.n, 2);
  // a missed day just waits
  r = C.pathProgress(p, { start: '2026-12-01', steps: [{ id: 's1', n: 1, date: '2026-12-01' }] }, '2026-12-09');
  assert.equal(r.canStep, true); assert.equal(r.next.n, 2); assert.equal(r.todayStep, null);
  // duplicates (two devices) and gaps don't count twice or skip ahead
  r = C.pathProgress(p, { steps: [{ id: 's1', n: 1, date: '2026-12-01' }, { id: 's1', n: 1, date: '2026-12-02' }, { id: 's3', n: 3, date: '2026-12-03' }] }, '2026-12-04');
  assert.equal(r.done, 1); assert.equal(r.next.n, 2);
  const all = p.steps.map((s, i) => ({ id: 's' + s.n, n: s.n, date: '2026-12-0' + (i + 1) }));
  r = C.pathProgress(p, { steps: all }, '2026-12-09');
  assert.equal(r.finished, true); assert.equal(r.canStep, false); assert.equal(r.next, null);
  assert.equal(C.pathProgress(p, null, '2026-12-09').done, 0);
});

test('projects: what got finished on a day, and filtering pages by project', () => {
  const at = h => Date.parse('2026-12-17T' + h + ':00:00Z');   // 12:00Z..23:00Z is Dec 17 in New York
  const db = {
    assignments: [
      { id: 'a1', title: 'Solder', done: true, doneAt: at('20'), projectId: 'p1' },
      { id: 'a2', title: 'Laundry', done: true, doneAt: at('14') },
      { id: 'a3', title: 'Not yet', done: false, doneAt: null },
      { id: 'a4', title: 'An announcement', done: true, doneAt: at('15'), ann: true },
      { id: 'a5', title: 'Late night, next day there', done: true, doneAt: Date.parse('2026-12-18T06:00:00Z') }
    ],
    projects: [{ id: 'p1', cols: [{ id: 'todo' }, { id: 'done', done: true }],
      cards: [{ id: 'k1', title: 'PID', col: 'done', doneAt: at('16') }, { id: 'k2', title: 'Moved back', col: 'todo', doneAt: at('16') }],
      miles: [{ id: 'm1', name: 'Demo', done: true, doneAt: at('18') }, { id: 'm2', name: 'Later', done: false }] },
      { id: 'p2', cols: [{ id: 'a' }, { id: 'b' }], cards: [{ id: 'k3', title: 'No done column', col: 'b', doneAt: at('13') }] }]
  };
  const d = C.doneOn(db, '2026-12-17', 'America/New_York');
  assert.deepEqual(d.map(x => x.kind + ':' + x.id), ['card:k3', 'task:a2', 'card:k1', 'milestone:m1', 'task:a1']);
  assert.equal(d.find(x => x.id === 'a1').projectId, 'p1');
  assert.deepEqual(C.doneOn({}, '2026-12-17', 'America/New_York'), []);
  const pages = [E('2026-12-17', 'robot day', { projects: ['p1'] }), E('2026-12-16', 'other')];
  assert.deepEqual(C.search(pages, { project: 'p1' }).map(e => e.body), ['robot day']);
});
