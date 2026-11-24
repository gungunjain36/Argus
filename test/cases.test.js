'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fx = require('./fixtures');
const cases = require('../src/cases');

const { fakeClient, fakeStore } = require('./fakes');

test('openCase pulls Jira and Confluence into one board', async () => {
  const client = fakeClient();
  const c = await cases.openCase(client, 'pay-311', { store: fakeStore() });
  assert.strictEqual(c.caseNumber, 'PAY-311');
  assert.ok(c.nodes.some((n) => n.id === 'page-901'), 'confluence page found');
  assert.ok(c.nodes.some((n) => n.id === 'prior-PAY-212'), 'prior found');
  const search = client.calls.find((x) => x.url.startsWith('/rest/api/3/search/jql'));
  assert.match(search.body.jql, /statusCategory = Done/);
  assert.match(search.body.jql, /key != "PAY-311"/);
});

test('closeCase comments, opens linked Task follow-ups, and archives the verdict', async () => {
  const client = fakeClient();
  const store = fakeStore();
  const rec = await cases.closeCase(client, store, {
    issueKey: 'PAY-311',
    verdict: 'Retry removal in PR #482 exposed gateway timeouts.',
    followUps: ['Restore bounded retries', '  ', 'Add gateway timeout alert'],
  });
  assert.deepStrictEqual(rec.followUps, ['PAY-400', 'PAY-401']);
  const creates = client.calls.filter((x) => x.url === '/rest/api/3/issue' && x.method === 'POST');
  assert.strictEqual(creates.length, 2);
  assert.strictEqual(creates[0].body.fields.issuetype.id, '2', 'prefers Task');
  const comment = client.calls.find((x) => x.method === 'POST' && /\/comment$/.test(x.url));
  assert.match(JSON.stringify(comment.body), /CASE CLOSED/);
  assert.strictEqual(store.m.get('case:PAY-311').verdict, rec.verdict);
});

test('closeCase refuses an empty verdict and a bad key', async () => {
  await assert.rejects(cases.closeCase(fakeClient(), fakeStore(), { issueKey: 'PAY-311', verdict: ' ' }), /verdict/);
  await assert.rejects(cases.closeCase(fakeClient(), fakeStore(), { issueKey: 'nope', verdict: 'x' }), /not a Jira issue key/);
});

test('a closed case shows up when reopened', async () => {
  const store = fakeStore();
  await cases.closeCase(fakeClient(), store, { issueKey: 'PAY-311', verdict: 'Solved.' });
  const c = await cases.openCase(fakeClient(), 'PAY-311', { store });
  assert.strictEqual(c.closed.verdict, 'Solved.');
});
