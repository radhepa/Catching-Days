'use strict';
// One typed line → one task (quick-add.js), and dates without a year.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/app-code.js');

const classes = [{ id: 'c1', name: 'Fall 2026 CHM 11510' }, { id: 'c2', name: 'MA 16200 Calculus II' }];
function app(day) {
  return load(['DAY', 'ymd', 'pad2', 'weekdayOf', 'mondayOf', 'addDays', 'MONTHS', 'normDue', 'dueKey', 'QA_DAYS', 'QA_NUM', 'QA_WD', 'QA_MON', 'QA_DATE', 'QA_DAY', 'quickDay', 'quickClass', 'quickTask'],
    { today: () => day, activeClasses: () => classes, clsShort: id => ({ c1: 'CHM 11510', c2: 'MA 16200 Calculus II' })[id] });
}
const ctx = app('2026-12-24');                       // a Thursday
const q = line => JSON.parse(JSON.stringify(ctx.get('quickTask')(line)));
const plain = title => ({ title, due: '', est: 0, classId: null, imp: 0 });

test('a line with everything in it', () => {
  assert.deepEqual(q('Read ch. 7 friday ~45m #calc !!'), { title: 'Read ch. 7', due: '2026-12-25', est: 45, classId: 'c2', imp: 4 });
  assert.deepEqual(q('Lab writeup due jan 14, 1.5 hours #chm'), { title: 'Lab writeup', due: '2027-01-14', est: 90, classId: 'c1', imp: 0 });
});

test('a class by its subject, and a tag that is no class at all', () => {
  assert.equal(q('Lab #chem').classId, 'c1');
  assert.equal(q('Set 9 #math').classId, 'c2');
  assert.equal(q('Set 9 #physics').classId, null);
  assert.deepEqual(q('Read ch. 7 friday #poems !!'), { title: 'Read ch. 7 #poems', due: '2026-12-25', est: 0, classId: null, imp: 4 });
});

test('days', () => {
  const due = l => q(l).due;
  assert.equal(due('Essay today'), '2026-12-24');
  assert.equal(due('Essay tomorrow'), '2026-12-25');
  assert.equal(due('Essay thursday'), '2026-12-31', 'said on a Thursday, it means the next one');
  assert.equal(due('Essay next tue'), '2026-12-29');
  assert.equal(due('Essay in 3 days'), '2026-12-27');
  assert.equal(due('Essay in two weeks'), '2027-01-07');
  assert.equal(due('Essay 1/14'), '2027-01-14');
  assert.equal(due('Essay due by Monday morning notes'), '2026-12-28');
});

test('ordinary titles are left alone', () => {
  for (const l of ['Plan Friday party', 'Read chapter 7', 'Swim 400 m', 'Buy #stamps', 'Friday', 'Watch 2001', 'Ask about section 3', 'Review mark 5']) assert.deepEqual(q(l), plain(l), l);
});

test('a date with no year is the one that makes sense for a task', () => {
  const due = (day, s) => app(day).get('normDue')(s);
  assert.equal(due('2026-12-24', 'Jan 14'), '2027-01-14');
  assert.equal(due('2026-12-24', '12/20'), '2026-12-20', 'a few days ago is simply late');
  assert.equal(due('2027-01-05', 'Dec 20'), '2026-12-20');
  assert.equal(due('2026-08-20', 'Sep 4, 2026'), '2026-09-04');
  assert.equal(due('2026-08-20', 'Feb 30'), '');
  assert.equal(due('2026-08-20', '2/29'), '2028-02-29');
});
