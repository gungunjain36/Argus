'use strict';
const test = require('node:test');
const assert = require('node:assert');
const inv = require('../src/investigations');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

const findings = {
  summary: 'The SDK upgrade is stuck.',
  theories: [{ text: 'DEV-88 is blocking the real fix.', confidence: 'high', evidence: [{ card: 'issue-DEV-88' }] }],
  next_step: { text: 'Chase DEV-88.' },
};

test('runInvestigation stores the result and clears the run marker', async () => {
  const store = fakeStore();
  const llm = scriptedLlm([call('read_issue', { issue_key: 'PAY-311' }), call('submit_findings', findings)]);
  const result = await inv.runInvestigation({ client: fakeClient(), store, llm }, 'pay-311', 'reopened');
  assert.strictEqual(result.issueKey, 'PAY-311');
  assert.strictEqual(store.m.get('inv:PAY-311').theories[0].text, 'DEV-88 is blocking the real fix.');
  assert.strictEqual(store.m.has('run:PAY-311'), false);
  const got = await inv.getInvestigation(store, 'PAY-311');
  assert.strictEqual(got.investigation.runs, 1);
  assert.strictEqual(got.running, null);
});

test('automatic triggers do not repeat within a day, manual runs always go', async () => {
  const store = fakeStore();
  await inv.runInvestigation({ client: fakeClient(), store, llm: null }, 'PAY-311', 'reopened');
  assert.strictEqual(await inv.shouldRun(store, 'PAY-311', 'reopened'), false);
  assert.strictEqual(await inv.shouldRun(store, 'PAY-311', 'stalled'), true);
  assert.strictEqual(await inv.shouldRun(store, 'PAY-311', 'manual'), true);
  await inv.markQueued(store, 'PAY-311', 'stalled');
  assert.strictEqual(await inv.shouldRun(store, 'PAY-311', 'stalled'), false, 'one already queued');
});

test('a failed run still clears its marker', async () => {
  const store = fakeStore();
  await assert.rejects(inv.runInvestigation({ client: fakeClient(), store, llm: null }, 'PAY-999', 'manual'));
  assert.strictEqual(store.m.has('run:PAY-999'), false);
});

test('teammates can confirm or rule out theories', async () => {
  const store = fakeStore();
  const llm = scriptedLlm([call('submit_findings', findings)]);
  await inv.runInvestigation({ client: fakeClient(), store, llm }, 'PAY-311', 'manual');
  let updated = await inv.markTheory(store, 'PAY-311', '1', 'confirmed', 'a-priya');
  assert.strictEqual(updated.theories[0].status, 'confirmed');
  assert.strictEqual(updated.theories[0].markedBy, 'a-priya');
  updated = await inv.markTheory(store, 'PAY-311', 'agent-1', null);
  assert.strictEqual(updated.theories[0].status, undefined);
  await assert.rejects(inv.markTheory(store, 'PAY-311', '7', 'confirmed'), /No theory/);
  await assert.rejects(inv.markTheory(store, 'PAY-311', '1', 'maybe'), /Status must be/);
});

test('reopen detection', () => {
  assert.ok(inv.isReopen({ items: [{ field: 'status', fromString: 'Done', toString: 'In Progress' }] }));
  assert.ok(inv.isReopen({ items: [{ field: 'status', fromString: 'Resolved', toString: 'Reopened' }] }));
  assert.ok(!inv.isReopen({ items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }] }));
  assert.ok(!inv.isReopen({ items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }] }));
  assert.ok(!inv.isReopen({ items: [{ field: 'assignee', fromString: 'Done', toString: 'x' }] }));
  assert.ok(!inv.isReopen(undefined));
});
