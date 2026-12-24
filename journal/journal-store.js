/* journal-store.js · Catching Days Journal · where the pages live
   The Journal app writes into the very same database as Catching Days, so an
   entry written here is in the main app's Journal tab and the other way round.

     · browser storage   the key the main app uses (catchingdays.app.v2). Both
                         pages can be open at once: every write first merges in
                         whatever the other one saved (tab-merge.js), and a save
                         from the other page is merged in as it lands.
     · local server      launched with Start Catching Days, focus-data.json next
                         to the app is the save file, exactly as in the main app.
     · cloud sync        the installed app on a phone syncs through the same
                         private GitHub repo as Catching Days (sync-core.js),
                         using the connection set up there.

   The app only ever touches the journal's own parts of the database
   (db.diary, and db.journalApp for its settings); everything else is carried
   along untouched. */
(function () {
  'use strict';
  var KEY = 'catchingdays.app.v2';
  var PREFS = 'catchingdays.journal.prefs';
  var Merge = window.CDTabMerge, Core = window.RLSyncCore;

  /* where we're running, the same way the main app decides */
  var FILE = location.protocol === 'file:';
  var MODE = (function () {
    if (FILE) return 'file';
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (local && /[?&]mode=hosted\b/.test(location.search)) return 'hosted';
    return local ? 'server' : 'hosted';
  })();
  var SERVER = MODE === 'server';

  var db = {}, lastStored = null, storeT = null, fileT = null, failed = false;
  /* focus-data.json: 'wait' until it has been read once, 'ok' when we may write it,
     'blocked' if it exists but can't be read (then nothing here writes over it) */
  var disk = SERVER ? 'wait' : 'none', fileOk = true, fileWhy = '', retryT = null;
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, a) { (listeners[ev] || []).forEach(function (fn) { try { fn(a); } catch (e) { console.error(e); } }); }

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function norm(d) {
    if (!Array.isArray(d.diary)) d.diary = [];
    /* the main app reads a save file only if these two are lists */
    if (!Array.isArray(d.sessions)) d.sessions = [];
    if (!Array.isArray(d.assignments)) d.assignments = [];
    if (!d.journalApp || typeof d.journalApp !== 'object' || Array.isArray(d.journalApp)) d.journalApp = {};
    return d;
  }

  function boot() {
    var raw = read();
    lastStored = raw;
    db = norm((Merge && Merge.parse(raw)) || {});
  }

  /* write our copy, merging in anything another tab saved since we last looked */
  function storeNow() {
    clearTimeout(storeT); storeT = null;
    var now = read();
    if (now !== null && now !== lastStored && Merge) {
      var r = Merge.absorb(lastStored, db, now);
      if (r) { db = norm(r.db); emit('external', 'merge'); }
    }
    var txt = JSON.stringify(db);
    try {
      localStorage.setItem(KEY, txt); lastStored = txt;
      if (SERVER && disk !== 'wait') Merge.markStored(localStorage, db.savedAt);   // until the file has it too
      if (failed) { failed = false; emit('saved', true); }
      return true;
    } catch (e) {
      if (!failed) { failed = true; emit('error', 'Could not save: this browser\'s storage is full. Remove a few photos, or export your journal.'); }
      return false;
    }
  }

  /* called after every change: storage soon, the file a little later, then the cloud */
  function save() {
    db.savedAt = Date.now();
    clearTimeout(storeT); storeT = setTimeout(storeNow, 250);
    if (SERVER) { clearTimeout(fileT); fileT = setTimeout(writeFile, 1200); }
    dirty();
    emit('change');
  }
  /* leaving the page for now: everything out at once */
  function flush() {
    if (storeT) storeNow();
    if (fileT) { clearTimeout(fileT); writeFile(); }
  }

  /* another tab (the main app, or this app twice) saved */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    if (e.newValue === null) {                 // "Erase everything" in the main app
      clearTimeout(storeT); clearTimeout(fileT); storeT = fileT = null;
      db = norm({}); lastStored = null; emit('external', 'erase'); return;
    }
    if (e.newValue === lastStored || !Merge) return;
    var r = Merge.absorb(lastStored, db, e.newValue);
    if (!r) return;
    db = norm(r.db); lastStored = e.newValue;
    if (!r.same) { clearTimeout(storeT); storeT = setTimeout(storeNow, 250); }
    emit('external', 'tab');
  });

  /* ── local server: focus-data.json is the save file ── */
  var FILE_URL = '../focus-data.json';
  /* read it, trying again for a moment if the server isn't answering yet */
  function readFile(tries) {
    return fetch(FILE_URL, { cache: 'no-store' }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw 0;
      return r.text();
    }).catch(function (e) {
      if (tries <= 0) throw e;
      return new Promise(function (ok) { setTimeout(ok, 400); }).then(function () { return readFile(tries - 1); });
    });
  }
  /* the file wins, as in the main app, unless this browser has edits it never got (see reconcile in tab-merge.js) */
  function adoptFile() {
    if (!SERVER) return Promise.resolve('none');
    return readFile(3).then(function (txt) {
      if (txt === null) { disk = 'ok'; return 'none'; }
      var f = Merge && Merge.parse(txt);
      if (!f || !Array.isArray(f.sessions) || !Array.isArray(f.assignments)) { block('bad'); return 'bad'; }
      var r = Merge.reconcile(f, lastStored === null ? null : db, Merge.readMark(localStorage));
      lastStored = read();
      db = norm(r.db);
      Merge.writeMark(localStorage, 0, f.savedAt);
      disk = 'ok';
      storeNow();
      if (r.from !== 'file') writeFile();
      return 'loaded';
    }).catch(function () { block('down'); return 'none'; });
  }
  /* why: 'down' (no answer; keep asking) or 'bad' (can't be read; Catching Days repairs it when it opens) */
  function block(why) {
    disk = 'blocked'; fileWhy = why; fileOk = false; emit('file', false);
    if (why === 'down') { clearTimeout(retryT); retryT = setTimeout(retryFile, 15000); }
  }
  function retryFile() {
    if (disk === 'ok') return writeFile();
    return adoptFile().then(function () { if (disk !== 'ok') return false; fileOk = true; emit('file', true); emit('external', 'file'); return true; });
  }
  function writeFile() {
    fileT = null;
    if (disk !== 'ok') return Promise.resolve(false);
    clearTimeout(retryT);
    if (storeT) storeNow();
    var at = db.savedAt;
    return fetch(FILE_URL, { method: 'POST', body: JSON.stringify(db, null, 2) })
      .then(function (r) { if (!r.ok) throw 0; Merge.markFiled(localStorage, at); return true; })
      .catch(function () { retryT = setTimeout(writeFile, 15000); return false; })
      .then(function (ok) { if (ok !== fileOk) { fileOk = ok; fileWhy = 'down'; emit('file', ok); } return ok; });
  }
  window.addEventListener('pagehide', function () {
    flush();
    /* fetch can be cut off as the page goes; a beacon isn't, up to 64 KB. Past
       that, the mark tells the next launch this browser is ahead of the file. */
    if (disk === 'ok' && Merge.readMark(localStorage).at) {
      try { navigator.sendBeacon(FILE_URL, new Blob([JSON.stringify(db)], { type: 'text/plain' })); } catch (e) {}
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  /* ── cloud sync (the installed app): the same engine and connection as the main app ── */
  var engine = null, lastSyncedJSON = null, syncT = null, lastRun = 0;
  var DEVICE = /iPhone|iPod/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad'
    : /Android/.test(navigator.userAgent) ? 'Android' : 'Laptop';
  var syncStore = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { localStorage.setItem(k, v); },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  if (MODE === 'hosted' && Core) {
    engine = Core.createEngine({
      fetch: function (u, o) { return window.fetch(u, o); },
      storage: syncStore,
      now: function () { return Date.now(); },
      deviceName: DEVICE,
      apiBase: syncStore.get('catchingdays.sync.api') || undefined,
      getLocal: function () { return { content: Core.contentOf(db), savedAt: db.savedAt || 0 }; },
      applyContent: function (content, savedAt) {
        var keep = {};
        Core.DEVICE_KEYS.forEach(function (k) { if (k in db) keep[k] = db[k]; });
        db = norm(Object.assign({}, content, keep));
        db.savedAt = savedAt;
        storeNow();
        emit('external', 'cloud');
      },
      onState: function (s) {
        if (s.status === 'ok') lastSyncedJSON = JSON.stringify(Core.contentOf(db));
        emit('sync', s);
      }
    });
  }
  function connected() { return !!(engine && engine.getState().connected); }
  function runSync(reason) {
    if (!connected()) return Promise.resolve();
    lastRun = Date.now();
    if (storeT) storeNow();
    return engine.syncNow(reason);
  }
  function dirty() {
    if (!connected()) return;
    clearTimeout(syncT);
    syncT = setTimeout(function () {
      if (JSON.stringify(Core.contentOf(db)) === lastSyncedJSON && engine.getState().status === 'ok') return;
      engine.markPending();
      runSync('change');
    }, 3000);
  }
  function startSync() {
    if (!engine) return;
    if (connected()) runSync('open');
    setInterval(function () { if (!document.hidden) runSync('poll'); }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { if (Date.now() - lastRun > 8000) runSync('resume'); }
      else if (connected() && engine.getState().pending) runSync('hide');
    });
    window.addEventListener('online', function () { runSync('online'); });
  }
  function connectCode(code) {
    if (!engine) return Promise.reject(new Error('Sync works in the installed app, not on this computer\'s local server.'));
    var o = Core.decodeSetup(code);
    if (!o) return Promise.reject(new Error('That does not look like a setup code. It starts with RLS1.'));
    return engine.connect(o.repo, o.token).then(function () { return runSync('connect'); });
  }

  /* ── this device's look: theme, font, size ── */
  function prefs() { try { return JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch (e) { return {}; } }
  function setPrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(Object.assign(prefs(), p))); } catch (e) {} }

  boot();

  window.JStore = {
    MODE: MODE, SERVER: SERVER,
    get fileOk() { return fileOk; }, get fileWhy() { return fileWhy; }, retryFile: retryFile,
    get db() { return db; },
    save: save, flush: flush, on: on,
    ready: adoptFile().then(function (r) { startSync(); return r; }),
    writeFile: writeFile,
    sync: {
      available: function () { return !!engine; },
      connected: connected,
      state: function () { return engine ? engine.getState() : null; },
      now: function () { return runSync('manual'); },
      connectCode: connectCode,
      resolve: function (choice) { return engine ? engine.resolveReview(choice) : Promise.resolve(); }
    },
    prefs: prefs, setPrefs: setPrefs
  };
})();
