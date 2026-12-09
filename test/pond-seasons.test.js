'use strict';
// The pond through the year (pond-seasons.js), and the reed bed in each season.  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../pond-seasons.js');

const root = path.join(__dirname, '..');
/* pond.js, then (optionally) pond-seasons.js and reed-bugs.js, as the page loads them */
function load(withSeasons) {
  const ctx = vm.createContext({ window: {}, console });
  ctx.window.window = ctx.window;
  vm.runInContext(fs.readFileSync(path.join(root, 'pond.js'), 'utf8'), ctx);
  const plain = { petals: ctx.window.Pond.petals, pad: ctx.window.Pond.pad };
  if (withSeasons) vm.runInContext(fs.readFileSync(path.join(root, 'pond-seasons.js'), 'utf8').replace(/typeof window!=='undefined'\?window:null/, 'window'), ctx);
  vm.runInContext('var PondArt=window.Pond;' + fs.readFileSync(path.join(root, 'reed-bugs.js'), 'utf8') + ';window.reedBedBuild=reedBedBuild;', ctx);
  return { P: ctx.window.Pond, plain, ctx };
}

test('the season follows whole months, flipped south of the equator', () => {
  const ny = 'America/New_York', syd = 'Australia/Sydney';
  assert.deepEqual(['2026-12-01', '2027-01-15', '2027-02-28', '2027-03-01', '2027-05-31', '2027-06-01', '2027-08-31', '2027-09-01', '2027-11-30'].map(d => S.seasonOf(d, ny)),
    ['winter', 'winter', 'winter', 'spring', 'spring', 'summer', 'summer', 'autumn', 'autumn']);
  assert.deepEqual(['2026-12-09', '2027-04-02', '2027-07-15', '2027-10-10'].map(d => S.seasonOf(d, syd)), ['summer', 'autumn', 'winter', 'spring']);
  assert.equal(S.hemisphere('America/Argentina/Buenos_Aires'), 'south');
  assert.equal(S.hemisphere('Europe/London'), 'north');
  assert.equal(S.hemisphere(undefined), 'north');
  assert.equal(S.seasonOf('not a date'), 'summer');
});

test('the ice is thickest in mid-January and a thin rim at the start and end of winter', () => {
  const tz = 'America/Indiana/Indianapolis';
  assert.equal(S.iceDepth('2027-01-15', tz), 1);
  assert.equal(S.iceDepth('2026-12-01', tz), 0.35);
  assert.equal(S.iceDepth('2027-02-28', tz), 0.35);
  assert.ok(S.iceDepth('2026-12-25', tz) > S.iceDepth('2026-12-10', tz));
  assert.equal(S.iceDepth('2027-07-15', 'Australia/Melbourne'), 1);
});

test('the setting: follow the date, pick a season, or off', () => {
  const tz = 'America/New_York';
  assert.deepEqual(S.resolve(undefined, '2026-12-09', tz), { season: 'winter', depth: S.iceDepth('2026-12-09', tz) });
  assert.equal(S.resolve('auto', '2027-04-01', tz).season, 'spring');
  assert.deepEqual(S.resolve('off', '2026-12-09', tz), { season: null, depth: 0 });
  assert.deepEqual(S.resolve('autumn', '2026-12-09', tz), { season: 'autumn', depth: 0 });
  assert.equal(S.resolve('winter', '2027-07-01', tz).depth, 0.7);       // picked out of season: a middling winter
  assert.equal(S.resolve('nonsense', '2027-07-01', tz).season, 'summer');
});

test('with no season (and in summer) the pads and petals are exactly what pond.js always drew', () => {
  const { P, plain } = load(true);
  P.PF.motion = true;
  for (const season of [null, 'summer']) {
    P.PF.season = season;
    P.reseed(11); const a = P.pad(100, 80, 40, 30, '#5f9470', 'great') + P.petals(300, 4);
    P.reseed(11); const b = plain.pad(100, 80, 40, 30, '#5f9470', 'great') + plain.petals(300, 4);
    assert.equal(a, b);
  }
  P.PF.season = null;
  assert.equal(P.season(1000, 340, {}), '');
});

