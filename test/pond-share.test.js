'use strict';
// Share your pond (pond-share.js): which fish make the picture, and the picture itself.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Share = require('../pond-share.js');

const root = path.join(__dirname, '..');
function pond() {
  const ctx = vm.createContext({ window: {}, console });
  ctx.window.window = ctx.window;
  for (const f of ['pond.js', 'pond-seasons.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  return ctx.window.Pond;
}
const P = pond();
const byRar = r => Array.from(P.SPEC.filter(s => s.rar === r && !s.milestone), s => s.k);   // arrays from this realm

test('the rarest finds go in first, then the most released, and the latest find always gets a place', () => {
  const [c1, c2, c3] = byRar('Common'), [l1] = byRar('Legendary'), [r1] = byRar('Rare');
  const d = { found: [c1, c2, c3, r1, l1], count: { [c2]: 9, [c1]: 2 } };
  assert.deepEqual(Share.pickFish(P, d), [l1, r1, c2, c1, c3]);
  assert.deepEqual(Share.pickFish(P, d, 3), [l1, r1, c2]);
  assert.deepEqual(Share.pickFish(P, { ...d, latest: c3 }, 3), [l1, r1, c3]);
  assert.deepEqual(Share.pickFish(P, { found: ['not-a-fish', c1] }), [c1]);
});

test('the same pond and seed draw the same picture; another seed rearranges it', () => {
  P.PF.season = null;
  const d = { found: byRar('Common').slice(0, 8), moods: ['great', 'good'], seed: '2026-12-09' };
  const ids = svg => svg.replace(/\b(pfc|psh-clip|snice|cdm)\d+/g, '$1#');   // ids only count up
  const a = Share.scene(P, d), b = Share.scene(P, d), c = Share.scene(P, { ...d, seed: '2026-12-09·1' });
  assert.equal(ids(a.svg), ids(b.svg));
  assert.notEqual(ids(a.svg), ids(c.svg));
  assert.deepEqual([...a.fish], [...d.found].sort((x, y) => P.SP[x].no - P.SP[y].no));
  assert.doesNotMatch(a.svg, /animation:/);                 // nothing moves in a picture
  assert.match(a.svg, /stop-color="#2a7d78"/);               // the classic water
  assert.equal(P.PF.motion, true);                           // and the live ponds keep moving
});

test('the picture is drawn in the season the ponds are in', () => {
  const d = { found: byRar('Common').slice(0, 5), moods: ['great'], seed: 'x' };
  const draw = s => { P.PF.season = s; P.PF.ice = s === 'winter' ? 0.6 : 0; const r = Share.scene(P, d); P.PF.season = null; return r; };
  const w = draw('winter');
  assert.equal(w.season, 'winter');
  assert.match(w.svg, /class="sn-ice"/);
  assert.match(w.svg, /url\(#sn-snowg\)/);                    // snow on the pads
  assert.match(w.svg, new RegExp(`stop-color="${P.seasons.WATER.winter[0]}"`));
  assert.match(draw('spring').svg, /#e2c25a/);                // the ducklings
  assert.match(draw('summer').svg, /#3b8fd6/);                // the dragonfly
  const au = draw('autumn');
  assert.match(au.svg, /url\(#sn-rust\)/);
  assert.match(au.svg, /#d9622b|#e59a2f|#c2452d|#d4a03a/);
  assert.equal(draw(null).season, null);
  assert.doesNotMatch(draw(null).svg, /sn-/);
});

test('still() takes the movement and CSS filters out of a drawing', () => {
  assert.equal(Share.still('<svg style="display:block;filter:drop-shadow(0 1px 1px #000);animation:pf-wag 1s infinite"></svg>'), '<svg style="display:block"></svg>');
});
