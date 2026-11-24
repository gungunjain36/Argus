'use strict';
const test = require('node:test');
const assert = require('node:assert');
const cases = require('../src/cases');
const { investigate, investigationBrief } = require('../src/agent/harness');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

async function setup() {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const archive = [
    { key: 'PAY-190', title: 'Payments retry storm after deploy', verdict: 'Unbounded retries amplified a deploy blip. Capped retries at 3.', components: [], keywords: ['payments', 'retry', 'storm', 'deploy'] },
  ];
  return { client, board, deps: { client, listArchive: async () => archive } };
}

const goodFindings = {
  summary: 'PR #482 removed the legacy retry wrapper, the only protection against gateway slowdowns until SDK v5 ships.',
  theories: [
    {
      text: 'Removing the retry wrapper re-exposed the PAY-212 gateway timeouts.',
      confidence: 'high',
      evidence: [
        { card: 'link-1' },
        { card: 'prior-PAY-212', quote: 'Fixed by wrapping gateway calls in bounded retries with jitter' },
        { card: 'page-901', quote: 'never remove the wrapper before SDK v5' },
      ],
    },
    { text: 'The SDK v5 upgrade that would add retries is stuck in security review.', confidence: 'medium', evidence: [{ card: 'issue-DEV-88' }] },
  ],
  next_step: { text: 'Restore bounded retries behind a flag until DEV-88 ships.', owner_card: 'person-a-priya' },
};

test('the agent reads, follows leads, and submits cited findings', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([
    call('read_issue', { issue_key: 'PAY-311' }, 'Start with the case.'),
    call('read_issue', { issue_key: 'PAY-212' }),
    call('read_page', { card_id: 'page-901' }),
    call('follow_lead', { issue_key: 'DEV-88' }),
    call('submit_findings', goodFindings),
  ]);
  const inv = await investigate({ board, llm, deps, trigger: 'reopened' });
  assert.strictEqual(inv.mode, 'agent');
  assert.strictEqual(inv.error, null);
  assert.deepStrictEqual(inv.steps.map((s) => s.tool), ['read_issue', 'read_issue', 'read_page', 'follow_lead', 'submit_findings']);
  assert.strictEqual(inv.theories.length, 2);
  assert.strictEqual(inv.theories[0].confidence, 85);
  assert.strictEqual(inv.nextStep.owner, 'person-a-priya');
  assert.ok(inv.addedNodes.some((n) => n.key === 'SEC-14'), 'following DEV-88 found its blocker');
  assert.ok(inv.steps[3].cards.includes('issue-DEV-88'));
  // the tool's output really reached the model
  const lastRequest = llm.seen[llm.seen.length - 1];
  assert.ok(lastRequest.messages.some((m) => m.role === 'tool' && /never remove the wrapper/.test(m.content)));
  assert.match(investigationBrief(inv, board), /NEXT STEP: Restore bounded retries/);
});

test('invented cards and misquotes are sent back, then dropped', async () => {
  const { board, deps } = await setup();
  const bad = {
    ...goodFindings,
    theories: [
      { text: 'A config change broke it.', confidence: 'high', evidence: [{ card: 'issue-OPS-1' }] },
      { text: 'The postmortem warned about this.', confidence: 'medium', evidence: [{ card: 'page-901', quote: 'we knew it would break' }] },
      goodFindings.theories[1],
    ],
  };
  const llm = scriptedLlm([call('submit_findings', bad), call('submit_findings', bad)]);
  const inv = await investigate({ board, llm, deps });
  const feedback = llm.seen[1].messages.find((m) => m.role === 'tool' && /Rejected/.test(m.content)).content;
  assert.match(feedback, /issue-OPS-1/);
  assert.match(feedback, /does not appear in anything you read/);
  assert.strictEqual(inv.theories.length, 1, 'only the supported theory survives');
  assert.match(inv.theories[0].text, /security review/);
});

test('a theory that blames a person is rejected', async () => {
  const { board, deps } = await setup();
  const blaming = { ...goodFindings, theories: [{ text: "It is Priya's fault for merging PR #482.", confidence: 'high', evidence: [{ card: 'link-1' }] }] };
  const llm = scriptedLlm([call('submit_findings', blaming), call('submit_findings', goodFindings)]);
  const inv = await investigate({ board, llm, deps });
  assert.match(llm.seen[1].messages.at(-1).content, /blames a person/);
  assert.strictEqual(inv.mode, 'agent');
  assert.ok(!/fault/.test(inv.theories.map((t) => t.text).join(' ')));
});

test('tools refuse issues that are not on the board', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([call('read_issue', { issue_key: 'HR-1' }), call('submit_findings', goodFindings)]);
  const inv = await investigate({ board, llm, deps });
  assert.match(inv.steps[0].error, /not on the board/);
});

test('the step budget forces a finish', async () => {
  const { board, deps } = await setup();
  const script = [];
  for (let i = 0; i < 3; i++) script.push(call('search_archive', {}));
  script.push((messages) => {
    return call('submit_findings', { ...goodFindings, theories: [goodFindings.theories[1]] });
  });
  const llm = scriptedLlm(script);
  const inv = await investigate({ board, llm, deps, maxSteps: 3 });
  const forced = llm.seen[3];
  assert.deepStrictEqual(forced.tool_choice, { type: 'function', function: { name: 'submit_findings' } });
  assert.strictEqual(inv.mode, 'agent');
});

test('the archive is searchable memory', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([
    call('search_archive', { keywords: ['retry'] }),
    call('submit_findings', {
      ...goodFindings,
      theories: [{ text: 'Same pattern as the PAY-190 retry storm.', confidence: 'low', evidence: [{ card: 'prior-PAY-190', quote: 'Capped retries at 3.' }] }],
    }),
  ]);
  const inv = await investigate({ board, llm, deps });
  assert.match(llm.seen[1].messages.at(-1).content, /PAY-190 "Payments retry storm/);
  assert.strictEqual(inv.theories[0].evidence[0].quote, 'Capped retries at 3.');
});

test('without a model, the rules still produce an investigation', async () => {
  const { board, deps } = await setup();
  const inv = await investigate({ board, llm: null, deps });
  assert.strictEqual(inv.mode, 'rules');
  assert.ok(inv.theories.length >= 1);
  assert.ok(inv.theories[0].evidence.length >= 1);
  assert.ok(inv.nextStep);
});

test('a model outage mid-investigation falls back to rules and keeps the trail', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([call('read_issue', { issue_key: 'PAY-311' }), new Error('503 overloaded')]);
  const inv = await investigate({ board, llm, deps });
  assert.strictEqual(inv.mode, 'agent+rules');
  assert.match(inv.error, /503/);
  assert.strictEqual(inv.steps.length, 1);
  assert.ok(inv.theories.length >= 1);
});

test('a model that only chats gets one nudge, then the rules take over', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([{ role: 'assistant', content: 'Hmm.' }, { role: 'assistant', content: 'Still thinking.' }]);
  const inv = await investigate({ board, llm, deps });
  assert.strictEqual(inv.mode, 'rules');
  assert.match(inv.error, /without submitting/);
});

test('tool arguments may arrive as a JSON string', async () => {
  const { board, deps } = await setup();
  const llm = scriptedLlm([call('read_issue', JSON.stringify({ issue_key: 'PAY-311' })), call('submit_findings', goodFindings)]);
  const inv = await investigate({ board, llm, deps });
  assert.strictEqual(inv.steps[0].error, undefined);
});
