'use strict';
// The do-score (catching-days.html, "do-score — urgency engine"): 0–100,
// higher means do it sooner. Runs the app's own functions.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./helpers/app-code.js');

const NOW = Date.UTC(2026, 9, 14, 16);            // Wed Oct 14 2026, noon in New York
const TODAY = '2026-10-14';
// the defaults a fresh install starts with, read from the app's own `blank`
const DEFAULT_W = Function('return ' + A.declaration('blank').match(/urgency:(\{[^}]*\})/)[1])();

const ctx = A.load([...A.DATE_HELPERS, 'fix', 'DUE_HALF_LIFE_DAYS', 'duePressure', 'workloadPressure',
  'IMP_URGENCY', 'importancePressure', 'procrastinationPressure', 'doScore',
  'CONF_URGENCY', 'fixExam', 'examScore'], { blank: { settings: { urgency: DEFAULT_W } } });
A.setNow(ctx, NOW);
const fresh = (settings = {}) => { ctx.db = { settings: { tz: 'America/New_York', ...settings } }; };
fresh();
const [doScore, duePressure, workloadPressure, procrastinationPressure, examScore, addDays] =
  ['doScore', 'duePressure', 'workloadPressure', 'procrastinationPressure', 'examScore', 'addDays'].map(ctx.get);
const inDays = n => addDays(TODAY, n);
const task = extra => Object.assign({ id: 't' + Math.random().toString(36).slice(2), title: 'Task', done: false }, extra);

test.beforeEach(() => fresh());

test('the clock is pinned: today is Oct 14 in New York', () => {
  assert.equal(ctx.get('today')(), TODAY);
  assert.deepEqual(DEFAULT_W, { wDue: 40, wWork: 25, wImp: 20, wProc: 15, capHrsPerDay: 3 });
});

test('finished tasks and nothing at all have no score', () => {
  assert.equal(doScore(null), null);
  assert.equal(doScore(task({ done: true, due: TODAY })), null);
});

test('overdue is always 100, whatever else it says', () => {
  assert.equal(doScore(task({ due: inDays(-1) })), 100);
  assert.equal(doScore(task({ due: inDays(-30), imp: 1 })), 100);
  fresh({ urgency: { wDue: 0, wWork: 0, wImp: 1, wProc: 0, capHrsPerDay: 3 } });
  assert.equal(doScore(task({ due: inDays(-2), imp: 1 })), 100);
});

test('due pressure halves every three days', () => {
  assert.equal(duePressure(null), null);
  assert.equal(duePressure(undefined), null);
  assert.equal(duePressure(0), 100);
  assert.equal(duePressure(-4), 100);
  assert.equal(duePressure(3), 50);
  assert.equal(duePressure(6), 33);
  assert.equal(duePressure(9), 25);
  assert.equal(duePressure(2, 2), 50);              // a custom half-life
});

test('a missing signal drops out instead of reading as calm', () => {
  // no due date, no estimate, no assigned date: importance alone decides
  assert.equal(doScore(task({ imp: 5 })), 100);
  assert.equal(doScore(task({ imp: 1 })), 10);
  assert.equal(doScore(task({})), 50);               // importance unset reads neutral
  // due today with nothing else: (100·40 + 50·20) / 60
  assert.equal(doScore(task({ due: TODAY })), 83);
});

test('sooner deadlines score higher, all else equal', () => {
  const s = [0, 1, 2, 4, 7, 14, 30].map(n => doScore(task({ due: inDays(n), imp: 3 })));
  for (let i = 1; i < s.length; i++) assert.ok(s[i] < s[i - 1], `day ${i}: ${s}`);
  assert.ok(doScore(task({ due: inDays(3), imp: 5 })) > doScore(task({ due: inDays(3), imp: 2 })));
});

