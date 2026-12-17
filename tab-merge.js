/* tab-merge.js · Catching Days · two pages, one save
   The main app and the Journal app (journal/) keep the same database in the
   same browser storage. Each page holds a copy in memory and writes the whole
   thing back on every save, so without care the page that saves last would
   undo whatever the other one wrote in the meantime.

   absorb() is the care: when storage holds text this page didn't write, it
   merges that text into the page's copy, record by record and field by field,
   with the same three-way merge cloud sync uses (sync-core.js). The base is
   the text this page last read or wrote, so a change on either side is kept
   and a deletion on either side sticks.

   No DOM and no storage access here; each page does its own bookkeeping.
   The merge comes from RLSyncCore at call time, so this file can load before
   sync-core.js (tests pass their own). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CDTabMerge = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function parse(txt) {
    if (typeof txt !== 'string' || !txt) return null;
    try { var o = JSON.parse(txt); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; }
    catch (e) { return null; }
  }

  function without(o, keys) {
    var c = {};
    Object.keys(o).forEach(function (k) { if (keys.indexOf(k) < 0) c[k] = o[k]; });
    return c;
  }

  /* baseTxt   what this page last read from or wrote to storage (null if nothing)
     local     this page's database, in memory
     incomingTxt  what storage holds now
     opts.keep keys this page owns (a running timer, its load counter): its own value always stays
     opts.core the merge (defaults to RLSyncCore)
     Returns { db, same } — `same` is true when the merged copy matches storage
     apart from the kept keys, so there is nothing new to write back — or null
     when the incoming text isn't a database. */
  function absorb(baseTxt, local, incomingTxt, opts) {
    opts = opts || {};
    var core = opts.core || (typeof RLSyncCore !== 'undefined' ? RLSyncCore : null);
    var keep = (opts.keep || []).concat(['savedAt']);
    var incoming = parse(incomingTxt);
    if (!incoming) return null;
    if (!core) return { db: incoming, same: true };     // no merge available: storage is the newer word
    var base = parse(baseTxt);
    var newer = (incoming.savedAt || 0) > ((local && local.savedAt) || 0) ? 'remote' : 'local';
    var merged = core.merge3(base || undefined, local || {}, incoming, newer);
    if (merged === local || merged === incoming) merged = Object.assign({}, merged);
    (opts.keep || []).forEach(function (k) {
      if (local && k in local) merged[k] = local[k];
      else delete merged[k];
    });
    merged.savedAt = Math.max(incoming.savedAt || 0, (local && local.savedAt) || 0) || undefined;
    if (merged.savedAt === undefined) delete merged.savedAt;
    var same = core.deepEqual(without(merged, keep), without(incoming, keep));
    return { db: merged, same: same };
  }

  return { absorb: absorb, parse: parse };
});
