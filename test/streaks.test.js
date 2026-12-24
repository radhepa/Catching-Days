'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/app-code.js');

test('a streak counts calendar days, also over a clock change', () => {
  const run = (day, days) => JSON.parse(JSON.stringify(load(['DAY', 'ymd', 'addDays', 'computeStreak'], { today: () => day }).get('computeStreak')(days)));
  assert.deepEqual(run('2026-11-02', ['2026-10-31', '2026-11-01', '2026-11-02']), { streak: 3, best: 3 });
  assert.deepEqual(run('2026-03-09', ['2026-03-08', '2026-03-07']), { streak: 2, best: 2 }, 'today isn\'t over yet');
  assert.deepEqual(run('2026-03-09', ['2026-03-01', '2026-03-02', '2026-03-04', '2026-03-04']), { streak: 0, best: 2 });
});
