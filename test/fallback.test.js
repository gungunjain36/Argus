'use strict';
const test = require('node:test');
const assert = require('node:assert');
const cases = require('../src/cases');
const { investigate, fallbackReason } = require('../src/agent/harness');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

async function board() {
  const client = fakeClient();
  return { client, board: await cases.openCase(client, 'PAY-311', { store: fakeStore() }) };
}

test('an investigation says why it fell back to rules', async () => {
  const { client, board: b } = await board();

  const noModel = await investigate({ board: b, llm: null, deps: { client } });
  assert.deepStrictEqual([noModel.mode, noModel.fallback], ['rules', 'no-model']);

  const unlisted = await investigate({ board: b, llm: scriptedLlm([new Error('No Forge LLM model is available to this app.')]), deps: { client } });
  assert.deepStrictEqual([unlisted.mode, unlisted.fallback], ['rules', 'no-model'], 'a site with Forge LLMs but no model');

  const outage = await investigate({ board: b, llm: scriptedLlm([new Error('503 Service Unavailable')]), deps: { client } });
  assert.deepStrictEqual([outage.mode, outage.fallback], ['rules', 'model-error'], 'the model was there but failed');

  const badCite = { summary: 's', theories: [{ text: 't', confidence: 'high', evidence: [{ card: 'nope' }] }], next_step: { text: 'n' } };
  const checks = await investigate({ board: b, llm: scriptedLlm([call('submit_findings', badCite), call('submit_findings', badCite)]), deps: { client } });
  assert.deepStrictEqual([checks.mode, checks.fallback], ['agent+rules', 'checks'], 'the model answered but nothing passed the checks');

  const midway = await investigate({ board: b, llm: scriptedLlm([call('read_issue', { issue_key: 'PAY-311' }), new Error('timeout')]), deps: { client } });
  assert.deepStrictEqual([midway.mode, midway.fallback], ['agent+rules', 'model-error'], 'failed after reading something');
});

test('the agent’s own findings have no fallback', () => {
  assert.strictEqual(fallbackReason('agent', null, true), null);
});
