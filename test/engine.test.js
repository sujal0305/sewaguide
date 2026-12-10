// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const { buildChecklist } = require('../src/core/engine.js');
const service = require('../content/sample-service.json');

const ids = (list) => list.map((d) => d.id).sort();

test('first application by an adult needs A and C', () => {
  const result = buildChecklist(service, { applicant_type: 'first', age_group: 'adult' });
  assert.deepStrictEqual(ids(result.required), ['doc-a', 'doc-c']);
  assert.deepStrictEqual(ids(result.notRequired), ['doc-b']);
  assert.deepStrictEqual(ids(result.needsAnswer), []);
});

test('renewal needs A and B', () => {
  const result = buildChecklist(service, { applicant_type: 'renewal', age_group: 'adult' });
  assert.deepStrictEqual(ids(result.required), ['doc-a', 'doc-b']);
  assert.deepStrictEqual(ids(result.notRequired), ['doc-c']);
});

test('first application by a minor needs only A', () => {
  const result = buildChecklist(service, { applicant_type: 'first', age_group: 'minor' });
  assert.deepStrictEqual(ids(result.required), ['doc-a']);
  assert.deepStrictEqual(ids(result.notRequired), ['doc-b', 'doc-c']);
});

test('unanswered questions are flagged instead of guessed', () => {
  const result = buildChecklist(service, { applicant_type: 'first' });
  assert.deepStrictEqual(ids(result.required), ['doc-a']);
  assert.deepStrictEqual(ids(result.notRequired), ['doc-b']);
  assert.deepStrictEqual(ids(result.needsAnswer), ['doc-c']);
});

test('same answers always give the same result', () => {
  const facts = { applicant_type: 'renewal', age_group: 'adult' };
  const one = buildChecklist(service, facts);
  const two = buildChecklist(service, facts);
  assert.deepStrictEqual(one, two);
});
