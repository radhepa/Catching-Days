'use strict';
// Tabi's Sunday postcard (daily-letter.js): the week's pure parts.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const DL = require('../daily-letter.js');

test('a Sunday closes the week that began on Monday', () => {
  assert.equal(DL.isSunday('2026-12-06'), true);
  assert.equal(DL.isSunday('2026-12-07'), false);
  assert.deepEqual(DL.weekOf('2026-12-06'), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.deepEqual(DL.weekOf('2027-01-03').slice(0, 2), ['2026-12-28', '2026-12-29']);   // across the new year
});

test('the longest lotus path is counted in full, even where it began last week', () => {
  const hit = { '2026-11-26': 120, '2026-11-27': 120, '2026-11-28': 120, '2026-11-29': 120, '2026-11-30': 120, '2026-12-01': 120,
    '2026-12-04': 120, '2026-12-05': 120 };
  assert.deepEqual(DL.longestPath(hit, '2026-11-30', '2026-12-06'), { best: 6, end: '2026-12-01' });
  assert.deepEqual(DL.longestPath({ '2026-12-03': 90 }, '2026-11-30', '2026-12-06'), { best: 1, end: '2026-12-03' });
  assert.deepEqual(DL.longestPath({}, '2026-11-30', '2026-12-06'), { best: 0, end: null });
  // a path from before the week that stopped before Monday isn't this week's
  assert.equal(DL.longestPath({ '2026-11-28': 1, '2026-11-29': 1 }, '2026-11-30', '2026-12-06').best, 0);
});

test('the mood trend compares this week with the last', () => {
  assert.equal(DL.moodTrend(null, 3), 'none');
  assert.equal(DL.moodTrend(3.4, null), 'new');
  assert.equal(DL.moodTrend(3.8, 3.4), 'up');
  assert.equal(DL.moodTrend(3.0, 3.4), 'down');
  assert.equal(DL.moodTrend(3.5, 3.4), 'steady');
});

test('Tabi tells the week in five short lines', () => {
  const w = { net: 6 * 3600000 + 40 * 60000, prevNet: 4 * 3600000, goal: 120, path: { best: 4 }, released: 5, freshFish: 2, trend: 'up', mood: 3.8 };
  const lines = DL.weekLines(w);
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^6h 40m of focus this week\. That’s further than last week/);
  assert.match(lines[1], /longest lotus path ran 4 days/);
  assert.match(lines[2], /^5 fish let go into the pond, and 2 you’d never met before\./);
  assert.match(lines[3], /lighter than last week/);
  assert.match(lines[4], /first step’s the cheap one/);
  lines.forEach(l => assert.ok(l.length <= 160, 'lines stay short: ' + l));
});

test('a quiet week, and no focus goal, still get kind words', () => {
  const lines = DL.weekLines({ net: 0, prevNet: 0, goal: 0, path: { best: 0 }, released: 0, freshFish: 0, trend: 'none', mood: null });
  assert.equal(lines.length, 4);                                // no goal: nothing about the lotus path
  assert.match(lines[0], /^Quiet week on the water/);
  assert.match(lines[2], /Sumi keeps the diary/);
});
