'use strict';
// Journal → Insights (journal-insights.js): what good days had in common.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const JI = require('../journal-insights.js');

const CATS = [
  { id: 'jc-feel', name: 'Feelings', items: [{ id: 'happy', name: 'Happy' }] },
  { id: 'jc-health', name: 'Health', items: [{ id: 'walk', name: 'Walk' }, { id: 'gym', name: 'Exercise' }] },
  { id: 'jc-sleep', name: 'Sleep', items: [{ id: 'bad', name: 'Bad sleep' }] },
];
let n = 0;
const entry = (date, mood, acts = [], o = {}) => ({ id: 'e' + (n++), date, mood, tagId: 'daily', acts, body: 'private words', title: '', ...o });
const day = i => `2026-11-${String(i).padStart(2, '0')}`;

test('a day takes its Daily mood, else the average of its other moods, and every tapped thing', () => {
  const days = JI.dayMoods([
    entry(day(1), 'great', ['walk']),
    entry(day(1), 'bad', ['gym'], { tagId: 'rant' }),        // the Daily wins the mood
    entry(day(2), 'good', [], { tagId: 'rant' }),
    entry(day(2), 'okay', ['walk'], { tagId: 'fitness' }),   // no Daily: 4 and 3 average
    entry(day(3), null, ['walk']),                           // no mood at all: not a day
  ]);
  assert.deepEqual(days.map(d => [d.date, d.score, d.mood]), [[day(1), 5, 'great'], [day(2), 3.5, 'good']]);
  assert.deepEqual([...days[0].acts].sort(), ['gym', 'walk']);
});

test('range and today bound the days', () => {
  const diary = [entry('2026-10-01', 'good'), entry(day(20), 'okay'), entry(day(29), 'great'), entry('2026-12-05', 'bad')];
  const all = JI.compute(diary, CATS, { today: day(30), range: 'all' });
  assert.equal(all.total, 3);                                  // the future day is left out
  const last30 = JI.compute(diary, CATS, { today: day(30), range: '30' });
  assert.equal(last30.from, '2026-11-01');
  assert.equal(last30.total, 2);
});

test('one entry never makes a pattern: three days with and three without, or it is not ranked', () => {
  const diary = [entry(day(1), 'great', ['gym']), entry(day(2), 'great', ['gym'])];
  for (let i = 3; i <= 9; i++) diary.push(entry(day(i), 'bad', ['walk']));
  const r = JI.compute(diary, CATS, { today: day(30) });
  const gym = r.acts.find(a => a.id === 'gym');
  assert.equal(gym.nWith, 2);
  assert.equal(gym.enough, false);
  assert.equal(gym.needWith, 1);
  assert.equal(gym.needWithout, 0);
  assert.ok(!r.lifts.includes(gym), 'a four-point gap on two days is still not a lift');
  assert.match(JI.notes(r)[0], /is closest: 1 more day with(out)? it\./);
});

test('lifts and drags compare days with a thing against days without it', () => {
  const diary = [];
  for (let i = 1; i <= 6; i++) diary.push(entry(day(i), 'great', ['walk']));
  for (let i = 7; i <= 12; i++) diary.push(entry(day(i), 'rough', ['bad']));
  for (let i = 13; i <= 16; i++) diary.push(entry(day(i), 'okay', ['gym']));
  const r = JI.compute(diary, CATS, { today: day(30) });
  const walk = r.acts.find(a => a.id === 'walk');
  assert.equal(walk.avgWith, 5);
  assert.equal(walk.avgWithout, 2.4);                          // (6×2 + 4×3) / 10
  assert.equal(walk.diff.toFixed(1), '2.6');
  assert.ok(walk.score < walk.diff, 'small samples are pulled toward the average before ranking');
  assert.deepEqual(r.lifts.map(a => a.id), ['walk']);
  assert.deepEqual(r.drags.map(a => a.id), ['bad', 'gym']);   // Exercise: 3.0 against 3.5
  const lines = JI.notes(r);
  assert.match(lines[0], /^Mm\. Days with Walk averaged 5\.0\. Days without it, 2\.4\./);
  assert.match(lines[1], /^Bad sleep keeps heavier company: 2\.0 on those days, 4\.2 on the rest\./);
});

test('a big sample with a steady gap outranks a small one with a bigger gap', () => {
  const diary = [];
  for (let i = 1; i <= 3; i++) diary.push(entry(day(i), 'great', ['gym']));
  for (let i = 4; i <= 15; i++) diary.push(entry(day(i), i % 2 ? 'great' : 'good', ['walk']));
  for (let i = 16; i <= 27; i++) diary.push(entry(day(i), 'okay', ['bad']));
  const r = JI.compute(diary, CATS, { today: day(30) });
  const gym = r.acts.find(a => a.id === 'gym'), walk = r.acts.find(a => a.id === 'walk');
  assert.ok(gym.diff > walk.diff);
  assert.deepEqual(r.lifts.map(a => a.id), ['walk', 'gym']);
});

test('feelings are shown but never ranked, and days with nothing tapped stay out of the comparison', () => {
  const diary = [];
  for (let i = 1; i <= 5; i++) diary.push(entry(day(i), 'great', ['happy']));
  for (let i = 6; i <= 10; i++) diary.push(entry(day(i), 'bad', ['walk']));
  for (let i = 11; i <= 20; i++) diary.push(entry(day(i), 'great'));          // nothing tapped
  const r = JI.compute(diary, CATS, { today: day(30) });
  assert.equal(r.total, 20);
  assert.equal(r.tapped, 10);
  const happy = r.acts.find(a => a.id === 'happy'), walk = r.acts.find(a => a.id === 'walk');
  assert.equal(happy.enough, true);
  assert.equal(happy.ranked, false);
  assert.ok(!r.lifts.includes(happy));
  assert.equal(walk.avgWithout, 5);                            // only the five tapped days
  assert.deepEqual(r.drags.map(a => a.id), ['walk']);
});

test('things that are no longer in a category are ignored', () => {
  const diary = [];
  for (let i = 1; i <= 8; i++) diary.push(entry(day(i), i % 2 ? 'great' : 'bad', i % 2 ? ['gone'] : ['walk']));
  const r = JI.compute(diary, CATS, { today: day(30) });
  assert.ok(!r.acts.some(a => a.id === 'gone'));
  assert.equal(r.tapped, 4);
});

test('Sumi has something to say with no pages, and never repeats your words', () => {
  const empty = JI.notes(JI.compute([], CATS, { today: day(30) }));
  assert.match(empty[0], /^Nothing to count yet\./);
  const diary = [];
  for (let i = 1; i <= 12; i++) diary.push(entry(day(i), i % 3 ? 'good' : 'okay', ['walk'], { body: 'SECRET-WORDS', title: 'SECRET-TITLE' }));
  const r = JI.compute(diary, CATS, { today: day(30) });
  const out = JSON.stringify(r, (k, v) => v instanceof Set ? [...v] : v) + JI.notes(r).join(' ');
  assert.ok(!/SECRET/.test(out), 'only dates, moods and tapped things are read');
  assert.match(JI.notes(r).join(' '), /Across 12 days, your average is 3\.7, between Okay and Good\./);
});

test('averages in words', () => {
  assert.equal(JI.moodOf(4.6), 'great');
  assert.equal(JI.moodOf(1.2), 'bad');
  assert.equal(JI.band(3.5), 'between Okay and Good');
  assert.equal(JI.band(4.05), 'about Good');
  assert.equal(JI.band(1), 'about Bad');
});
