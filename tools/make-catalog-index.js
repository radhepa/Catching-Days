'use strict';
/* Writes pond-catalog-index.js from pond-catalog.js: every species' key, name,
   rarity, colours and frame, in catalog order, without the artwork. The app
   loads the index up front and the 2 MB artwork after first paint (pond.js).
   Run it whenever pond-catalog.js changes:   node tools/make-catalog-index.js
   test/pond-catalog-index.test.js fails while the two disagree. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

/* the catalog file's version, as catching-days.html asks for it (?v=…) */
function catalogVersion(html) {
  const m = /src="pond-catalog-index\.js\?v=([^"]+)"/.exec(html) || /src="pond-catalog\.js\?v=([^"]+)"/.exec(html);
  return m ? m[1] : '';
}

function build(catalogSrc, version) {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(catalogSrc, ctx);
  const cat = ctx.window.PondCatalog;
  const frames = [...new Set(cat.map(a => a.viewBox))];
  const rows = cat.map(a => '  ' + JSON.stringify([a.k, a.name, a.rar, a.c, a.p, frames.indexOf(a.viewBox)]));
  return `/* The species catalog without its artwork: [key, name, rarity, colour,
 * pattern colour, frame]. Generated from pond-catalog.js by
 * tools/make-catalog-index.js; don't edit by hand. Loaded before pond.js so
 * the app can paint at once; pond.js loads \`src\` (the artwork) afterwards.
 */
window.PondCatalogIndex = {
 src: ${JSON.stringify('pond-catalog.js' + (version ? '?v=' + version : ''))},
 frames: ${JSON.stringify(frames)},
 species: [
${rows.join(',\n')}
 ]
};
`;
}

function current() {
  const html = fs.readFileSync(path.join(ROOT, 'catching-days.html'), 'utf8');
  return build(fs.readFileSync(path.join(ROOT, 'pond-catalog.js'), 'utf8'), catalogVersion(html));
}

if (require.main === module) {
  fs.writeFileSync(path.join(ROOT, 'pond-catalog-index.js'), current());
  console.log('wrote pond-catalog-index.js');
}
module.exports = { build, current, catalogVersion };
