'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fx = require('./fixtures');
const cases = require('../src/cases');

/** Fake Jira client: answers by URL, records every write. */
function fakeClient() {
  const calls = [];
  let nextKey = 400;
  const respond = (status, body) => ({
    ok: status < 300, status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
  const handle = async (r, opts = {}) => {
    const url = r.value || String(r);
    const method = opts.method || 'GET';
    calls.push({ method, url, body: opts.body ? JSON.parse(opts.body) : undefined });
    if (url.startsWith('/rest/api/3/serverInfo')) return respond(200, { baseUrl: fx.siteUrl });
    if (/\/rest\/api\/3\/issue\/PAY-311\/remotelink/.test(url)) return respond(200, fx.remoteLinks);
    if (/\/rest\/api\/3\/issue\/PAY-311\/comment/.test(url)) return respond(201, { id: 'c1' });
    if (/\/rest\/api\/3\/issue\/PAY-311/.test(url)) return respond(200, fx.issue);
    if (url.startsWith('/rest/api/3/search/jql')) return respond(200, { issues: fx.priors });
    if (/issuetypes/.test(url)) return respond(200, { issueTypes: [{ id: '1', name: 'Epic' }, { id: '2', name: 'Task' }, { id: '3', name: 'Sub-task', subtask: true }] });
    if (url === '/rest/api/3/issue' && method === 'POST') return respond(201, { key: `PAY-${nextKey++}` });
    if (url.startsWith('/rest/api/3/issueLink')) return respond(201, null);
    if (url.startsWith('/wiki/rest/api/search')) return respond(200, { results: fx.pages.map((p) => ({ content: { id: p.id, title: p.title }, url: `/spaces/PAY/pages/${p.id}`, lastModified: p.lastModified })) });
    return respond(404, { url });
  };
  return { calls, requestJira: handle, requestConfluence: handle };
}

function fakeStore() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); } };
}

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
