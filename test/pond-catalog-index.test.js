'use strict';
// Faster startup: the app loads pond-catalog-index.js up front and the 2 MB
// artwork (pond-catalog.js) after first paint. The index has to give exactly
// the catalog the artwork gives: same order, numbers, rarities and rolls.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Index = require('../tools/make-catalog-index.js');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('catching-days.html');

/* a page context: pond.js after either the whole catalog or just the index.
   `doc` is a stand-in document whose appended <script> runs when told to. */
function pondWith(files, doc) {
  const ctx = vm.createContext({ window: {}, console, setTimeout, Event: class { constructor(t) { this.type = t; } } });
  ctx.window.window = ctx.window;
  if (doc) { ctx.document = doc; ctx.window.document = doc; }
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}
const specRows = P => Array.from(P.SPEC, s => [s.k, s.no, s.name, s.rar, s.c, s.p, s.s, !!s.milestone].join('|'));

test('pond-catalog-index.js is up to date with pond-catalog.js (node tools/make-catalog-index.js)', () => {
  assert.equal(read('pond-catalog-index.js'), Index.current());
});

test('the page loads the index up front, not the 2 MB artwork, and the index points at the same version', () => {
  assert.match(html, /<script src="pond-catalog-index\.js\?v=\d+"><\/script>\s*<script src="pond\.js/);
  assert.doesNotMatch(html, /<script[^>]+src="pond-catalog\.js/);
  const ctx = pondWith(['pond-catalog-index.js']);
  assert.equal(ctx.window.PondCatalogIndex.src, 'pond-catalog.js?v=' + Index.catalogVersion(html));
});

test('the service worker caches both, so the installed app still has the art offline', () => {
  const sw = read('sw.js');
  assert.match(sw, /'\.\/pond-catalog-index\.js'/);
  assert.match(sw, /'\.\/pond-catalog\.js'/);
});

test('from the index alone the catalog is the same: order, numbers, names, rarities, colours', () => {
  const full = pondWith(['pond-catalog.js', 'pond.js']).window.Pond;
  const quick = pondWith(['pond-catalog-index.js', 'pond.js']).window.Pond;
  assert.equal(quick.SPEC.length, 385);
  assert.deepEqual(specRows(quick), specRows(full));
  assert.deepEqual(Array.from(quick.POOL, s => s.k), Array.from(full.POOL, s => s.k));
  assert.equal(full.artIn(), true);
  assert.equal(quick.artIn(), false);
});

test('every task rolls the same fish before and after the art arrives', () => {
  const full = pondWith(['pond-catalog.js', 'pond.js']).window.Pond;
  const quick = pondWith(['pond-catalog-index.js', 'pond.js']).window.Pond;
  const adopt = full.SPEC.find(s => s.rar === 'Rare').k;
  for (let i = 0; i < 3000; i++) {
    const id = 'task-' + i, cls = i % 3 ? null : adopt;
    for (const ed of [250, 275, 375, 380, 385, true])
      assert.equal(quick.rollSpecies(id, cls, ed), full.rollSpecies(id, cls, ed), `${id} in the ${ed} catalog`);
  }
});

test('before the art arrives every species still draws, at its final size', () => {
  const full = pondWith(['pond-catalog.js', 'pond.js']).window.Pond;
  const quick = pondWith(['pond-catalog-index.js', 'pond.js']).window.Pond;
  const size = svg => /width="([\d.]+)" height="([\d.]+)" viewBox="([^"]+)"/.exec(svg).slice(1).join(' ');
  for (const s of quick.SPEC) {
    const a = quick.fish(s.k, 1.2, .9), b = full.fish(s.k, 1.2, .9);
    assert.match(a, /^<svg class="pf-cr"/);
    assert.equal(size(a), size(b), s.k);
    assert.notEqual(/data-f="([^"]+)"/.exec(a)[1], /data-f="([^"]+)"/.exec(b)[1], 'a placeholder is a different fish, so a redraw replaces it');
  }
});

test('the art loads once, after the page has, and the pond redraws with it', async () => {
  const scripts = [], events = [];
  const doc = { readyState: 'loading', head: { appendChild: s => scripts.push(s) }, createElement: () => ({ remove() {} }) };
  const ctx = pondWith(['pond-catalog-index.js', 'pond.js'], doc);
  const P = ctx.window.Pond;
  // nothing is fetched while the page is still loading, even when a fish is drawn
  P.fish('koi', 1);
  assert.equal(scripts.length, 0);
  // pond.js waits for the page's load event; this context has none, so start it the way that handler does
  ctx.window.dispatchEvent = e => events.push(e.type);
  doc.readyState = 'complete';
  const a = P.whenArt(), b = P.whenArt();
  assert.equal(a, b, 'one request at a time');
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'pond-catalog.js?v=' + Index.catalogVersion(html));
  vm.runInContext(read('pond-catalog.js'), ctx);
  scripts[0].onload();
  assert.equal(await a, true);
  assert.equal(P.artIn(), true);
  assert.deepEqual(events, ['pond-art']);
  const full = pondWith(['pond-catalog.js', 'pond.js']).window.Pond;
  const ids = svg => svg.replace(/pfatlas\d+-/g, 'pfatlas#-');
  assert.equal(ids(P.fish('koi', 1.2, .9)), ids(full.fish('koi', 1.2, .9)));
  assert.equal(await P.whenArt(), true);
  assert.equal(scripts.length, 1, 'never fetched again');
});

test('offline with nothing cached, the placeholders stay and a later draw tries again', async () => {
  const scripts = [];
  const doc = { readyState: 'complete', head: { appendChild: s => scripts.push(s) }, createElement: () => ({ remove() {} }) };
  const ctx = pondWith(['pond-catalog-index.js', 'pond.js'], doc);
  const P = ctx.window.Pond;
  const first = P.whenArt();
  scripts[0].onerror();
  assert.equal(await first, false);
  assert.equal(P.artIn(), false);
  assert.match(P.fish('koi', 1), /^<svg/);
  assert.equal(await P.whenArt(), false, 'not again straight away');
  assert.equal(scripts.length, 1);
});
