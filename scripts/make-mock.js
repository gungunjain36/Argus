'use strict';
// Generates the board's local-preview data from the test fixtures, using the real case builder.
// Run: node scripts/make-mock.js
const fs = require('fs');
const path = require('path');
const fx = require('../test/fixtures');
const { buildCase } = require('../src/evidence');
const { investigate } = require('../src/agent/harness');
const { fakeClient, scriptedLlm, call } = require('../test/fakes');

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
        { type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'SEC-14', fields: { summary: 'Vendor security review for SDK v5', status: st('In Review', 'indeterminate'), issuetype: { name: 'Task' } } } },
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
  { key: 'PAY-298', title: 'Refund webhook retried forever', verdict: 'Webhook consumer never acknowledged 409s, so the queue retried them forever. Treat 409 as done.', followUps: ['PAY-301'], closedAt: '2026-11-04T15:00:00.000Z', components: ['refunds'], agent: { hit: true, rank: 1, how: 'pinned as the verdict', mode: 'agent', trigger: 'reopened' } },
  { key: 'PAY-260', title: 'Card form slow on Safari', verdict: 'A font preload blocked rendering on Safari only. Removed the preload.', followUps: [], closedAt: '2026-10-21T09:30:00.000Z', components: ['checkout'], agent: { hit: false, rank: null, how: 'no theory matched the verdict', mode: 'agent', trigger: 'stalled' } },
  { key: 'PAY-241', title: 'Payout report off by one day', verdict: 'Report used server local time instead of UTC at the day boundary.', followUps: ['PAY-244'], closedAt: '2026-09-30T11:00:00.000Z', components: ['reports'], agent: { hit: true, rank: 2, how: 'the verdict matches it', mode: 'agent', trigger: 'reopened' } },
  { key: 'PAY-212', title: 'Gateway timeout spikes during checkout', verdict: 'Connection pool exhausted when the gateway slowed down; added bounded retries with jitter.', followUps: ['PAY-215'], closedAt: '2026-08-14T13:00:00.000Z', components: ['gateway'], agent: { hit: true, rank: 1, how: 'confirmed by a teammate', mode: 'agent', trigger: 'reopened' } },
  { key: 'PAY-190', title: 'Payments retry storm after deploy', verdict: 'Unbounded retries amplified a deploy blip. Capped retries at 3.', followUps: [], closedAt: '2026-06-02T10:00:00.000Z', components: [] },
];

// An overnight investigation, produced by the real harness with a scripted model.
async function makeInvestigation() {
  const board = { ...c, siteUrl: fx.siteUrl };
  const llm = scriptedLlm([
    call('read_issue', { issue_key: 'PAY-311' }, 'Reopened two days after being marked done. Start with the case itself.'),
    call('read_issue', { issue_key: 'PAY-212' }, 'Priya says it started right after PR #482. PAY-212 had the same symptom; how was it fixed?'),
    call('read_page', { card_id: 'page-901' }, 'PAY-212 was fixed with the retry wrapper that PR #482 removed. Check the postmortem.'),
    call('follow_lead', { issue_key: 'DEV-88' }, 'The postmortem ties removing the wrapper to SDK v5. DEV-88 is that upgrade, and it blocks this case.'),
    call('read_issue', { issue_key: 'DEV-88' }, 'DEV-88 is still To Do. Why?'),
    call('search_archive', { keywords: ['retry', 'gateway'] }, 'Has the team closed anything like this before?'),
    call('submit_findings', {
      summary: 'PR #482 removed the legacy retry wrapper before the SDK v5 upgrade (DEV-88) that was meant to replace it, so gateway slowdowns hit checkout directly again, as in PAY-212.',
      theories: [
        {
          text: 'Removing the retry wrapper in PR #482 re-exposed the gateway timeouts that PAY-212 fixed.',
          confidence: 'high',
          evidence: [
            { card: 'link-1' },
            { card: 'victim', quote: 'Started right after PR #482 merged.' },
            { card: 'prior-PAY-212', quote: 'Fixed by wrapping gateway calls in bounded retries with jitter' },
            { card: 'page-901', quote: 'Action: never remove the wrapper before SDK v5.' },
          ],
        },
        {
          text: 'The real fix, SDK v5 with built-in retries, is stuck behind a vendor security review.',
          confidence: 'medium',
          evidence: [{ card: 'issue-DEV-88', quote: 'Waiting on the vendor security review (SEC-14).' }, { card: 'lead-DEV-88-issue-SEC-14' }],
        },
        {
          text: 'The gateway SLA change may make the timeouts worse, but nothing shows it caused them.',
          confidence: 'low',
          evidence: [{ card: 'person-a-marco', quote: 'Gateway SLA changed last month too.' }],
        },
      ],
      next_step: { text: 'Put bounded retries back behind a flag now, and ask the SEC-14 reviewers for a date so DEV-88 can ship.', owner_card: 'person-a-priya' },
    }),
  ]);
  const archive = [{ key: 'PAY-190', title: 'Payments retry storm after deploy', verdict: 'Unbounded retries amplified a deploy blip. Capped retries at 3.', components: [], keywords: ['payments', 'retry', 'storm', 'deploy'] }];
  let t = Date.parse('2026-11-23T02:13:20.000Z');
  const inv = await investigate({
    board,
    llm,
    deps: { client: fakeClient(), listArchive: async () => archive },
    trigger: 'reopened',
    now: () => new Date((t += 20000)).toISOString(),
  });
  if (inv.mode !== 'agent') console.error(JSON.stringify(inv.steps.map((s) => s.problems || s.error), null, 1));
  if (inv.mode !== 'agent') throw new Error(`mock investigation fell back: ${inv.error}`);
  inv.runs = 1;
  return inv;
}

const out = path.join(__dirname, '..', 'static', 'board', 'src', 'mock');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'case.json'), JSON.stringify(c, null, 2));
fs.writeFileSync(path.join(out, 'leads.json'), JSON.stringify({ 'DEV-88': lead }, null, 2));
fs.writeFileSync(path.join(out, 'archive.json'), JSON.stringify(archive, null, 2));
makeInvestigation().then((inv) => {
  fs.writeFileSync(path.join(out, 'investigation.json'), JSON.stringify(inv, null, 2));
  console.log(`mock case: ${c.nodes.length} cards, ${c.theories.length} theories; lead DEV-88: ${lead.nodes.length} cards; investigation: ${inv.steps.length} steps, ${inv.theories.length} theories`);
});
