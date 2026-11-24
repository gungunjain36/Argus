'use strict';
// Generates the board's local-preview data from the test fixtures, using the real case builder.
// Run: node scripts/make-mock.js
const fs = require('fs');
const path = require('path');
const fx = require('../test/fixtures');
const { buildCase } = require('../src/evidence');

const c = buildCase(fx);
c.keywords = ['checkout', 'gateway', 'payments', 'timeout', 'retry'];

// A lead to follow: the open blocker DEV-88.
const st = (name, key) => ({ name, statusCategory: { key } });
const dev88 = buildCase({
  siteUrl: fx.siteUrl,
  now: fx.now,
  issue: {
    key: 'DEV-88',
    fields: {
      summary: 'Upgrade gateway SDK to v5',
      status: st('To Do', 'new'),
      issuetype: { name: 'Task' },
      assignee: { accountId: 'a-omar', displayName: 'Omar Haddad' },
      reporter: { accountId: 'a-lena', displayName: 'Lena Park' },
      created: '2026-09-02T09:00:00.000+0000',
      updated: '2026-10-01T09:00:00.000+0000',
      issuelinks: [
        { type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'SEC-14', fields: { summary: 'Vendor security review for SDK v5', status: st('In Review', 'indeterminate') } } },
      ],
    },
  },
  remoteLinks: [{ id: 7, object: { url: 'https://acme.atlassian.net/wiki/spaces/PLAT/pages/77', title: 'Gateway SDK v5 migration notes' } }],
});
const prefix = 'lead-DEV-88-';
const lead = {
  from: 'issue-DEV-88',
  nodes: dev88.nodes.filter((n) => n.id !== 'victim').map((n) => ({ ...n, id: prefix + n.id })),
  edges: dev88.edges.map((e) => ({ ...e, id: prefix + e.id, source: 'issue-DEV-88', target: prefix + e.target })),
  notes: dev88.notes.slice(0, 2),
  opening: dev88.opening,
};

const archive = [
  { key: 'PAY-212', title: 'Gateway timeout spikes during checkout', verdict: 'Connection pool exhausted when the gateway slowed down; added bounded retries with jitter.', followUps: ['PAY-215'], closedAt: '2026-08-14T13:00:00.000Z', components: ['gateway'] },
  { key: 'PAY-190', title: 'Payments retry storm after deploy', verdict: 'Unbounded retries amplified a deploy blip. Capped retries at 3.', followUps: [], closedAt: '2026-06-02T10:00:00.000Z', components: [] },
];

const out = path.join(__dirname, '..', 'static', 'board', 'src', 'mock');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'case.json'), JSON.stringify(c, null, 2));
fs.writeFileSync(path.join(out, 'leads.json'), JSON.stringify({ 'DEV-88': lead }, null, 2));
fs.writeFileSync(path.join(out, 'archive.json'), JSON.stringify(archive, null, 2));
console.log(`mock case: ${c.nodes.length} cards, ${c.theories.length} theories; lead DEV-88: ${lead.nodes.length} cards`);