test('workload: hours a day the deadline needs, against the daily cap', () => {
  const t = extra => Object.assign(task(extra), { subs: extra.subs || [] });
  assert.equal(workloadPressure(t({}), 2, 3), null);                    // no estimate
  assert.equal(workloadPressure(t({ est: 60 }), null, 3), null);        // no deadline
  assert.equal(workloadPressure(t({ est: 90 }), 1, 3), 50);             // 1.5 h/day of 3
  assert.equal(workloadPressure(t({ est: 360 }), 1, 3), 100);           // capped
  assert.equal(workloadPressure(t({ est: 90 }), 1, 6), 25);             // a bigger cap calms it
  assert.equal(workloadPressure(t({ est: 90, subs: [{ done: true }, { done: false }] }), 1, 3), 25);
  assert.equal(workloadPressure(t({ est: 10 }), 0, 3), 100);            // due today floors at an hour, never ∞
});

test('procrastination: how much of the window has gone, eased once started', () => {
  const t = extra => Object.assign(task(extra), { subs: [], log: [], logged: 0 }, extra);
  assert.equal(procrastinationPressure(t({ due: inDays(10) })), null);  // no assigned date
  const a = t({ assignedDate: inDays(-10), due: inDays(10) });
  assert.equal(procrastinationPressure(a), 50);
  assert.equal(procrastinationPressure(t({ assignedDate: inDays(-10), due: inDays(10), logged: 5 * 60000 })), 18);
  assert.equal(procrastinationPressure(t({ assignedDate: inDays(-10), due: inDays(10), subs: [{ done: true }] })), 18);
  assert.equal(procrastinationPressure(t({ assignedDate: inDays(-20), due: inDays(0) })), 100);
  assert.equal(procrastinationPressure(t({ assignedDate: inDays(5), due: inDays(10) })), 0);   // not open yet
});

test('the weights come from Settings, and a zero weight drops that signal', () => {
  const a = () => task({ due: inDays(3), imp: 5 });                    // due 50, importance 100
  assert.equal(doScore(a()), Math.round((50 * 40 + 100 * 20) / 60));
  fresh({ urgency: { wDue: 1, wWork: 0, wImp: 0, wProc: 0, capHrsPerDay: 3 } });
  assert.equal(doScore(a()), 50);
  fresh({ urgency: { wDue: 0, wWork: 0, wImp: 1, wProc: 0, capHrsPerDay: 3 } });
  assert.equal(doScore(a()), 100);
  fresh({ urgency: { wDue: 0, wWork: 0, wImp: 0, wProc: 0, capHrsPerDay: 3 } });
  assert.equal(doScore(a()), null);
});

test('every signal at once is their weighted average', () => {
  const a = task({ due: inDays(3), imp: 4, est: 270, assignedDate: inDays(-3) });
  // due 50, workload 270 min over 3 days = 1.5 h/day of 3 → 50, importance 75,
  // procrastination 3 of 6 days gone, not started → 50
  assert.equal(doScore(a), Math.round((50 * 40 + 50 * 25 + 75 * 20 + 50 * 15) / 100));
});

test('the score stays inside 0–100 and is a whole number', () => {
  for (let n = -3; n < 40; n += 3) for (const imp of [0, 1, 5]) for (const est of [0, 30, 600]) {
    const s = doScore(task({ due: inDays(n), imp, est, assignedDate: inDays(-5) }));
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 100, `${n} ${imp} ${est}: ${s}`);
  }
});

test('old rows without newer fields still score (fix fills them in)', () => {
  const old = { id: 'v2', title: 'Old row', done: false, due: inDays(1) };
  assert.equal(typeof doScore(old), 'number');
  assert.equal(JSON.stringify([old.subs, old.log, old.imp, old.ann]), '[[],[],0,false]');
});

test('exams: never stuck at 100 once the date has passed, and ready means calm', () => {
  const x = extra => Object.assign({ id: 'x', title: 'Midterm', done: false }, extra);
  assert.equal(examScore(x({ examDate: inDays(-1) })), null);
  assert.equal(examScore(x({ done: true, examDate: inDays(2) })), null);
  const notReady = examScore(x({ examDate: inDays(3), confidence: 1 }));
  const ready = examScore(x({ examDate: inDays(3), confidence: 5 }));
  assert.ok(notReady > ready, `${notReady} > ${ready}`);
  const reviewed = examScore(x({ examDate: inDays(3), reviewTasks: [{ done: true }, { done: true }] }));
  const notReviewed = examScore(x({ examDate: inDays(3), reviewTasks: [{ done: false }, { done: false }] }));
  assert.ok(notReviewed > reviewed);
});
