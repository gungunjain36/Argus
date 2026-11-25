'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fx = require('./fixtures');
const { buildCase, caseBrief, extractKeywords, adfToText } = require('../src/evidence');

const build = (over = {}) => buildCase({ ...fx, ...over });

test('board has the victim and every kind of lead', () => {
  const c = build();
  assert.strictEqual(c.victim.key, 'PAY-311');
  const kinds = new Set(c.nodes.map((n) => n.kind));
  for (const k of ['victim', 'suspect', 'witness', 'evidence', 'prior']) assert.ok(kinds.has(k), `missing ${k}`);
  assert.strictEqual(c.edges.length, c.nodes.length - 1, 'every lead is strung to the victim');
  assert.ok(c.edges.every((e) => e.source === 'victim'));
});

test('the case card names its assignee', () => {
  const c = build();
  assert.deepStrictEqual(c.victim.assignee, { name: 'Priya Nair', accountId: 'a-priya', avatar: null });
  const none = build({ issue: { ...fx.issue, fields: { ...fx.issue.fields, assignee: null } } });
  assert.strictEqual(none.victim.assignee, null);
});

test('node ids are unique', () => {
  const ids = build().nodes.map((n) => n.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});

test('pull requests and pages are recognized as evidence', () => {
  const ev = build().nodes.filter((n) => n.kind === 'evidence');
  assert.ok(ev.some((n) => n.evidenceType === 'pull request' && /482/.test(n.title)));
  assert.ok(ev.some((n) => n.evidenceType === 'page'));
});

test('detective spots the blocker, the reopen, the hot potato and the prior', () => {
  const ids = build().notes.map((n) => n.id);
  for (const id of ['blocked', 'reopened', 'hot-potato', 'deja-vu']) assert.ok(ids.includes(id), `missing note ${id}`);
  assert.ok(!ids.includes('no-paper-trail'), 'has a paper trail');
});

test('theories are ranked by confidence and point at cards on the board', () => {
  const c = build();
  assert.ok(c.theories.length >= 1 && c.theories.length <= 3);
  for (let i = 1; i < c.theories.length; i++) assert.ok(c.theories[i - 1].confidence >= c.theories[i].confidence);
  assert.strictEqual(c.theories[0].focus[0], 'prior-PAY-212', 'shared-component prior ranks first');
  const ids = new Set(c.nodes.map((n) => n.id));
  for (const t of c.theories) for (const f of t.focus) assert.ok(ids.has(f), `theory focuses on missing card ${f}`);
});

test('an issue with no links still opens a case', () => {
  const bare = { key: 'X-1', fields: { summary: 'Lonely bug', status: { name: 'To Do', statusCategory: { key: 'new' } } } };
  const c = buildCase({ issue: bare, now: fx.now });
  assert.strictEqual(c.nodes.length, 1);
  assert.match(c.opening, /No witnesses/);
  assert.ok(c.notes.some((n) => n.id === 'no-paper-trail'));
});

test('case brief lists the sections the agent needs', () => {
  const brief = caseBrief(build());
  for (const h of ['SUSPECTS', 'WITNESSES', 'EVIDENCE', 'PRIORS', 'CLUES', 'THEORIES']) assert.match(brief, new RegExp(h));
  assert.match(brief, /PAY-212/);
});

test('keywords skip filler words', () => {
  const kw = extractKeywords('Checkout payments failing with gateway timeout after retry change');
  assert.ok(kw.includes('gateway') && kw.includes('checkout'));
  assert.ok(!kw.includes('with') && !kw.includes('failing') && !kw.includes('after'));
});

test('adfToText flattens Atlassian documents', () => {
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] };
  assert.strictEqual(adfToText(doc).trim(), 'Hello');
});
