'use strict';
// Two pages (Catching Days and the Journal app) saving into one browser storage.
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../sync-core.js');
const M = require('../tab-merge.js');

const J = o => JSON.stringify(o);
const absorb = (base, local, incoming, keep) => M.absorb(base == null ? null : J(base), local, J(incoming), { core, keep });

test('an entry written in the other tab is kept alongside this tab\'s new task', () => {
  const base = { savedAt: 1, assignments: [{ id: 'a1', title: 'Essay' }], diary: [] };
  const app = { savedAt: 3, assignments: [{ id: 'a1', title: 'Essay' }, { id: 'a2', title: 'Lab' }], diary: [] };
  const journal = { savedAt: 2, assignments: [{ id: 'a1', title: 'Essay' }], diary: [{ id: 'e1', body: 'Dear diary' }] };
  const r = absorb(base, app, journal);
  assert.deepEqual(r.db.assignments.map(a => a.id), ['a1', 'a2']);
  assert.deepEqual(r.db.diary.map(e => e.id), ['e1']);
  assert.equal(r.same, false, 'the new task still has to be written back');
  assert.equal(r.db.savedAt, 3);
});

test('edits to different fields of the same entry combine', () => {
  const base = { diary: [{ id: 'e1', body: 'Hi', mood: null }] };
  const r = absorb(base, { diary: [{ id: 'e1', body: 'Hi', mood: 'good' }] }, { diary: [{ id: 'e1', body: 'Hi there', mood: null }] });
  assert.deepEqual(r.db.diary[0], { id: 'e1', body: 'Hi there', mood: 'good' });
});

test('a deletion in the other tab sticks when this tab left the entry alone', () => {
  const base = { diary: [{ id: 'e1', body: 'x' }, { id: 'e2', body: 'y' }] };
  const r = absorb(base, base, { diary: [{ id: 'e2', body: 'y' }] });
  assert.deepEqual(r.db.diary.map(e => e.id), ['e2']);
  assert.equal(r.same, true, 'nothing new to write back');
});

test('nothing changed here: storage simply wins', () => {
  const base = { savedAt: 1, diary: [], settings: { tz: 'America/New_York' } };
  const incoming = { savedAt: 2, diary: [{ id: 'e1', body: 'new' }], settings: { tz: 'Europe/London' } };
  const r = absorb(base, JSON.parse(J(base)), incoming);
  assert.deepEqual(r.db, incoming);
  assert.equal(r.same, true);
});

test('kept keys stay this tab\'s own and never count as a difference', () => {
  const base = { loads: 4, active: null, diary: [] };
  const local = { loads: 5, active: { phase: 'focus' }, diary: [] };
  const incoming = { loads: 9, active: null, diary: [{ id: 'e1', body: 'x' }] };
  const r = absorb(base, local, incoming, ['active', 'loads']);
  assert.equal(r.db.loads, 5);
  assert.deepEqual(r.db.active, { phase: 'focus' });
  assert.equal(r.same, true, 'two tabs never ping-pong over their own counters');
  assert.equal(r.db.diary.length, 1);
});

test('no base (first save from a fresh tab): both sides are kept', () => {
  const r = absorb(null, { diary: [{ id: 'a', body: 'mine' }] }, { diary: [{ id: 'b', body: 'theirs' }], classes: [] });
  assert.deepEqual(r.db.diary.map(e => e.id).sort(), ['a', 'b']);
  assert.deepEqual(r.db.classes, []);
});

test('unreadable storage is ignored', () => {
  assert.equal(M.absorb(null, {}, 'not json', { core }), null);
  assert.equal(M.absorb(null, {}, '[1,2]', { core }), null);
});

/* ── the save file and this browser (the mark in catchingdays.unsaved) ── */
const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };
const A = (id, title) => ({ id, title });

test('an edit that never reached the file is found again at the next start', () => {
  const s = store();
  M.writeMark(s, 0, 100);                 // read the file as saved at 100
  M.markStored(s, 105);                   // an edit, then the tab closed
  const file = { savedAt: 100, assignments: [A('a', 'old')] }, cache = { savedAt: 105, assignments: [A('a', 'new')] };
  const r = M.reconcile(file, cache, M.readMark(s), { core });
  assert.equal(r.from, 'browser');
  assert.equal(r.db.assignments[0].title, 'new');
});

test('with nothing unsaved the file wins, however new this browser\'s copy looks', () => {
  const file = { savedAt: 100, assignments: [A('a', 'file')] }, cache = { savedAt: 999, assignments: [] };
  assert.equal(M.reconcile(file, cache, { at: 0, disk: 100 }, { core }).from, 'file');
  assert.equal(M.reconcile(file, null, { at: 0, disk: 0 }, { core }).from, 'file');
});

test('the file changed elsewhere while this browser had an unsaved edit: both are kept', () => {
  const file = { savedAt: 200, assignments: [A('a', 'one'), A('b', 'from the other browser')] };
  const cache = { savedAt: 105, assignments: [A('a', 'one'), A('c', 'typed here')] };
  const r = M.reconcile(file, cache, { at: 105, disk: 100 }, { core });
  assert.equal(r.from, 'both');
  assert.deepEqual(r.db.assignments.map(x => x.id).sort(), ['a', 'b', 'c']);
  assert.ok(r.db.savedAt > 200, 'newer than the file, so it gets written out');
});

test('a finished write clears the mark, unless something newer came in meanwhile', () => {
  const s = store();
  M.markStored(s, 105); M.markFiled(s, 105);
  assert.deepEqual(M.readMark(s), { at: 0, disk: 105 });
  M.markStored(s, 110); M.markStored(s, 120); M.markFiled(s, 110);
  assert.deepEqual(M.readMark(s), { at: 120, disk: 110 });
});
