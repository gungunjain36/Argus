'use strict';
const test = require('node:test');
const assert = require('node:assert');
const demo = require('../src/demo');
const { SCENARIOS, DEMO_SCENARIO } = require('../src/scenarios');

/** A fake Jira + Confluence behind a `call`, recording what was done. */
function fakeSite({ transitions = true } = {}) {
  let n = 1;
  const calls = [];
  const call = async (method, path, body) => {
    calls.push({ method, path, body });
    if (path.includes('/createmeta/')) return { issueTypes: [{ id: '1', name: 'Task' }, { id: '2', name: 'Bug' }, { id: '9', name: 'Sub-task', subtask: true }] };
    if (path === '/rest/api/3/issue') return { key: `DEMO-${n++}` };
    if (path.includes('/transitions') && method === 'GET') {
      return { transitions: transitions ? [{ id: 'd', to: { statusCategory: { key: 'done' } } }, { id: 'i', to: { statusCategory: { key: 'indeterminate' } } }] : [] };
    }
    if (path.startsWith('/wiki/api/v2/spaces')) return { results: [{ id: '42' }] };
    if (path === '/wiki/api/v2/pages') return { id: String(900 + n++), _links: { webui: '/spaces/DOCS/pages/1' } };
    return {};
  };
  return { call, calls };
}

/** Runs every step the way the page does: one call at a time, passing the state along. */
async function loadAll(call, opts) {
  let index = 0;
  let state = {};
  const labels = [];
  for (;;) {
    const r = await demo.demoStep(call, { project: 'DEMO', siteUrl: 'https://x.atlassian.net', ...opts, index, state });
    state = r.state;
    labels.push(r.label);
    if (r.done) return { last: r, labels, state };
    index = r.next;
  }
}

test('loading the demo runs step by step and ends with the case reopened', async () => {
  const site = fakeSite();
  const { last, labels } = await loadAll(site.call, { space: 'DOCS' });
  const issues = Object.keys(SCENARIOS[DEMO_SCENARIO].issues).length;
  const pages = SCENARIOS[DEMO_SCENARIO].pages.length;
  assert.strictEqual(last.total, 1 + issues + 1 + pages + 1 + 1, 'types, issues, links, pages, statuses, reopen');
  assert.ok(last.done && last.reopened);
  assert.match(last.victim, /^DEMO-\d+$/);
  assert.ok(labels.some((l) => /Filing/.test(l)) && labels.at(-1) === 'Done');

  const created = site.calls.filter((c) => c.path === '/rest/api/3/issue');
  assert.strictEqual(created.length, issues);
  assert.ok(created.every((c) => c.body.fields.labels.includes(demo.LABEL)), 'every demo issue is labelled');
  const marked = created.filter((c) => c.body.fields.labels.includes('argus-demo-case'));
  assert.strictEqual(marked.length, 1, 'only the main issue is marked as the demo case');
  assert.strictEqual(site.calls.filter((c) => c.path === '/wiki/api/v2/pages').length, pages);
  assert.ok(site.calls.some((c) => /remotelink/.test(c.path) && /\/wiki\/spaces\/DOCS/.test(c.body.object.url)), 'the decision page is linked from the case');
});

test('without a space it files only the issues, and a workflow with no transitions still finishes', async () => {
  const site = fakeSite({ transitions: false });
  const { last } = await loadAll(site.call, { space: null });
  assert.ok(last.done);
  assert.strictEqual(last.reopened, false, 'reports that the case could not be reopened');
  assert.strictEqual(site.calls.filter((c) => c.path.startsWith('/wiki/')).length, 0);
});

test('bad input is refused before anything is created', async () => {
  const site = fakeSite();
  await assert.rejects(demo.demoStep(site.call, { project: 'not a key', index: 0, state: {} }), /from a Jira project/);
  await assert.rejects(demo.demoStep(site.call, { project: 'DEMO', index: 99, state: {} }), /out of range/);
  await assert.rejects(demo.demoStep(site.call, { project: 'DEMO', space: 'bad key!', index: 0, state: {} }), /space key/);
  assert.strictEqual(site.calls.length, 0);
});

test('finding a loaded demo looks for the marked case in this project only', async () => {
  let sent;
  const client = {
    requestJira: async (r, opts) => {
      sent = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ issues: [{ key: 'DEMO-6', fields: { summary: 'Checkout payments failing' } }] }) };
    },
  };
  assert.deepStrictEqual(await demo.findDemo(client, 'DEMO'), { key: 'DEMO-6', summary: 'Checkout payments failing' });
  assert.match(sent.jql, /^project = "DEMO" AND labels = "argus-demo-case"/);
  assert.strictEqual(await demo.findDemo(client, 'DEMO" OR 1=1'), null, 'a malformed project key never reaches JQL');
});
