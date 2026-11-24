'use strict';
// Fake Jira/Confluence client and KVS store shared by the tests.
const fx = require('./fixtures');

const st = (name, key) => ({ name, statusCategory: { key } });

const dev88 = {
  key: 'DEV-88',
  fields: {
    summary: 'Upgrade gateway SDK to v5',
    status: st('To Do', 'new'),
    issuetype: { name: 'Task' },
    project: { key: 'DEV' },
    assignee: { accountId: 'a-omar', displayName: 'Omar Haddad' },
    reporter: { accountId: 'a-lena', displayName: 'Lena Park' },
    created: '2026-09-02T09:00:00.000+0000',
    updated: '2026-10-01T09:00:00.000+0000',
    description: 'SDK v5 adds built-in retries with backoff. v4 has none.',
    comment: { comments: [{ author: { accountId: 'a-omar', displayName: 'Omar Haddad' }, created: '2026-10-01T09:00:00.000+0000', body: 'Waiting on the vendor security review (SEC-14).' }] },
    issuelinks: [
      { type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'SEC-14', fields: { summary: 'Vendor security review for SDK v5', status: st('In Review', 'indeterminate'), issuetype: { name: 'Task' } } } },
    ],
  },
  changelog: { histories: [] },
};

const pay212 = {
  key: 'PAY-212',
  fields: {
    summary: 'Gateway timeout spikes during checkout',
    status: st('Done', 'done'),
    project: { key: 'PAY' },
    resolutiondate: '2026-08-14T13:00:00.000+0000',
    created: '2026-08-10T09:00:00.000+0000',
    updated: '2026-08-14T13:00:00.000+0000',
    components: [{ name: 'gateway' }],
    description: 'Timeouts under load.',
    comment: { comments: [{ author: { accountId: 'a-marco', displayName: 'Marco Silva' }, created: '2026-08-14T12:00:00.000+0000', body: 'Fixed by wrapping gateway calls in bounded retries with jitter (the legacy retry wrapper).' }] },
  },
  changelog: { histories: [] },
};

const pageBodies = {
  901: { title: 'Postmortem: PAY-212 gateway timeouts', html: '<h1>Root cause</h1><p>The gateway SDK v4 has no retries. Our legacy retry wrapper is the only thing absorbing gateway slowdowns.</p><p>Action: never remove the wrapper before SDK v5.</p>' },
  902: { title: 'Runbook: payments gateway', html: '<p>Check the gateway status page first.</p>' },
};

function fakeClient({ issues = {} } = {}) {
  const calls = [];
  let nextKey = 400;
  const all = { 'PAY-311': fx.issue, 'DEV-88': dev88, 'PAY-212': pay212, ...issues };
  const respond = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const handle = async (r, opts = {}) => {
    const url = r.value || String(r);
    const method = opts.method || 'GET';
    calls.push({ method, url, body: opts.body ? JSON.parse(opts.body) : undefined });
    let m;
    if (url.startsWith('/rest/api/3/serverInfo')) return respond(200, { baseUrl: fx.siteUrl });
    if ((m = /\/rest\/api\/3\/issue\/([A-Z0-9]+-\d+)\/remotelink/.exec(url))) return respond(200, m[1] === 'PAY-311' ? fx.remoteLinks : []);
    if (/\/rest\/api\/3\/issue\/[A-Z0-9]+-\d+\/comment/.test(url)) return respond(201, { id: 'c1' });
    if ((m = /\/rest\/api\/3\/issue\/([A-Z0-9]+-\d+)/.exec(url))) return all[m[1]] ? respond(200, all[m[1]]) : respond(404, { errorMessages: ['Issue does not exist'] });
    if (url.startsWith('/rest/api/3/search/jql')) {
      const jql = JSON.parse(opts.body).jql;
      if (/updated <=/.test(jql)) return respond(200, { issues: [{ key: 'PAY-150' }, { key: 'PAY-151' }] });
      return respond(200, { issues: /PAY/.test(jql) ? fx.priors : [] });
    }
    if (/issuetypes/.test(url)) return respond(200, { issueTypes: [{ id: '1', name: 'Epic' }, { id: '2', name: 'Task' }, { id: '3', name: 'Sub-task', subtask: true }] });
    if (url === '/rest/api/3/issue' && method === 'POST') return respond(201, { key: `PAY-${nextKey++}` });
    if (url.startsWith('/rest/api/3/issueLink')) return respond(201, null);
    if ((m = /\/wiki\/api\/v2\/pages\/(\d+)/.exec(url))) {
      const p = pageBodies[m[1]];
      return p ? respond(200, { id: m[1], title: p.title, body: { storage: { value: p.html } } }) : respond(404, {});
    }
    if (url.startsWith('/wiki/rest/api/search')) return respond(200, { results: fx.pages.map((p) => ({ content: { id: p.id, title: p.title }, url: `/spaces/PAY/pages/${p.id}`, lastModified: p.lastModified })) });
    return respond(404, { url });
  };
  return { calls, requestJira: handle, requestConfluence: handle };
}

function fakeStore() {
  const m = new Map();
  return {
    m,
    get: async (k) => m.get(k),
    set: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
    values: (prefix) => [...m.entries()].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v),
  };
}

/** A scripted model: each turn returns the next scripted reply. A reply can be a function of the messages. */
function scriptedLlm(script) {
  const seen = [];
  let i = 0;
  return {
    seen,
    async chat(req) {
      seen.push(JSON.parse(JSON.stringify(req)));
      const step = script[i++];
      if (step === undefined) throw new Error('script exhausted');
      if (step instanceof Error) throw step;
      const out = typeof step === 'function' ? step(req.messages) : step;
      return { message: out, usage: { input_tokens: 100, output_tokens: 20 } };
    },
  };
}

let callId = 0;
const call = (name, args, thought = '') => ({
  role: 'assistant',
  content: thought,
  tool_calls: [{ id: `call-${++callId}`, type: 'function', index: 0, function: { name, arguments: args } }],
});

module.exports = { fakeClient, fakeStore, scriptedLlm, call, dev88, pay212 };
