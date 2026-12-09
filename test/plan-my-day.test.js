'use strict';
// "Plan my day" (planner.js, suggest): fills the free time around your
// commitments in do-score order. Runs the real planner with the app's own
// date helpers and do-score.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./helpers/app-code.js');

const NOW = Date.UTC(2026, 9, 14, 12);            // Wed Oct 14 2026, 8 AM in New York
const TODAY = '2026-10-14';
const DEFAULT_W = Function('return ' + A.declaration('blank').match(/urgency:(\{[^}]*\})/)[1])();

const noop = () => {};
const ctx = A.load([...A.DATE_HELPERS, 'fix', 'DUE_HALF_LIFE_DAYS', 'duePressure', 'workloadPressure',
  'IMP_URGENCY', 'importancePressure', 'procrastinationPressure', 'doScore', 'CONF_URGENCY', 'fixExam', 'examScore',
  'MONTH_NAMES', 'ord', 'findHabit', 'findHabitJourney', 'journeyEndDate', 'journeyAssignmentIsActive', 'picksFor'], {
  blank: { settings: { urgency: DEFAULT_W } },
  document: { addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  save: noop, toast: noop, cur: 'daily', addEventListener: noop, setInterval: noop, setTimeout: noop,
});
A.setNow(ctx, NOW);
Object.assign(ctx, {
  asg: id => ctx.db.assignments.find(a => a.id === id) || null,
  cls: id => (ctx.db.classes || []).find(c => c.id === id) || null,
  clsArchived: id => !!((ctx.db.classes || []).find(c => c.id === id) || {}).archived,
  inArchivedCls: a => ctx.clsArchived(a.classId),
  clsCol: () => '#2f7a74', clsShort: id => id, clsName: id => id,
});
A.runFile(ctx, 'planner-ical.js');
A.runFile(ctx, 'planner.js');
const Planner = ctx.Planner, addDays = ctx.get('addDays');

function plan({ assignments = [], exams = [], blocks = [], prefs = {}, ev = [] } = {}) {
  ctx.db = { savedAt: Math.random(), settings: { tz: 'America/New_York' }, classes: [], assignments, exams, journeys: [],
    planner: { blocks, routines: [], feeds: [{ id: 'f1', name: 'Classes', on: true }], prefs: { dayStart: 9 * 60, dayEnd: 17 * 60, ...prefs },
      cal: { at: 0, from: '', to: '', ev } } };
  return ctx.db;
}
let n = 0;
const task = extra => Object.assign({ id: 't' + (++n), title: 'Task', classId: null, done: false, created: NOW - 86400000 }, extra);
const at = (h, m = 0) => h * 60 + m;
const plain = x => JSON.parse(JSON.stringify(x));

test('an empty day plans nothing', () => {
  plan();
  assert.deepEqual(plain(Planner._suggest([TODAY])), []);
});

test('the most urgent task goes first, in the earliest free time, with a gap after it', () => {
  const later = task({ title: 'Read chapter 4', est: 60, due: addDays(TODAY, 6) });
  const soon = task({ title: 'HW 5', est: 60, due: addDays(TODAY, 1) });
  plan({ assignments: [later, soon] });
  const g = plain(Planner._suggest([TODAY]));
  assert.deepEqual(g.map(x => [x.src, x.start, x.dur]), [['a:' + soon.id, at(9), 60], ['a:' + later.id, at(10, 10), 60]]);
});

test('commitments are worked around: a calendar event and a busy block', () => {
  const zoned = (h, m) => ctx.PlannerICal.zonedToEpoch(2026, 10, 14, h, m, 0, 'America/New_York');
  const a = task({ title: 'Essay draft', est: 90, due: addDays(TODAY, 2) });
  plan({ assignments: [a],
    ev: [{ f: 'f1', t: 'Lecture', s: zoned(9, 0), e: zoned(10, 15) }],
    blocks: [{ id: 'b1', day: TODAY, start: at(10, 30), dur: 60, kind: 'busy', title: 'Gym' }] });
  const g = plain(Planner._suggest([TODAY]));
  assert.equal(g.length, 1);
  assert.equal(g[0].start, at(11, 30));                    // after the gym, not in the 15 minutes between
  assert.equal(g[0].dur, 90);
});

test('a long task is split into blocks no longer than maxBlock, and the day is capped at maxWork', () => {
  const big = task({ title: 'Project', est: 600, due: addDays(TODAY, 3) });
  plan({ assignments: [big], prefs: { maxBlock: 90, maxWork: 240 } });
  const g = plain(Planner._suggest([TODAY]));
  assert.ok(g.every(x => x.dur <= 90));
  assert.ok(g.reduce((s, x) => s + x.dur, 0) <= 180, 'at most 180 minutes of one task a day');
  const two = [task({ est: 200, due: addDays(TODAY, 2) }), task({ est: 200, due: addDays(TODAY, 3) })];
  plan({ assignments: two, prefs: { maxBlock: 90, maxWork: 240 } });
  assert.equal(plain(Planner._suggest([TODAY])).reduce((s, x) => s + x.dur, 0), 240);
});

test('nothing is planned after it is due, and done or announcement tasks are left out', () => {
  const due = task({ title: 'Lab report', est: 60, due: TODAY });
  plan({ assignments: [due, task({ est: 60, done: true, doneAt: NOW }), task({ est: 60, ann: true })] });
  const tomorrow = addDays(TODAY, 1);
  const g = plain(Planner._suggest([TODAY, tomorrow]));
  assert.deepEqual(g.map(x => [x.src, x.day]), [['a:' + due.id, TODAY]]);
});

test('planning a week spreads what is left over the following days', () => {
  const a = task({ title: 'Project', est: 400, due: addDays(TODAY, 5) });
  plan({ assignments: [a], prefs: { maxWork: 240 } });
  const days = [0, 1, 2].map(d => addDays(TODAY, d));
  const g = plain(Planner._suggest(days));
  assert.equal(g.reduce((s, x) => s + x.dur, 0), 400);
  assert.deepEqual([...new Set(g.map(x => x.day))], days.slice(0, 3));
});

test('time already planned ahead counts against what is left', () => {
  const a = task({ title: 'Problem set', est: 90, due: addDays(TODAY, 2) });
  plan({ assignments: [a], blocks: [{ id: 'b', day: addDays(TODAY, 1), start: at(9), dur: 60, kind: 'task', aid: a.id }] });
  const g = plain(Planner._suggest([TODAY]));
  assert.deepEqual(g.map(x => x.dur), [30]);
});

test('an exam a few days off gets study time', () => {
  plan({ exams: [{ id: 'x1', title: 'Midterm 2', classId: null, examDate: addDays(TODAY, 3), done: false }] });
  const g = plain(Planner._suggest([TODAY]));
  // three days out: 60 min × min(3, 6 − 3) = 3 hours, in blocks of at most 90
  assert.deepEqual(g.map(x => [x.src, x.dur]), [['x:x1', 90], ['x:x1', 90]]);
  plan({ exams: [{ id: 'x2', title: 'Final', classId: null, examDate: addDays(TODAY, 9), done: false }] });
  assert.deepEqual(plain(Planner._suggest([TODAY])), [], 'too far off to start yet');
});

test('a guessed length follows the kind of work in the title', () => {
  plan();
  assert.equal(Planner._guessEst(task({ title: 'CATME peer evaluation' })), 20);
  assert.equal(Planner._guessEst(task({ title: 'Lab report 3' })), 90);
  assert.equal(Planner._guessEst(task({ title: 'Something else' })), 30);
});
