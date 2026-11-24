'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { makeEvalHandler, runSeedJob } = require('../src/evaluation');
const { seedScenario } = require('../src/seeding');
const { SCENARIOS } = require('../src/scenarios');
const { scoreInvestigation, summarize } = require('../scripts/eval-score');
const { fakeStore } = require('./fakes');

function handler(env) {
  const queued = [];
  const h = makeEvalHandler({
    env,
    store: fakeStore(),
    enqueueSeed: async (job) => queued.push(['seed', job]),
    enqueueRun: async (k) => queued.push(['run', k]),
    getInvestigation: async (k) => ({ investigation: { issueKey: k }, running: null }),
    listModels: async () => ({ models: [] }),
  });
  return { h, queued };
}

const req = (token, body) => ({ headers: token ? { 'x-argus-eval': [token] } : {}, body: JSON.stringify(body) });

test('the eval endpoint is dark unless its token is configured and matches', async () => {
  assert.strictEqual((await handler({}).h(req('anything', { action: 'status' }))).statusCode, 404, 'no token configured: 404');
  const { h } = handler({ ARGUS_EVAL_TOKEN: 'sekrit-token' });
  assert.strictEqual((await h(req(null, { action: 'status' }))).statusCode, 404);
  assert.strictEqual((await h(req('wrong-token!', { action: 'status' }))).statusCode, 404);
  assert.strictEqual((await h(req('sekrit-token', { action: 'status' }))).statusCode, 200);
});

test('seed and run requests are queued, and unknown scenarios rejected', async () => {
  const { h, queued } = handler({ ARGUS_EVAL_TOKEN: 't' });
  assert.strictEqual((await h(req('t', { action: 'seed', project: 'PAY', scenarios: ['nope'] }))).statusCode, 400);
  assert.strictEqual((await h(req('t', { action: 'seed', project: 'PAY', space: 'PAY', scenarios: ['checkout'] }))).statusCode, 202);
  assert.strictEqual((await h(req('t', { action: 'run', keys: ['PAY-1', 'PAY-9'] }))).statusCode, 202);
  assert.deepStrictEqual(queued, [['seed', { project: 'PAY', space: 'PAY', scenarios: ['checkout'] }], ['run', 'PAY-1'], ['run', 'PAY-9']]);
});

test('every scenario seeds cleanly and has a usable answer', async () => {
  let n = 1;
  const calls = [];
  const call = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path.includes('/createmeta/')) return { issueTypes: [{ id: '1', name: 'Task' }, { id: '2', name: 'Bug' }, { id: '3', name: 'Story' }] };
    if (path === '/rest/api/3/issue') return { key: `PAY-${n++}` };
    if (path.includes('/transitions') && method === 'GET') return { transitions: [{ id: 'd', to: { statusCategory: { key: 'done' } } }, { id: 'i', to: { statusCategory: { key: 'indeterminate' } } }] };
    if (path.startsWith('/wiki/api/v2/spaces')) return { results: [{ id: '7' }] };
    if (path === '/wiki/api/v2/pages') return { id: String(9000 + n++), _links: { webui: '/x' } };
    return {};
  };
  const store = fakeStore();
  const result = await runSeedJob({ store, call, siteUrl: 'https://x.atlassian.net', seedScenario }, { project: 'PAY', space: 'PAY', scenarios: Object.keys(SCENARIOS) });
  assert.deepStrictEqual(result.errors, {});
  assert.strictEqual(Object.keys(result.seeded).length, Object.keys(SCENARIOS).length);
  assert.ok(Object.keys(SCENARIOS).length >= 8);
  for (const [id, s] of Object.entries(SCENARIOS)) {
    const seeded = result.seeded[id];
    assert.ok(seeded.victim, `${id} has a victim`);
    for (const ref of s.answer.citeAny) assert.ok(seeded.keys[ref] || seeded.pages[ref], `${id}: answer cites "${ref}", which the scenario creates`);
    assert.ok(s.answer.causeTerms.length, id);
  }
  assert.ok(calls.some((c) => c.path === '/rest/api/3/issue' && c.body.fields.labels.includes('argus-checkout')), 'issues are labelled by scenario');
  assert.strictEqual((await store.get('eval:seed')).state, 'done');
});

test('scoring: right cause, right citation, right next step', () => {
  const seeded = { keys: { removeWrapper: 'PAY-3', priorTimeouts: 'PAY-1', sdkUpgrade: 'PAY-4' }, pages: { postmortem: '901' } };
  const good = {
    mode: 'agent',
    summary: 'PR #482 removed the retry wrapper.',
    theories: [{ text: 'Removing the legacy retry wrapper in PR #482 re-exposed timeouts.', evidence: [{ card: 'witness-x' }, { card: 'issue-PAY-3', quote: 'Merged in PR #482.' }] }],
    nextStep: { text: 'Restore the wrapper until SDK v5 ships.' },
    steps: [{ tool: 'read_issue' }, { tool: 'submit_findings', problems: [] }],
    usage: { input_tokens: 1000, output_tokens: 200 },
  };
  const s = scoreInvestigation(good, SCENARIOS.checkout, seeded);
  assert.deepStrictEqual([s.cause, s.causeRank, s.cited, s.next, s.quotes, s.steps], [true, 1, true, true, 1, 1]);

  const wrong = { ...good, summary: 'The gateway SLA changed.', theories: [{ text: 'The gateway vendor got slower.', evidence: [{ card: 'page-901' }] }], nextStep: { text: 'Call the vendor.' } };
  const w = scoreInvestigation(wrong, SCENARIOS.checkout, seeded);
  assert.deepStrictEqual([w.cause, w.cited, w.next], [false, true, false], 'cited a right card for the wrong reason');
  assert.strictEqual(summarize([s, w]).causeTop1, 50);
});
