'use strict';
// A fictional payments incident used by unit tests and by the board's local preview.

const u = (accountId, displayName) => ({ accountId, displayName, avatarUrls: {} });
const priya = u('a-priya', 'Priya Nair');
const marco = u('a-marco', 'Marco Silva');
const lena = u('a-lena', 'Lena Park');
const sam = u('a-sam', 'Sam Okafor');

const status = (name, key) => ({ name, statusCategory: { key } });

const issue = {
  key: 'PAY-311',
  fields: {
    summary: 'Checkout payments failing with gateway timeout after retry change',
    status: status('In Progress', 'indeterminate'),
    priority: { name: 'Highest' },
    issuetype: { name: 'Bug' },
    project: { key: 'PAY' },
    assignee: priya,
    reporter: sam,
    created: '2026-11-20T09:12:00.000+0000',
    updated: '2026-11-22T16:40:00.000+0000',
    components: [{ name: 'checkout' }, { name: 'gateway' }],
    labels: ['incident', 'payments'],
    comment: {
      comments: [
        { author: sam, created: '2026-11-20T09:20:00.000+0000', body: 'Customers report card payments timing out.' },
        { author: priya, created: '2026-11-20T10:02:00.000+0000', body: 'Started right after PR #482 merged.' },
        { author: priya, created: '2026-11-21T11:30:00.000+0000', body: 'Retry removal looks related.' },
        { author: marco, created: '2026-11-21T12:00:00.000+0000', body: 'Gateway SLA changed last month too.' },
        { author: priya, created: '2026-11-22T16:40:00.000+0000', body: 'Testing a fix behind a flag.' },
      ],
    },
    issuelinks: [
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: { key: 'DEV-88', fields: { summary: 'Upgrade gateway SDK to v5', status: status('To Do', 'new'), issuetype: { name: 'Task' } } },
      },
      {
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        outwardIssue: { key: 'PAY-305', fields: { summary: 'Remove legacy retry wrapper', status: status('Done', 'done'), issuetype: { name: 'Task' } } },
      },
    ],
    subtasks: [],
  },
  changelog: {
    histories: [
      { author: sam, created: '2026-11-20T09:15:00.000+0000', items: [{ field: 'assignee', fromString: null, toString: 'Marco Silva' }] },
      { author: marco, created: '2026-11-20T09:40:00.000+0000', items: [{ field: 'assignee', fromString: 'Marco Silva', toString: 'Lena Park' }] },
      { author: lena, created: '2026-11-20T09:55:00.000+0000', items: [{ field: 'assignee', fromString: 'Lena Park', toString: 'Priya Nair' }] },
      { author: priya, created: '2026-11-21T08:00:00.000+0000', items: [{ field: 'status', fromString: 'Done', toString: 'In Progress' }] },
    ],
  },
};

const remoteLinks = [
  { id: 1, object: { url: 'https://bitbucket.org/acme/payments/pull-requests/482', title: 'PR #482: Drop legacy retry wrapper' } },
  { id: 2, object: { url: 'https://acme.atlassian.net/wiki/spaces/PAY/pages/123/Retry+policy', title: 'Decision: retry policy for gateway calls' } },
];

const priors = [
  {
    key: 'PAY-212',
    fields: {
      summary: 'Gateway timeout spikes during checkout',
      status: status('Done', 'done'),
      issuetype: { name: 'Bug' },
      resolutiondate: '2026-08-14T13:00:00.000+0000',
      components: [{ name: 'gateway' }],
    },
  },
  {
    key: 'PAY-190',
    fields: {
      summary: 'Payments retry storm after deploy',
      status: status('Done', 'done'),
      issuetype: { name: 'Bug' },
      resolutiondate: '2026-06-02T10:00:00.000+0000',
      components: [],
    },
  },
];

const pages = [
  { id: '901', title: 'Postmortem: PAY-212 gateway timeouts', url: 'https://acme.atlassian.net/wiki/spaces/PAY/pages/901', lastModified: '2026-08-20T10:00:00.000Z' },
  { id: '902', title: 'Runbook: payments gateway', url: 'https://acme.atlassian.net/wiki/spaces/PAY/pages/902', lastModified: '2026-10-01T10:00:00.000Z' },
];

module.exports = {
  issue, remoteLinks, priors, pages,
  siteUrl: 'https://acme.atlassian.net',
  now: Date.parse('2026-11-23T08:00:00.000Z'),
};
