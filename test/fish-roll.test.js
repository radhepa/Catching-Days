'use strict';
// The fish a finished task releases (catching-days.html, pondRoll, toggleAsg):
// seeded by the task's id, rolled from the catalog as it stood when the task
// was finished, and never rerolled by unticking and ticking it again.
// Runs the app's own functions with the real catalog.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./helpers/app-code.js');

const NOW = Date.UTC(2026, 9, 14, 16);            // Wed Oct 14 2026, noon in New York
const DAY = 86400000;

const ctx = A.load([...A.DATE_HELPERS, 'POND_EDITIONS', 'pondEdition', 'pondRoll', 'pondKeepRoll', 'toggleAsg',
  'completeHabitAsg', 'uncompleteHabitAsg'], { console });
A.runFile(ctx, 'pond-catalog.js');
A.runFile(ctx, 'pond.js');
ctx.PondArt = ctx.Pond;
A.setNow(ctx, NOW);
const P = ctx.Pond, pondRoll = ctx.get('pondRoll'), toggleAsg = ctx.get('toggleAsg');
const released = [];
Object.assign(ctx, {
  save() {}, pondReleased: a => released.push(a.id),
  asg: id => ctx.db.assignments.find(a => a.id === id),
  findHabit: id => (ctx.db.habits || []).find(h => h.id === id) || null,
  advanceHabit() {},
});

/* a pond whose catalog grew from 380 to 385 species ten days ago, and the
   earlier expansions long before that */
function pond(assignments = [], adopt = {}) {
  const long = NOW - 400 * DAY;
  ctx.db = { settings: { tz: 'America/New_York' }, assignments, habits: [],
    pond: { adopt, catalog275At: long, catalog375At: long, catalog376At: long, catalog380At: long, catalog385At: NOW - 10 * DAY } };
  return ctx.db;
}
const task = (id, extra) => Object.assign({ id, title: 'Task ' + id, classId: null, done: false, doneAt: null }, extra);

/* task ids whose fish differs between the 380 and the 385 catalog */
const EDITION_SENSITIVE = (() => {
  const out = [];
  for (let i = 0; out.length < 3 && i < 5000; i++) {
    const id = 'a' + i;
    if (P.rollSpecies(id, null, 380) !== P.rollSpecies(id, null, 385)) out.push(id);
  }
  return out;
})();

test('the catalog is all there: 385 species, numbered in order', () => {
  assert.equal(P.SPEC.length, 385);
  assert.deepEqual(Array.from(P.SPEC, s => s.no), Array.from({ length: 385 }, (_, i) => i + 1));
  assert.ok(EDITION_SENSITIVE.length === 3, 'some tasks roll differently in the 380 and 385 catalogs');
});

test('a task always releases the same fish: the roll is seeded by its id', () => {
  pond();
  const a = task('hw-5', { done: true, doneAt: NOW });
  const k = pondRoll(a);
  assert.ok(P.SP[k], 'a real species');
  for (let i = 0; i < 5; i++) assert.equal(pondRoll({ ...a }), k);
  assert.equal(P.rollSpecies('hw-5', null, 385), k);
});

test('a milestone species never comes from a task', () => {
  pond();
  for (let i = 0; i < 400; i++) assert.ok(!P.SP[pondRoll(task('t' + i, { done: true, doneAt: NOW }))].milestone);
});

test('a task finished before an expansion rolls from the catalog it was finished in', () => {
  pond();
  const [id] = EDITION_SENSITIVE;
  const before = task(id, { done: true, doneAt: NOW - 20 * DAY });
  const after = task(id, { done: true, doneAt: NOW - 1 * DAY });
  assert.equal(pondRoll(before), P.rollSpecies(id, null, 380));
  assert.equal(pondRoll(after), P.rollSpecies(id, null, 385));
  assert.ok(P.SP[pondRoll(before)].no <= 380);
});

test('a pond that never stamped an expansion rolls from the first 250', () => {
  ctx.db = { settings: {}, assignments: [], pond: { adopt: {} } };
  const a = task('fresh', { done: true, doneAt: NOW });
  assert.equal(pondRoll(a), P.rollSpecies('fresh', null, 250));
});

test('a class with an adopted species gives its own fish about 30% of the time', () => {
  const kind = P.SPEC.find(s => s.rar === 'Rare').k;
  pond([], { chem: kind });
  let own = 0;
  for (let i = 0; i < 2000; i++) if (pondRoll(task('c' + i, { classId: 'chem', done: true, doneAt: NOW })) === kind) own++;
  assert.ok(own > 2000 * 0.27 && own < 2000 * 0.36, `own species ${own}/2000`);
});

test('unticking and ticking an old task again keeps its fish', () => {
  for (const id of EDITION_SENSITIVE) {
    const a = task(id, { done: true, doneAt: NOW - 20 * DAY });
    pond([a]);
    const caught = pondRoll(a);
    toggleAsg(id, false);
    assert.equal(a.done, false);
    toggleAsg(id, true);
    assert.equal(a.done, true);
    assert.equal(a.doneAt, NOW, 'it is finished again, now');
    assert.equal(pondRoll(a), caught, `task ${id} kept its fish`);
  }
});

test('a habit done before the expansion keeps its fish when unticked and ticked again', () => {
  const [id] = EDITION_SENSITIVE;
  const a = task(id, { habitId: 'h1', due: '2026-09-24', done: true, doneAt: NOW - 20 * DAY, habitOutcome: 'done' });
  const db = pond([a]);
  db.habits = [{ id: 'h1', history: [{ date: a.due, outcome: 'done' }], skipsUsedThisWeek: 0 }];
  const caught = pondRoll(a);
  toggleAsg(id, false);
  toggleAsg(id, true);
  assert.equal(pondRoll(a), caught);
});

test('a task first finished after the latest expansion rolls the same, ticked or reticked', () => {
  const a = task('new-1', { done: true, doneAt: NOW - DAY });
  pond([a]);
  const caught = pondRoll(a);
  toggleAsg('new-1', false); toggleAsg('new-1', true);
  assert.equal(pondRoll(a), caught);
});
