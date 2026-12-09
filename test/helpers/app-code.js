'use strict';
// Runs pieces of the app's own code under node, without a browser.
//
// Most of the core logic (do-score, the lotus path, the fish a task releases)
// lives in catching-days.html's inline script, next to code that needs a
// page. Rather than copy it into the tests, this pulls the named top-level
// declarations out of the real source and runs them in a vm context, so a
// test always exercises what ships. A declaration is found by name at the
// start of a line (function NAME(, const NAME=, let NAME=) and runs until
// the first line where the text so far parses. If one moves to its own file
// later, it is still found: catching-days.html is searched first, then the
// other scripts beside it.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FILES = ['catching-days.html', ...fs.readdirSync(ROOT).filter(f => f.endsWith('.js')).sort()];
const lineCache = new Map();
const linesOf = f => { if (!lineCache.has(f)) lineCache.set(f, read(f).split('\n')); return lineCache.get(f); };

const escRe = s => s.replace(/[$]/g, '\\$&');
function declStart(name) {
  // also finds the later names of `const MIN=60000, HR=3600000, DAY=86400000;`
  const re = new RegExp(`^(?:async\\s+)?function\\s+${escRe(name)}\\s*\\(|^(?:const|let|var)\\s+(?:[\\w$]+\\s*=[^,;]*,\\s*)*${escRe(name)}\\s*=`);
  for (const f of FILES) {
    const lines = linesOf(f), i = lines.findIndex(l => re.test(l));
    if (i >= 0) return { f, lines, i };
  }
  return null;
}
function parses(src) { try { new vm.Script(src); return true; } catch (e) { return false; } }

/* the source text of one top-level declaration */
function located(name) {
  const at = declStart(name);
  if (!at) throw new Error(`app-code: no top-level declaration of "${name}" in ${FILES.join(', ')}`);
  const { f, lines, i } = at;
  for (let k = i; k < Math.min(lines.length, i + 400); k++) {
    const src = lines.slice(i, k + 1).join('\n');
    if (parses(src)) return { at: f + ':' + i, src };
  }
  throw new Error(`app-code: couldn't find where "${name}" ends in ${f}`);
}
const declaration = name => located(name).src;

/* A fresh context holding the named declarations, in the order given
   (later ones may use earlier ones). `globals` become the context's own
   globals: db, save and any stubs the code reaches for. Returns the context;
   every declaration is reachable as ctx.<name> through ctx.get(name). */
function load(names, globals = {}) {
  const ctx = vm.createContext({ console, ...globals });
  ctx.window = ctx;
  const seen = new Set(), parts = [];
  names.map(located).forEach(d => { if (!seen.has(d.at)) { seen.add(d.at); parts.push(d.src); } });
  const src = parts.join('\n');
  vm.runInContext(src, ctx, { filename: 'app-code(' + names.join(',') + ')' });
  // const/let at a script's top level aren't properties of the global, so
  // hand them back through a getter.
  const got = vm.runInContext(`({${names.map(n => `${JSON.stringify(n)}:()=>${n}`).join(',')}})`, ctx);
  ctx.get = n => { if (!got[n]) throw new Error('app-code: not loaded: ' + n); return got[n](); };
  return ctx;
}

/* run a whole script file from the repo in a context, as a <script> would */
function runFile(ctx, file) { vm.runInContext(read(file), ctx, { filename: file }); }

/* pin the context's clock: Date.now() and new Date() both read `ms` */
function setNow(ctx, ms) {
  ctx.__now = ms;
  if (!ctx.__clock) {
    ctx.__clock = true;
    vm.runInContext(`(()=>{ const D=Date; globalThis.Date=class extends D{
      constructor(...a){ if(a.length) super(...a); else super(globalThis.__now); }
      static now(){ return globalThis.__now; } }; })()`, ctx);
  }
}

module.exports = { load, runFile, setNow, declaration, ROOT };

/* the app's calendar and clock helpers, which most of the core logic sits on */
const DATE_HELPERS = ['MIN', 'HR', 'DAY', 'TZ', '_dkFmt', 'dayKey', '_todayVal', 'today', 'ymd', 'addDays',
  'weekdayOf', 'daysBetween', 'dDelta', 'sum'];
module.exports.DATE_HELPERS = DATE_HELPERS;
