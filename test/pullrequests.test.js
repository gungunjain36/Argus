'use strict';
const test = require('node:test');
const assert = require('node:assert');
const prs = require('../src/pullrequests');
const cases = require('../src/cases');
const { investigate } = require('../src/agent/harness');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

/** A fake fetch that answers from a URL -> body map. Unknown URLs are 404s. */
function fakeFetch(routes, seen = []) {
  return async (url, opts) => {
    seen.push({ url, headers: (opts && opts.headers) || {} });
    const key = Object.keys(routes).find((k) => url.startsWith(k) && (url === k || url[k.length] === '?' || url[k.length] === undefined));
    if (!key) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => routes[key] };
  };
}

const BB = 'https://api.bitbucket.org/2.0/repositories/acme/payments/pullrequests/482';
const bitbucket = {
  [BB]: {
    title: 'Drop legacy retry wrapper',
    state: 'MERGED',
    author: { display_name: 'Marco Silva' },
    source: { branch: { name: 'chore/drop-retry' } },
    destination: { branch: { name: 'main' } },
    updated_on: '2026-11-18T10:00:00Z',
    description: 'Removes the old wrapper. SDK v5 will handle retries.',
  },
  [`${BB}/diffstat`]: {
    values: [
      { status: 'removed', old: { path: 'payments/retry_wrapper.py' }, lines_added: 0, lines_removed: 120 },
      { status: 'modified', new: { path: 'payments/client.py' }, lines_added: 4, lines_removed: 18 },
    ],
  },
  [`${BB}/comments`]: {
    values: [
      { user: { display_name: 'Lena Park' }, content: { raw: 'Is SDK v5 live yet? Without the wrapper a slow gateway hits checkout directly.' }, inline: { path: 'payments/client.py', to: 42 } },
      { user: { display_name: 'Marco Silva' }, content: { raw: 'v5 is close, merging now.' } },
      { deleted: true, content: { raw: 'gone' } },
    ],
  },
};

test('recognises Bitbucket and GitHub pull request links, and nothing else', () => {
  assert.deepStrictEqual(prs.parsePrUrl('https://bitbucket.org/acme/payments/pull-requests/482/diff'), {
    host: 'bitbucket', owner: 'acme', repo: 'payments', id: 482, url: 'https://bitbucket.org/acme/payments/pull-requests/482/diff',
  });
  assert.strictEqual(prs.parsePrUrl('https://github.com/o/r/pull/7').host, 'github');
  assert.strictEqual(prs.parsePrUrl('https://example.com/pull/7'), null);
  assert.strictEqual(prs.parsePrUrl('https://github.com/o/r/issues/7'), null);
});

