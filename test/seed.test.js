'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { seed, STORY } = require('../scripts/seed-demo');

/** A tiny in-memory Jira + Confluence, enough for the seed script. */
function fakeSite() {
  const issues = {};
  const calls = [];
  let n = 1;
  const ok = (body, status = 200) => ({ ok: true, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) });
  const fetchImpl = async (url, opts) => {
    const path = url.replace('https://demo.atlassian.net', '');
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ method: opts.method, path, body });
    assert.match(opts.headers.Authorization, /^Basic /);
    let m;
    if (path.includes('/createmeta/')) return ok({ issueTypes: [{ id: '10', name: 'Task' }, { id: '11', name: 'Bug' }, { id: '12', name: 'Story' }] });
    if (path === '/rest/api/3/issue') {
      const key = `PAY-${n++}`;
      issues[key] = { status: 'new', links: [] };
      return ok({ key }, 201);
    }
    if ((m = /issue\/(PAY-\d+)\/transitions/.exec(path))) {
      if (opts.method === 'GET') {
        const cur = issues[m[1]].status;
        const all = [{ id: '1', to: { statusCategory: { key: 'new' } } }, { id: '2', to: { statusCategory: { key: 'indeterminate' } } }, { id: '3', to: { statusCategory: { key: 'done' } } }];
        return ok({ transitions: all.filter((t) => t.to.statusCategory.key !== cur) });
      }
      issues[m[1]].status = { 1: 'new', 2: 'indeterminate', 3: 'done' }[body.transition.id];
      issues[m[1]].history = [...(issues[m[1]].history || []), issues[m[1]].status];
      return ok(undefined, 204);
    }
    if (path === '/rest/api/3/issueLink') {
      issues[body.outwardIssue.key].links.push({ type: { inward: body.type.name === 'Blocks' ? 'is blocked by' : 'relates to' }, inwardIssue: { key: body.inwardIssue.key } });
      return ok(undefined, 201);
    }
    if ((m = /issue\/(PAY-\d+)\?fields=issuelinks/.exec(path))) return ok({ fields: { issuelinks: issues[m[1]].links } });
    if (path.startsWith('/wiki/api/v2/spaces')) return ok({ results: [{ id: '77' }] });
    if (path === '/wiki/api/v2/pages') return ok({ id: String(n++), _links: { webui: `/spaces/PAY/pages/${n}` } });
    return ok({}, 201); // comments, remote links
  };
  return { issues, calls, fetchImpl };
}

test('seeding builds the story and reopens the case', async () => {
  const site = fakeSite();
  const logs = [];
  const keys = await seed({ site: 'demo.atlassian.net', email: 'a@b.c', token: 't', project: 'PAY', space: 'PAY', fetchImpl: site.fetchImpl, log: (l) => logs.push(l) });
  assert.strictEqual(Object.keys(keys).length, Object.keys(STORY).length);
  assert.deepStrictEqual(site.issues[keys.victim].history, ['done', 'indeterminate'], 'victim closed then reopened');
  assert.strictEqual(site.issues[keys.priorTimeouts].status, 'done');
  assert.strictEqual(site.issues[keys.securityReview].status, 'indeterminate');
  const pages = site.calls.filter((c) => c.path === '/wiki/api/v2/pages');
  assert.strictEqual(pages.length, 3);
  assert.match(pages[0].body.title, new RegExp(`Postmortem: ${keys.priorTimeouts}`));
  assert.ok(!logs.some((l) => l.includes('!')), logs.join('\n'));
  const victimCreate = site.calls.find((c) => c.path === '/rest/api/3/issue' && c.body.fields.summary === STORY.victim.summary);
  assert.strictEqual(victimCreate.body.fields.issuetype.id, '11', 'Bug type');
});

test('dry run calls nothing', async () => {
  const logs = [];
  await seed({ site: 'demo.atlassian.net', email: 'a', token: 't', project: 'PAY', dryRun: true, fetchImpl: () => { throw new Error('called'); }, log: (l) => logs.push(l) });
  assert.ok(logs.some((l) => l.startsWith('[dry-run] POST /rest/api/3/issue')));
});

test('missing settings are explained', async () => {
  await assert.rejects(seed({}), /ATLASSIAN_SITE/);
});
