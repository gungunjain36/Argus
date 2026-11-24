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

test('a run publishes each step while it is in flight, so the board can show it live', async () => {
  const store = fakeStore();
  const snapshots = [];
  const set = store.set.bind(store);
  store.set = async (k, v) => {
    if (k === 'run:PAY-311') snapshots.push(structuredClone(v));
    return set(k, v);
  };
  const llm = scriptedLlm([call('read_issue', { issue_key: 'PAY-311' }, 'Start with the case.'), call('submit_findings', findings)]);
  await inv.runInvestigation({ client: fakeClient(), store, llm }, 'PAY-311', 'manual');
  assert.deepStrictEqual(snapshots.map((s) => s.phase), ['opening', 'thinking', 'reading', 'checking']);
  const reading = snapshots[2];
  assert.strictEqual(reading.state, 'running');
  assert.strictEqual(reading.steps.length, 1);
  assert.strictEqual(reading.steps[0].tool, 'read_issue');
  assert.strictEqual(reading.steps[0].thought, 'Start with the case.');
  assert.ok(Array.isArray(reading.addedNodes));
  assert.strictEqual(new Set(snapshots.map((s) => s.at)).size, 1, 'the start time stays put');
  assert.strictEqual(store.m.has('run:PAY-311'), false, 'cleared when done');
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

const { scoreVerdict, hitRate } = require('../src/agent/score');
const cases = require('../src/cases');

test('scoring: pinned, confirmed, matching text, and misses', () => {
  const inv = {
    mode: 'agent',
    finishedAt: '2026-11-23T02:15:00.000Z',
    theories: [
      { id: 'agent-1', rank: 1, text: 'Removing the retry wrapper in PR #482 re-exposed the gateway timeouts.' },
      { id: 'agent-2', rank: 2, text: 'The SDK v5 upgrade is stuck behind a vendor security review.' },
    ],
  };
  assert.deepStrictEqual(scoreVerdict(inv, 'anything', 'agent-2').rank, 2);
  assert.strictEqual(scoreVerdict({ ...inv, theories: [inv.theories[0], { ...inv.theories[1], status: 'confirmed' }] }, 'x').rank, 2);
  const match = scoreVerdict(inv, 'PR #482 removed the retry wrapper, so gateway timeouts came back. Restored retries.');
  assert.strictEqual(match.hit, true);
  assert.strictEqual(match.rank, 1);
  assert.strictEqual(scoreVerdict(inv, 'A font preload blocked rendering on Safari.').hit, false);
  assert.strictEqual(scoreVerdict(null, 'x'), null);
  const ruledOut = { ...inv, theories: [{ ...inv.theories[0], status: 'ruled-out' }] };
  assert.strictEqual(scoreVerdict(ruledOut, 'PR #482 removed the retry wrapper and gateway timeouts came back.').hit, false);
  assert.deepStrictEqual(hitRate([{ agent: { hit: true, rank: 1 } }, { agent: { hit: false } }, {}]), { investigated: 2, hits: 1, topHits: 1 });
});

test('closing a case records whether Argus called it', async () => {
  const store = fakeStore();
  const llm = scriptedLlm([call('submit_findings', findings)]);
  await inv.runInvestigation({ client: fakeClient(), store, llm }, 'PAY-311', 'reopened');
  const rec = await cases.closeCase(fakeClient(), store, { issueKey: 'PAY-311', verdict: 'Shipped it.', agentTheoryId: 'agent-1' });
  assert.strictEqual(rec.agent.hit, true);
  assert.strictEqual(store.m.get('case:PAY-311').agent.how, 'pinned as the verdict');
});
