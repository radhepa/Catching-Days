'use strict';
// The real planner (planner-ical.js + planner.js) in a vm, on the app's own
// date helpers, do-score and task helpers, with the page stubbed out.
const A = require('./app-code.js');

const DEFAULT_W = Function('return ' + A.declaration('blank').match(/urgency:(\{[^}]*\})/)[1])();
const noop = () => {};

/* now: the pinned clock (ms). Returns {ctx, Planner, IC, plan(o)}; plan()
   gives the context a fresh db and returns it. */
function plannerCtx(now) {
  const ctx = A.load([...A.DATE_HELPERS, 'fix', 'DUE_HALF_LIFE_DAYS', 'duePressure', 'workloadPressure',
    'IMP_URGENCY', 'importancePressure', 'procrastinationPressure', 'doScore', 'CONF_URGENCY', 'fixExam', 'examScore',
    'MONTH_NAMES', 'ord', 'dMini', 'dRel', 'newAsg', 'activeClasses', 'findHabit', 'findHabitJourney', 'journeyEndDate',
    'journeyAssignmentIsActive', 'picksFor'], {
    blank: { settings: { urgency: DEFAULT_W } },
    document: { addEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    save: noop, toast: noop, cur: 'daily', addEventListener: noop, setInterval: noop, setTimeout: noop,
  });
  A.setNow(ctx, now);
  let ids = 0;
  Object.assign(ctx, {
    uid: () => 'id' + (++ids),
    asg: id => ctx.db.assignments.find(a => a.id === id) || null,
    cls: id => (ctx.db.classes || []).find(c => c.id === id) || null,
    clsArchived: id => !!((ctx.db.classes || []).find(c => c.id === id) || {}).archived,
    inArchivedCls: a => ctx.clsArchived(a.classId),
    clsCol: () => '#2f7a74', clsShort: id => id, clsName: id => id,
    esc: s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
  });
  A.runFile(ctx, 'planner-ical.js');
  A.runFile(ctx, 'planner.js');
  function plan({ assignments = [], exams = [], blocks = [], prefs = {}, ev = [], classes = [], feeds } = {}) {
    ctx.db = { savedAt: Math.random(), settings: { tz: 'America/New_York' }, classes, assignments, exams, journeys: [],
      planner: { blocks, routines: [], feeds: feeds || [{ id: 'f1', name: 'Classes', on: true }],
        prefs: { dayStart: 9 * 60, dayEnd: 17 * 60, ...prefs }, cal: { at: 0, from: '', to: '', ev } } };
    return ctx.db;
  }
  return { ctx, Planner: ctx.Planner, IC: ctx.PlannerICal, plan, addDays: ctx.get('addDays') };
}
module.exports = { plannerCtx };
