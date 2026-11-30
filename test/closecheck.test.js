'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { closeCheck, matchingWarnings, CONDITION } = require('../src/closecheck');
const { extractKeywords } = require('../src/evidence');
const { fakeClient, fakeStore } = require('./fakes');
const fx = require('./fixtures');

const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

/** An open task to remove the same wrapper from another client: exactly what the postmortem warns against. */
const refunds = {
  key: 'PAY-320',
  fields: {
    ...fx.issue.fields,
    summary: 'Remove legacy retry wrapper from the refunds client',
    description: adf('Same cleanup as the payments client: drop the old retry wrapper from the refunds client too.'),
    comment: { comments: [] },
    issuelinks: [],
    subtasks: [],
    status: { name: 'To Do', statusCategory: { key: 'new' } },
  },
  changelog: { histories: [] },
};

test('warnings only count when they share meaning with the issue', () => {
  const words = new Set(extractKeywords('Remove legacy retry wrapper from the refunds client', 14));
  const text = 'The gateway SDK v4 has no retries.\nAction: never remove the wrapper before SDK v5.\nAlways check the status page first.';
  assert.deepStrictEqual(matchingWarnings(text, words).map((w) => w.text), ['Action: never remove the wrapper before SDK v5.']);
  assert.strictEqual(CONDITION.exec('Action: never remove the wrapper before SDK v5.')[1], 'SDK v5');
});

test('closing the refunds task gets a warning from the postmortem, with what it is waiting on', async () => {
  const client = fakeClient({ issues: { 'PAY-320': refunds } });
  const check = await closeCheck(client, 'PAY-320', { store: fakeStore(), listArchive: async () => [] });
  assert.strictEqual(check.verdict, 'caution');
  const w = check.risks.find((r) => r.kind === 'warning');
  assert.ok(w, JSON.stringify(check.risks));
  assert.match(w.text, /never remove the wrapper before SDK v5/);
  assert.match(w.source.title, /Postmortem/);
  assert.ok(w.waitingOn && w.waitingOn.key, 'looked up what "before SDK v5" is waiting for');
  assert.ok(client.calls.some((c) => c.body && /statusCategory != Done AND text ~ "SDK v5"/.test(c.body.jql)));
});

test('an issue still blocked, or reopened before, is flagged', async () => {
  const client = fakeClient();
  const check = await closeCheck(client, 'PAY-311', { store: fakeStore(), listArchive: async () => [] });
  const kinds = check.risks.map((r) => r.kind);
  assert.ok(kinds.includes('blocker'), kinds.join());
  assert.match(check.risks.find((r) => r.kind === 'blocker').text, /DEV-88/);
  assert.ok(kinds.includes('reopened'), kinds.join());
});

test('archive verdicts are a source too', async () => {
  const client = fakeClient({ issues: { 'PAY-320': refunds } });
  const archive = [{ key: 'PAY-190', title: 'Retry storm', verdict: 'Never remove the retry wrapper from a payments client without load testing first.' }];
  const check = await closeCheck(client, 'PAY-320', { store: fakeStore(), listArchive: async () => archive });
  assert.ok(check.risks.some((r) => r.kind === 'warning' && /Closed case PAY-190/.test(r.source.title)));
});