test('reads a Bitbucket pull request: description, diffstat and review comments', async () => {
  const pr = await prs.readPullRequest('https://bitbucket.org/acme/payments/pull-requests/482', { fetch: fakeFetch(bitbucket) });
  assert.strictEqual(pr.state, 'merged');
  assert.strictEqual(pr.author, 'Marco Silva');
  assert.deepStrictEqual(pr.totals, { files: 2, added: 4, removed: 138 });
  assert.strictEqual(pr.comments.length, 2, 'deleted comments are skipped');
  assert.strictEqual(pr.comments[0].path, 'payments/client.py');
  const text = prs.prText(pr);
  assert.match(text, /removed payments\/retry_wrapper\.py \(\+0 -120\)/);
  assert.match(text, /#1 Lena Park on payments\/client\.py:42: Is SDK v5 live yet\?/);
});

test('reads a GitHub pull request, merging review and discussion comments', async () => {
  const G = 'https://api.github.com/repos/o/r';
  const fetch = fakeFetch({
    [`${G}/pulls/7`]: { title: 'Bump SDK', state: 'closed', merged_at: '2026-11-01T00:00:00Z', user: { login: 'dev1' }, head: { ref: 'x' }, base: { ref: 'main' }, body: 'Why: retries.' },
    [`${G}/pulls/7/files`]: [{ filename: 'a.js', status: 'modified', additions: 3, deletions: 1 }],
    [`${G}/pulls/7/comments`]: [{ user: { login: 'rev' }, body: 'Careful here', path: 'a.js', line: 9, created_at: '2026-11-01T02:00:00Z' }],
    [`${G}/issues/7/comments`]: [{ user: { login: 'pm' }, body: 'Ship it', created_at: '2026-11-01T01:00:00Z' }],
  });
  const pr = await prs.readPullRequest('https://github.com/o/r/pull/7', { fetch });
  assert.strictEqual(pr.state, 'merged');
  assert.deepStrictEqual(pr.comments.map((c) => c.author), ['pm', 'rev'], 'oldest first');
  assert.strictEqual(pr.comments[1].path, 'a.js');
});

test('private pull requests explain what to do, and tokens are sent when set', async () => {
  await assert.rejects(prs.readPullRequest('https://bitbucket.org/acme/secret/pull-requests/1', { fetch: fakeFetch({}) }), /private or no longer exists/);
  const seen = [];
  await prs.readPullRequest('https://bitbucket.org/acme/payments/pull-requests/482', { fetch: fakeFetch(bitbucket, seen), env: { BITBUCKET_TOKEN: 't0k' } });
  assert.ok(seen.every((r) => r.headers.Authorization === 'Bearer t0k'));
});

test('the agent can read a pull request card and quote its review comments', async () => {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const readPr = (url) => prs.readPullRequest(url, { fetch: fakeFetch(bitbucket) });
  const llm = scriptedLlm([
    call('read_pull_request', { card_id: 'link-1' }),
    call('submit_findings', {
      summary: 'PR #482 removed the retry wrapper before SDK v5 was live.',
      theories: [{
        text: 'Removing the wrapper exposed checkout to gateway slowdowns.',
        confidence: 'high',
        evidence: [{ card: 'link-1', quote: 'Without the wrapper a slow gateway hits checkout directly.' }],
      }],
      next_step: { text: 'Restore the wrapper until SDK v5 ships.' },
    }),
  ]);
  const inv = await investigate({ board, llm, deps: { client, readPr } });
  assert.strictEqual(inv.mode, 'agent');
  assert.match(inv.steps[0].note, /Read PR #482: 2 files changed, 2 review comments/);
  assert.strictEqual(inv.theories[0].evidence[0].quote, 'Without the wrapper a slow gateway hits checkout directly.');
  assert.match(llm.seen[1].messages.find((m) => m.role === 'tool').content, /FILES CHANGED \(2, \+4 -138\)/);
});

test('a pull request the agent cannot read is a wall, not a crash', async () => {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const readPr = (url) => prs.readPullRequest(url, { fetch: fakeFetch({}) });
  const llm = scriptedLlm([call('read_pull_request', { card_id: 'link-1' }), call('read_pull_request', { card_id: 'page-901' })]);
  llm.chat = ((orig) => async (req) => (llm.seen.length >= 2 ? { message: { role: 'assistant', content: 'done' }, usage: {} } : orig(req)))(llm.chat);
  const inv = await investigate({ board, llm, deps: { client, readPr }, maxSteps: 2 });
  assert.match(inv.steps[0].note, /Hit a wall: .*private/);
  assert.match(inv.steps[1].note, /not a Bitbucket or GitHub pull request card/);
});

const { readLinkedPullRequest, sameLink } = require('../src/pullrequests');

test('the board only reads pull requests linked from an issue the viewer can open', async () => {
  const linked = 'https://bitbucket.org/acme/payments/pull-requests/482';
  const asViewer = (links) => ({
    requestJira: async (r) => {
      const url = r.value || String(r);
      if (/\/remotelink/.test(url)) return links ? { ok: true, status: 200, json: async () => links } : { ok: false, status: 404, text: async () => '' };
      return { ok: false, status: 404, text: async () => '' };
    },
  });
  let fetched = 0;
  const fetchFn = async (url) => {
    fetched += 1;
    return { ok: true, status: 200, json: async () => (/diffstat|comments/.test(url) ? { values: [] } : { title: 'Drop legacy retry wrapper', state: 'MERGED' }) };
  };
  const opts = { fetch: fetchFn, env: { BITBUCKET_TOKEN: 't' } };
  const links = [{ object: { url: `${linked}/` } }];

  const pr = await readLinkedPullRequest(asViewer(links), 'pay-311', linked, opts);
  assert.strictEqual(pr.title, 'Drop legacy retry wrapper');

  await assert.rejects(readLinkedPullRequest(asViewer(links), 'PAY-311', 'https://bitbucket.org/acme/secret/pull-requests/9', opts), /isn't linked from PAY-311/);
  await assert.rejects(readLinkedPullRequest(asViewer(null), 'PAY-311', linked, opts), /can't open PAY-311/, 'no access to the issue');
  await assert.rejects(readLinkedPullRequest(asViewer(links), undefined, linked, opts), /Say which issue/);
  const before = fetched;
  await assert.rejects(readLinkedPullRequest(asViewer([]), 'PAY-311', linked, opts));
  assert.strictEqual(fetched, before, 'the code host is never called for an unlinked pull request');

  assert.ok(sameLink('https://bitbucket.org/a/b/pull-requests/1/', 'https://bitbucket.org/a/b/pull-requests/1?x=1'));
  assert.ok(!sameLink('', ''));
});
