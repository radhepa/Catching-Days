'use strict';
// Course calendar → tasks (planner-ical.js eventTask, planner.js
// taskFromEvent / followDeadlines): an assignment-like event becomes a task
// with its deadline and class, never twice, and follows the deadline if the
// course moves it.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const IC = require('../planner-ical.js');

const NY = 'America/New_York';
const NOW = Date.UTC(2026, 9, 14, 16);            // Wed Oct 14 2026, noon in New York
const { ctx, Planner, plan } = require('./helpers/planner-ctx.js').plannerCtx(NOW);
const at = (y, mo, d, h, mi) => IC.zonedToEpoch(y, mo, d, h, mi, 0, NY);
const CLASSES = [{ id: 'cs', name: 'CS 18000 Problem Solving' }, { id: 'chem', name: 'CHM 11500' }, { id: 'eng', name: 'English Composition' }];
const plain = x => JSON.parse(JSON.stringify(x));

/* ── reading an event ── */
test('what reads like a deadline, and what does not', () => {
  for (const t of ['HW 5 due', 'Quiz 3 - Due', 'Due: Essay 2', 'Lab report 4', 'Problem Set 6', 'Submit project proposal', 'Reading response 3'])
    assert.equal(IC.dueLike(t), true, t);
  for (const t of ['Lecture 12', 'Office hours', 'Midterm exam', 'Recitation', 'Homework 5 available', '', 'Team meeting'])
    assert.equal(IC.dueLike(t), false, t);
});

test('a clean task title: the "due" and a trailing course code come off', () => {
  assert.equal(IC.taskTitle('HW 5 due'), 'HW 5');
  assert.equal(IC.taskTitle('Quiz 3 - Due'), 'Quiz 3');
  assert.equal(IC.taskTitle('Due: Essay 2'), 'Essay 2');
  assert.equal(IC.taskTitle('Lab 4 [CHM 11500]'), 'Lab 4');
  assert.equal(IC.taskTitle('Project milestone 2 is due 11:59pm'), 'Project milestone 2');
  assert.equal(IC.taskTitle('Due'), 'Due');
});

test('the class comes from a course code (180 is 18000), then a full class name', () => {
  assert.equal(IC.classIn('HW 5 due [CS 180]', CLASSES), 'cs');
  assert.equal(IC.classIn('cs18000 project', CLASSES), 'cs');
  assert.equal(IC.classIn('Lab 4 CHM-115', CLASSES), 'chem');
  assert.equal(IC.classIn('Essay 2 for English Composition', CLASSES), 'eng');
  assert.equal(IC.classIn('MA 16100 quiz', CLASSES), null);
  assert.equal(IC.classIn('Art history', [{ id: 'a', name: 'Art' }]), null, 'a short name is too loose to match');
});

test('the due day: a midnight deadline belongs to the day before, a timed one keeps its time', () => {
  const opt = { tz: NY, classes: CLASSES, calName: 'CS 18000 calendar' };
  const late = IC.eventTask({ uid: 'u1', title: 'HW 5 due', start: at(2026, 10, 20, 23, 59), end: at(2026, 10, 20, 23, 59) }, opt);
  assert.deepEqual([late.due, late.time, late.title, late.classId, late.likely, late.key], ['2026-10-20', 23 * 60 + 59, 'HW 5', 'cs', true, 'u1']);
  const midnight = IC.eventTask({ uid: 'u2', title: 'Quiz 3 due', start: at(2026, 10, 21, 0, 0), end: at(2026, 10, 21, 0, 0) }, opt);
  assert.deepEqual([midnight.due, midnight.time], ['2026-10-20', null]);
  const allDay = IC.eventTask({ uid: 'u3', title: 'Project', allDay: true, d0: '2026-10-19', d1: '2026-10-22' }, opt);
  assert.equal(allDay.due, '2026-10-21', 'a span is due on its last day');
  const rep = IC.eventTask({ uid: 'u4', rep: true, title: 'Reading response', allDay: true, d0: '2026-10-19', d1: '2026-10-20' }, opt);
  assert.equal(rep.key, 'u4@2026-10-19', 'each week of a repeating deadline is its own task');
  const bare = IC.eventTask({ uid: '', title: 'Essay 2 due', allDay: true, d0: '2026-10-23', d1: '2026-10-24' }, opt);
  assert.equal(bare.key, bare.alt);
  assert.equal(bare.alt, 't:essay 2@2026-10-23');
});

