'use strict';
// The lotus path, the focus streak (catching-days.html, pathState): a day
// whose net focus reaches the daily goal lays a pad, days in a row make the
// path. Runs the app's own functions.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./helpers/app-code.js');

const NOW = Date.UTC(2026, 9, 14, 16);            // Wed Oct 14 2026, noon in New York
const TODAY = '2026-10-14';
const MIN = 60000;

const ctx = A.load([...A.DATE_HELPERS, 'summarize', 'PATH_STAGES', '_pathKey', 'pathState']);
A.setNow(ctx, NOW);
const pathState = ctx.get('pathState'), addDays = ctx.get('addDays');
const day = n => addDays(TODAY, n);

/* a Focus session on a day (n days from today), started at 10 AM New York */
let sid = 0;
function session(n, focusMin, { overBreakMin = 0 } = {}) {
  const [y, m, d] = day(n).split('-').map(Number);
  return { id: 's' + (++sid), started: Date.UTC(y, m - 1, d, 14),
    cycles: [{ actual: focusMin * MIN, over: 0, breakActual: 0, overBreak: overBreakMin * MIN, earned: 0, done: [] }] };
}
let saves = 0;
/* a pond with this goal and these sessions; `hit` is what's already stamped */
function pond({ goal = 60, sessions = [], hit = {} } = {}) {
  ctx.db = { savedAt: ++sid, settings: { tz: 'America/New_York', goal }, sessions, pond: { path: { hit } } };
  return ctx.db;
}
ctx.save = () => { saves++; };
const plain = st => JSON.parse(JSON.stringify(st));

test.beforeEach(() => { saves = 0; });

test('a fresh pond: no path yet, the whole goal still to go, the first pad next', () => {
  pond({ goal: 120 });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.prev, st.met, st.todayMin, st.left], [0, 0, 0, false, 0, 120]);
  assert.equal(st.start, TODAY);
  assert.equal(st.end, day(-1));
  assert.equal(st.next.n, 1);
  assert.equal(st.mark, null);
  assert.deepEqual(plain(st.hit), {});
  assert.equal(saves, 0);                          // nothing new, nothing saved
});

test('a fresh pond with focus that hasn\'t reached the goal yet', () => {
  pond({ goal: 120, sessions: [session(0, 45)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.met, st.todayMin, st.left], [0, false, 45, 75]);
});

test('no daily goal means no pads, however much focus there is', () => {
  pond({ goal: 0, sessions: [session(0, 300), session(-1, 300)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.met], [0, 0, false]);
  assert.deepEqual(plain(st.hit), {});
});

test('reaching the goal today lays the first pad and saves it', () => {
  pond({ goal: 60, sessions: [session(0, 60)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.met, st.left], [1, 1, true, 0]);
  assert.equal(st.mark.t, 'The first pad');
  assert.equal(st.next.n, 3);
  assert.deepEqual(plain(st.hit), { [TODAY]: 60 });
  assert.equal(saves, 1);
});

test('days in a row make the path, and three brings the frog', () => {
  pond({ goal: 60, sessions: [session(-2, 70), session(-1, 61), session(0, 90)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.met, st.start, st.end], [3, 3, true, day(-2), TODAY]);
  assert.equal(st.mark.t, 'A frog climbs on');
  assert.equal(st.next.n, 7);
});

test('today never breaks the path: until midnight it is still a bud', () => {
  pond({ goal: 60, sessions: [session(-3, 60), session(-2, 60), session(-1, 60), session(0, 20)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.met, st.end, st.todayMin, st.left], [3, false, day(-1), 20, 40]);
});

test('a missed day breaks it; the next bloom starts a new path and remembers the last', () => {
  pond({ goal: 60, sessions: [session(-6, 60), session(-5, 60), session(-4, 60), session(-2, 60), session(-1, 60)] });
  let st = pathState();
  assert.deepEqual([st.cur, st.best, st.prev], [2, 3, 3]);
  pond({ goal: 60, sessions: [session(-4, 60), session(-3, 60), session(-1, 10)] });
  st = pathState();
  assert.deepEqual([st.cur, st.best, st.prev, st.start], [0, 2, 2, TODAY]);
});

test('sessions on the same day add up; over-long breaks count against focus', () => {
  pond({ goal: 60, sessions: [session(0, 25), session(0, 25), session(0, 10)] });
  assert.equal(pathState().met, true);
  pond({ goal: 60, sessions: [session(0, 70, { overBreakMin: 15 })] });
  const st = pathState();
  assert.deepEqual([st.met, st.todayMin, st.left], [false, 55, 5]);
});

test('a stamped day stays stamped when the goal goes up', () => {
  const db = pond({ goal: 30, sessions: [session(-1, 40), session(0, 40)] });
  assert.equal(pathState().cur, 2);
  db.settings.goal = 120;                         // raise the bar afterwards
  const st = pathState();
  assert.deepEqual([st.cur, st.met, st.goal], [2, true, 120]);
  assert.deepEqual(plain(st.hit), { [day(-1)]: 30, [TODAY]: 30 });
});

test('pads from an earlier goal (or another device) count without any sessions', () => {
  pond({ goal: 60, hit: { [day(-3)]: 45, [day(-2)]: 45, [day(-1)]: 60 } });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.met], [3, 3, false]);
  assert.equal(saves, 0);
});

test('a pad dated in the future never counts', () => {
  pond({ goal: 60, hit: { [day(1)]: 60, [day(2)]: 60 }, sessions: [session(1, 90)] });
  const st = pathState();
  assert.deepEqual([st.cur, st.best, st.met], [0, 0, false]);
  assert.equal(Object.keys(st.hit).includes(day(1)) && st.hit[day(1)], 60);   // left alone
});

test('pathState(true) works it out without saving', () => {
  pond({ goal: 60, sessions: [session(0, 60)] });
  const st = pathState(true);
  assert.equal(st.met, true);
  assert.equal(saves, 0);
});

test('the same pond twice gives the cached answer; a new session is seen', () => {
  const db = pond({ goal: 60, sessions: [session(-1, 60)] });
  const a = pathState();
  assert.equal(pathState(), a);
  db.sessions.push(session(0, 60));
  const b = pathState();
  assert.notEqual(b, a);
  assert.equal(b.cur, 2);
});

test('the milestones line up with the path length, and a hundred days ends them', () => {
  const hit = {};
  for (let n = -99; n <= 0; n++) hit[day(n)] = 60;
  pond({ goal: 60, hit });
  const st = pathState();
  assert.deepEqual([st.cur, st.best], [100, 100]);
  assert.equal(st.mark.t, 'The old pond');
  assert.equal(st.next, null);
  const stages = Array.from(ctx.get('PATH_STAGES'), s => s.n);
  assert.deepEqual(stages, [...stages].sort((x, y) => x - y));
});

test('days are counted in the app\'s time zone', () => {
  // 11:30 PM Oct 13 in New York is already Oct 14 in UTC
  pond({ goal: 60, sessions: [{ id: 'late', started: Date.UTC(2026, 9, 14, 3, 30),
    cycles: [{ actual: 60 * MIN, over: 0, breakActual: 0, overBreak: 0, earned: 0 }] }] });
  const st = pathState();
  assert.deepEqual(Object.keys(plain(st.hit)), [day(-1)]);
  assert.deepEqual([st.cur, st.met], [1, false]);
});
