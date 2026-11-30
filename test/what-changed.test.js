'use strict';
const test = require('node:test');
const assert = require('node:assert');
const cases = require('../src/cases');
const { investigate } = require('../src/agent/harness');
const { TOOL_SPECS } = require('../src/agent/tools');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

test('what_changed lists recent work in the project, linked or not, and pins it to the board', async () => {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const llm = scriptedLlm([call('what_changed', { days: 14 }), new Error('stop')]);
  const inv = await investigate({ board, llm, deps: { client } });
  const step = inv.steps[0];
  assert.strictEqual(step.tool, 'what_changed');
  assert.match(step.note, /Checked what changed in the last 14 days/);
  assert.ok(step.cards.length > 0, 'the changes it found are lit on the board');

  const jql = client.calls.find((c) => c.body && /resolved >= -14d/.test(c.body.jql));
  assert.ok(jql, 'asks Jira for work resolved in the window');
  assert.match(jql.body.jql, /key != "PAY-311"/);

  const shown = llm.seen[1].messages.find((m) => m.role === 'tool').content;
  assert.match(shown, /^Work finished in PAY in the last 14 days/);
  // Already-on-board issues are listed under their existing card, not duplicated.
  for (const id of step.cards) assert.ok(board.nodes.some((n) => n.id === id) || inv.addedNodes.some((n) => n.id === id), id);
});

test('the agent is told to ask what changed and to test guesses', () => {
  const { SYSTEM_PROMPT } = require('../src/agent/harness');
  assert.match(SYSTEM_PROMPT, /what_changed/);
  assert.match(SYSTEM_PROMPT, /hypotheses to test/);
  assert.ok(TOOL_SPECS.some((t) => t.name === 'what_changed'));
});
