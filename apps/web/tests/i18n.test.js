import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from '@babel/parser';
import ne from '../src/utills/ne.js';
import { formatDate, setBsDates, setNepali, t } from '../src/utills/i18n.js';
import { listNames, myTotals } from '../src/utills/balance.js';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.jsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const holes = (text) => (text.match(/\{\d+\}/g) || []).sort().join();

/** Every sentence written directly inside a t(...) call. */
function sentences() {
  const found = new Set();
  const collect = (node) => {
    if (!node) return;
    if (node.type === 'StringLiteral') found.add(node.value);
    else if (node.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(collect);
    else if (node.type === 'LogicalExpression') [node.left, node.right].forEach(collect);
    else if (node.type === 'MemberExpression') collect(node.object);
    else if (node.type === 'ObjectExpression') node.properties.forEach((p) => collect(p.value));
  };
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.type === 'CallExpression' && node.callee.name === 't') collect(node.arguments[0]);
    Object.entries(node).forEach(([key, value]) => { if (key !== 'loc') walk(value); });
  };
  files(new URL('../src', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')).forEach((file) => walk(parse(readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] }).program));
  found.delete('https://');
  return [...found];
}

test('every sentence in the app has a Nepali version with the same values', () => {
  assert.deepEqual(sentences().filter((text) => !Object.hasOwn(ne, text)), []);
  assert.deepEqual(Object.keys(ne).filter((text) => holes(text) !== holes(ne[text])), []);
});

test('values are placed where the language needs them, and unknown text stays', () => {
  assert.equal(t('{0} owes {1} {2}.', ['Asha', 'Bikash', 'रु 5']), 'Asha owes Bikash रु 5.');
  setNepali(true);
  assert.equal(t('{0} of {1} is paid back', ['रु 1', 'रु 2']), 'रु 2 मध्ये रु 1 तिरिसकियो');
  assert.equal(t('Not in the list'), 'Not in the list');
  assert.equal(t(undefined), undefined);
  assert.equal(t('constructor'), 'constructor');
  assert.equal(listNames(['Asha Rai', 'Bikash KC']), 'Asha र Bikash');
  setNepali(false);
  assert.equal(listNames(['Asha Rai', 'Bikash KC', 'C', 'D']), 'Asha, Bikash and 2 more');
});

test('dates follow the chosen calendar', () => {
  setBsDates(true);
  assert.equal(formatDate('2025-04-14'), '1 Baisakh 2082');
  assert.equal(formatDate('2024-04-13', { year: false }), '1 Baisakh');
  setNepali(true);
  assert.equal(formatDate('2026-12-24'), '९ पुस २०८३');
  setNepali(false);
  assert.equal(formatDate('2026-12-24'), '24 December 2026');
  assert.equal(formatDate('nonsense'), '');
  setBsDates(true);
  assert.match(formatDate('1900-01-01'), /1900/);
  setBsDates(false);
});

test('home totals set the bills of one group against each other, but not other groups', () => {
  const split = (id, groupId, from, to, remainingAmount) => ({
    _id: id, groupId,
    breakdown: [{ _id: `${id}-me`, user: { _id: 'me' } }, { _id: `${id}-a`, user: { _id: 'asha' } }],
    settlement: [{ fromParticipantId: `${id}-${from}`, toParticipantId: `${id}-${to}`, fromName: from, toName: to, remainingAmount }],
  });
  const splits = [split('1', 'g', 'me', 'a', 500), split('2', 'g', 'a', 'me', 200.1), split('3', 'h', 'a', 'me', 50)];
  assert.deepEqual(myTotals(splits, 'me'), { pay: 299.9, get: 50, payTo: ['a'], getFrom: ['a'] });
  assert.deepEqual(myTotals(splits, 'nobody'), { pay: 0, get: 0, payTo: [], getFrom: [] });
});