test('each season draws its own water life', () => {
  const { P } = load(true);
  P.PF.motion = true; P.PF.petals = true;
  const draw = (season, o) => { P.PF.season = season; P.PF.ice = season === 'winter' ? 0.6 : 0; P.reseed(11);
    return { pad: P.pad(100, 80, 40, 30, '#5f9470', null), petals: P.petals(340, 4), layer: P.season(1000, 340, o || {}) }; };
  const w = draw('winter');
  assert.match(w.petals, /sn-snow/);
  assert.match(w.pad, /#ffffff/);                       // snow on the pad
  assert.match(w.layer, /class="sn-ice"/);
  assert.match(w.layer, /sn-hop/);
  assert.doesNotMatch(draw('winter', { visitors: false }).layer, /sn-bird/);
  const sp = draw('spring');
  assert.match(sp.petals, /#f8c9d8|#fbe0e8/);            // cherry blossoms
  assert.match(sp.layer, /sn-cross/);
  assert.match(sp.pad, /#62a272/);
  assert.match(draw('summer').layer, /sn-dart/);
  const au = draw('autumn');
  assert.match(au.petals, /#d9622b|#e59a2f|#c2452d|#d4a03a/); // maple leaves
  assert.match(au.layer, /sn-geese/);
  P.PF.petals = false;
  assert.equal(draw('winter').petals, '');               // the drifting toggle turns the snow off too
});

test('with motion off (or reduced motion) nothing seasonal moves', () => {
  const { P } = load(true);
  P.PF.motion = false; P.PF.petals = true;
  for (const season of ['winter', 'spring', 'summer', 'autumn']) {
    P.PF.season = season; P.PF.ice = 0.5; P.reseed(3);
    const html = P.pad(100, 80, 40, 30, '#5f9470', 'good') + P.petals(340, 4) + P.season(1000, 340, {});
    assert.doesNotMatch(html, /animation:(?!none)/, season);
    assert.doesNotMatch(html, /sn-wings mv/, season);
  }
  P.PF.season = 'autumn';
  assert.doesNotMatch(P.season(1000, 340, {}), /sn-geese/);   // a still pond has no passing shadows
});

test('the reed bed keeps every leaf and perch in every season, and only changes colour', () => {
  const { P, ctx } = load(true);
  const bed = season => { P.PF.season = season; return ctx.window.reedBedBuild(); };
  const summer = bed(null);
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    const b = bed(season);
    assert.deepEqual(JSON.parse(JSON.stringify(b.g)), JSON.parse(JSON.stringify(summer.g)), season);
    assert.deepEqual(b.parts.map(q => [q.x, q.h, q.lean]), summer.parts.map(q => [q.x, q.h, q.lean]), season);
  }
  assert.notEqual(bed('winter').parts.map(q => q.p.svg).join(''), summer.parts.map(q => q.p.svg).join(''));
  assert.equal(bed('summer').parts.map(q => q.p.svg).join(''), summer.parts.map(q => q.p.svg).join(''));
  // the bug library loads reed-bugs.js without pond-seasons.js: the bed is the summer one
  const lib = load(false);
  assert.equal(lib.ctx.window.reedBedBuild().parts.map(q => q.p.svg).join(''), summer.parts.map(q => q.p.svg).join(''));
});

test('the water colours in pond-seasons.css match the ones the pond picture uses', () => {
  const css = fs.readFileSync(path.join(root, 'pond-seasons.css'), 'utf8');
  for (const [season, cols] of Object.entries(S.WATER)) {
    const rule = new RegExp(`html\\[data-season=${season}\\]\\{([^}]*)\\}`).exec(css);
    assert.ok(rule, season);
    cols.forEach((c, i) => assert.match(rule[1], new RegExp(`--pw${i + 1}:${c}`), `${season} --pw${i + 1}`));
  }
  assert.doesNotMatch(css, /data-season=summer\]\{/);
});