test('the parser keeps each event\'s UID and marks occurrences of repeating ones', () => {
  const cal = ['BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:one', 'DTSTART;VALUE=DATE:20261020', 'DTEND;VALUE=DATE:20261021', 'SUMMARY:HW 5 due', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:weekly', 'DTSTART;VALUE=DATE:20261019', 'DTEND;VALUE=DATE:20261020', 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:Reading response', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261022', 'DTEND;VALUE=DATE:20261023', 'SUMMARY:No uid', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const r = IC.parse(cal, { from: '2026-10-01', to: '2026-10-31', tz: NY });
  assert.deepEqual(r.events.map(e => [e.uid, !!e.rep, e.d0]),
    [['weekly', true, '2026-10-19'], ['one', false, '2026-10-20'], ['', false, '2026-10-22'], ['weekly', true, '2026-10-26']]);
});

/* ── making the task ── */
const hw5 = { f: 'f1', t: 'HW 5 due [CS 180]', u: 'hw5-uid', ad: 1, d0: '2026-10-20', d1: '2026-10-21' };

test('one tap makes a task with the deadline and class, and a note where it came from', () => {
  const db = plan({ classes: CLASSES, ev: [hw5] });
  const r = Planner._taskFromEvent(hw5);
  assert.equal(r.made, true);
  const a = db.assignments[0];
  assert.deepEqual([a.title, a.due, a.classId, a.done], ['HW 5', '2026-10-20', 'cs', false]);
  assert.equal(a.notes, 'From Classes.');
  assert.deepEqual(plain(a.cal), { k: 'hw5-uid', alt: 't:hw 5@2026-10-20', due: '2026-10-20' });
});

test('the class picked in the popover wins, and "No class" means none', () => {
  let db = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5, 'eng');
  assert.equal(db.assignments[0].classId, 'eng');
  db = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5, '');
  assert.equal(db.assignments[0].classId, null);
});

test('no duplicates: tapping again, after a re-read, or after finishing it', () => {
  const db = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5);
  const reread = { ...hw5 };                       // the same event from a fresh read of the feed
  assert.equal(Planner._taskFromEvent(reread).made, false);
  db.assignments[0].done = true; db.assignments[0].doneAt = NOW;
  assert.equal(Planner._taskFromEvent(reread).made, false);
  assert.equal(db.assignments.length, 1);
});

test('a task you already typed in is linked, not copied', () => {
  const mine = { id: 'mine', title: 'HW 5', classId: 'cs', due: '', done: false, subs: [] };
  const db = plan({ classes: CLASSES, ev: [hw5], assignments: [mine] });
  const r = Planner._taskFromEvent(hw5);
  assert.deepEqual([r.made, r.joined, r.a.id], [false, true, 'mine']);
  assert.equal(db.assignments.length, 1);
  assert.equal(mine.due, '2026-10-20', 'it takes the calendar\'s date when it had none');
  assert.equal(mine.cal.k, 'hw5-uid');
});

test('two classes\' "Homework 5" on the same day stay two tasks', () => {
  const a = { f: 'f1', t: 'Homework 5 due CS 180', u: 'a', ad: 1, d0: '2026-10-20', d1: '2026-10-21' };
  const b = { f: 'f1', t: 'Homework 5 due CHM 115', u: 'b', ad: 1, d0: '2026-10-20', d1: '2026-10-21' };
  const db = plan({ classes: CLASSES, ev: [a, b] });
  Planner._taskFromEvent(a); Planner._taskFromEvent(b);
  assert.deepEqual(db.assignments.map(x => [x.title, x.classId]), [['Homework 5', 'cs'], ['Homework 5', 'chem']]);
});

test('a feed without UIDs still never makes the same task twice', () => {
  const ev = { f: 'f1', t: 'Essay 2 due', ad: 1, d0: '2026-10-23', d1: '2026-10-24' };
  const db = plan({ classes: CLASSES, ev: [ev] });
  Planner._taskFromEvent(ev);
  assert.equal(Planner._taskFromEvent({ ...ev }).made, false);
  assert.equal(db.assignments.length, 1);
});

test('a deadline the course moves takes its task along', () => {
  const db = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5);
  db.planner.cal.ev = [{ ...hw5, d0: '2026-10-22', d1: '2026-10-23' }];
  assert.equal(Planner._followDeadlines(), 1);
  assert.equal(db.assignments[0].due, '2026-10-22');
  assert.equal(db.assignments[0].cal.due, '2026-10-22');
  assert.equal(Planner._taskFromEvent(db.planner.cal.ev[0]).made, false, 'and it is still the same task');
});

test('a date you changed yourself, or a finished task, stays put', () => {
  const db = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5);
  db.assignments[0].due = '2026-10-19';            // you want it done early
  db.planner.cal.ev = [{ ...hw5, d0: '2026-10-22', d1: '2026-10-23' }];
  assert.equal(Planner._followDeadlines(), 0);
  assert.equal(db.assignments[0].due, '2026-10-19');

  const db2 = plan({ classes: CLASSES, ev: [hw5] });
  Planner._taskFromEvent(hw5);
  db2.assignments[0].done = true;
  db2.planner.cal.ev = [{ ...hw5, d0: '2026-10-22', d1: '2026-10-23' }];
  Planner._followDeadlines();
  assert.equal(db2.assignments[0].due, '2026-10-20');
});

test('the calendar shows a deadline that is already a task once, as that task', () => {
  const db = plan({ classes: CLASSES, ev: [hw5] });
  const before = Planner._dayModel('2026-10-20').all.filter(x => x.kind === 'event');
  assert.deepEqual(plain(before.map(x => [x.title, x.dueLike])), [['HW 5 due [CS 180]', true]]);
  Planner._taskFromEvent(hw5);
  const m = Planner._dayModel('2026-10-20');
  assert.deepEqual(Array.from(m.all, x => x.kind), ['due']);
  assert.equal(m.all[0].a.id, db.assignments[0].id);
});
