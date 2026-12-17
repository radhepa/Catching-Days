'use strict';
// The Journal's daily writing reminder: when it is due, in the right timezone.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../journal/journal-remind.js');

const cfg = o => Object.assign({ on: true, time: '20:30', days: [0, 1, 2, 3, 4, 5, 6] }, o || {});
const at = (date, weekday, h, m) => ({ date, weekday, mins: h * 60 + m });

test('clock reads the date, weekday and minute in a timezone', () => {
  const ts = Date.parse('2026-12-18T02:15:00Z'); // 9:15 PM on Thursday the 17th in New York
  assert.deepEqual(R.clock(ts, 'America/New_York'), { date: '2026-12-17', weekday: 4, mins: 21 * 60 + 15 });
  assert.deepEqual(R.clock(ts, 'UTC'), { date: '2026-12-18', weekday: 5, mins: 2 * 60 + 15 });
  assert.equal(R.clock(ts, 'Not/AZone').date, '2026-12-18', 'a bad timezone falls back to UTC');
});

test('due once the time has come, on a chosen day, until you write or it has fired', () => {
  const thu = d => at('2026-12-17', 4, ...d);
  assert.equal(R.due(cfg(), thu([20, 29]), null, false), false, 'not before the time');
  assert.equal(R.due(cfg(), thu([20, 30]), null, false), true);
  assert.equal(R.due(cfg(), thu([23, 50]), null, false), true, 'still due later that evening');
  assert.equal(R.due(cfg(), thu([21, 0]), '2026-12-17', false), false, 'once a day');
  assert.equal(R.due(cfg(), thu([21, 0]), '2026-12-16', false), true);
  assert.equal(R.due(cfg(), thu([21, 0]), null, true), false, 'not after you have written');
  assert.equal(R.due(cfg({ on: false }), thu([21, 0]), null, false), false);
  assert.equal(R.due(cfg({ days: [1, 2, 3, 5] }), thu([21, 0]), null, false), false, 'not on an unchosen day');
  assert.equal(R.due(cfg({ time: 'nope' }), thu([21, 0]), null, false), false);
});

test('wrote counts only pages with something in them', () => {
  assert.equal(R.wrote([{ date: '2026-12-17', body: '  ' }], '2026-12-17'), false);
  assert.equal(R.wrote([{ date: '2026-12-17', body: 'hi' }], '2026-12-17'), true);
  assert.equal(R.wrote([{ date: '2026-12-16', body: 'hi' }], '2026-12-17'), false);
});

test('labels read like speech', () => {
  assert.equal(R.timeLabel('20:30'), '8:30 PM');
  assert.equal(R.timeLabel('00:00'), '12 AM');
  assert.equal(R.timeLabel('12:05'), '12:05 PM');
  assert.equal(R.daysLabel([0, 1, 2, 3, 4, 5, 6]), 'every day');
  assert.equal(R.daysLabel([5, 1, 2, 3, 4]), 'on weekdays');
  assert.equal(R.daysLabel([6, 0]), 'on weekends');
  assert.equal(R.daysLabel([1, 3]), 'on Mon, Wed');
  assert.equal(R.daysLabel([0, 1, 2, 3, 4, 5]), 'every day but Sat');
});
