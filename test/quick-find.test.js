'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/app-code.js');

const ctx = load(['qfScore', 'qfWords']);
const score = (q, title, more = '') => ctx.get('qfScore')(title, more, ctx.get('qfWords')(q));

test('every word has to be there, in the title or the smaller print', () => {
  assert.ok(score('lab gas', 'Lab writeup: gas laws'));
  assert.ok(score('LAB chm', 'Lab writeup', 'CHM 11510'));
  assert.equal(score('lab calc', 'Lab writeup', 'CHM 11510'), 0);
});

test('the start of a title beats the start of a word, then the middle, then the smaller print', () => {
  const s = [score('read', 'Read chapter 7'), score('read', 'Please read this'), score('read', 'Proofread it'), score('read', 'Essay', 'read the sources')];
  assert.deepEqual([...s].sort((a, b) => b - a), s);
  assert.equal(new Set(s).size, 4);
});
