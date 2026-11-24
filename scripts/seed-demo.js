#!/usr/bin/env node
'use strict';
// Seeds a Jira project (and optionally a Confluence space) with the "checkout timeouts" story, so a fresh
// developer site or a judge's site shows Argus at its best. Run it from your own machine:
//
//   ATLASSIAN_SITE=your-site.atlassian.net ATLASSIAN_EMAIL=you@example.com ATLASSIAN_API_TOKEN=... \
//   JIRA_PROJECT=PAY CONFLUENCE_SPACE=PAY node scripts/seed-demo.js
//
// Add --dry-run to print the plan without calling anything. The project (and space) must already exist.
// The last step reopens the main issue, which makes Argus on Watch investigate it on its own.

const STORY = {
  priorTimeouts: {
    summary: 'Gateway timeout spikes during checkout',
    type: 'Bug',
    labels: ['payments', 'incident'],
    description: 'Card payments time out under load when the gateway slows down.',
    comments: [
      'Checkout p95 jumps to 30s whenever the gateway degrades.',
      'Fixed by wrapping gateway calls in bounded retries with jitter (the legacy retry wrapper).',
    ],
    done: true,
  },
  priorStorm: {
    summary: 'Payments retry storm after deploy',
    type: 'Bug',
    labels: ['payments'],
    description: 'A deploy blip caused unbounded retries that hammered the gateway.',
    comments: ['Capped retries at 3. Storm gone.'],
    done: true,
  },
  removeWrapper: {
    summary: 'Remove legacy retry wrapper',
    type: 'Task',
    labels: ['tech-debt'],
    description: 'The legacy retry wrapper is old code. Remove it to simplify the payments client.',
    comments: ['Merged in PR #482.'],
    done: true,
    remoteLinks: [{ url: 'https://bitbucket.org/acme/payments/pull-requests/482', title: 'PR #482: Drop legacy retry wrapper' }],
  },
  sdkUpgrade: {
    summary: 'Upgrade gateway SDK to v5',
    type: 'Task',
    labels: ['gateway'],
    description: 'SDK v5 adds built-in retries with backoff. v4 has none.',
    comments: ['Waiting on the vendor security review before we can ship v5.'],
  },
  securityReview: {
    summary: 'Vendor security review for SDK v5',
    type: 'Task',
    labels: ['security'],
    description: 'Security review of the gateway vendor SDK v5 before adoption.',
    comments: ['Questionnaire sent to the vendor. No reply yet.'],
    inProgress: true,
  },
  victim: {
    summary: 'Checkout payments failing with gateway timeout after retry change',
    type: 'Bug',
    priority: 'Highest',
    labels: ['incident', 'payments'],
    description: 'Customers report card payments timing out at checkout since this week.',
    comments: [
      'Customers report card payments timing out.',
      'Started right after PR #482 merged.',
      'Retry removal looks related.',
      'Gateway SLA changed last month too.',
      'Marked done after a config tweak, but timeouts are back. Reopening.',
    ],
  },
  noise1: { summary: 'Update payment receipt email copy', type: 'Task', labels: ['copy'], description: 'New legal footer.', done: true },
  noise2: { summary: 'Add Apple Pay to checkout', type: 'Story', labels: ['checkout'], description: 'Customers keep asking for it.' },
};

const PAGES = [
  {
    id: 'postmortem',
    title: (k) => `Postmortem: ${k.priorTimeouts} gateway timeouts`,
    body: () =>
      '<h1>Root cause</h1><p>The gateway SDK v4 has no retries. Our legacy retry wrapper is the only thing absorbing gateway slowdowns.</p>' +
      '<h2>Actions</h2><p>Action: never remove the wrapper before SDK v5.</p>',
  },
  {
    id: 'decision',
    title: () => 'Decision: retry policy for gateway calls',
    body: () => '<p>All gateway calls retry at most 3 times with exponential backoff and jitter.</p>',
  },
  {
    id: 'runbook',
    title: () => 'Runbook: payments gateway',
    body: () => '<p>Check the gateway status page first. Then check retry metrics on the payments dashboard.</p>',
  },
];

function adf(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function makeApi({ site, email, token, dryRun, fetchImpl = globalThis.fetch, log = console.log }) {
  const base = `https://${site.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
  const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
  let fakeId = 1;
  return async function call(method, path, body) {
    if (dryRun) {
      log(`[dry-run] ${method} ${path}${body ? ` ${JSON.stringify(body).slice(0, 120)}` : ''}`);
      if (path === '/rest/api/3/issue') return { key: `DRY-${fakeId++}` };
      if (path.includes('/transitions') && method === 'GET') return { transitions: [] };
      if (path.startsWith('/wiki/api/v2/spaces')) return { results: [{ id: '1' }] };
      if (path === '/wiki/api/v2/pages') return { id: String(fakeId++), _links: { webui: '/x' } };
      if (path.includes('/createmeta/')) return { issueTypes: [{ id: '1', name: 'Task' }, { id: '2', name: 'Bug' }, { id: '3', name: 'Story' }] };
      return {};
    }
    const res = await fetchImpl(base + path, {
      method,
      headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  };
}

async function transitionTo(call, key, wantCategory, log) {
  const { transitions = [] } = await call('GET', `/rest/api/3/issue/${key}/transitions`);
  const t = transitions.find((x) => x.to && x.to.statusCategory && x.to.statusCategory.key === wantCategory);
  if (!t) {
    log(`  ! no transition from ${key} to a "${wantCategory}" status; skipped`);
    return false;
  }
  await call('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: t.id } });
  return true;
}

async function seed({ site, email, token, project, space, dryRun = false, fetchImpl, log = console.log }) {
  if (!site || !email || !token || !project) {
    throw new Error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_API_TOKEN and JIRA_PROJECT (and optionally CONFLUENCE_SPACE).');
  }
  const call = makeApi({ site, email, token, dryRun, fetchImpl, log });

  const meta = await call('GET', `/rest/api/3/issue/createmeta/${project}/issuetypes`);
  const types = (meta.issueTypes || meta.values || []).filter((t) => !t.subtask);
  const typeId = (name) => (types.find((t) => t.name.toLowerCase() === name.toLowerCase()) || types.find((t) => /task/i.test(t.name)) || types[0]).id;

  const keys = {};
  for (const [id, s] of Object.entries(STORY)) {
    const fields = {
      project: { key: project },
      issuetype: { id: typeId(s.type) },
      summary: s.summary,
      description: adf(s.description),
      labels: s.labels,
    };
    let created;
    try {
      created = await call('POST', '/rest/api/3/issue', { fields: s.priority ? { ...fields, priority: { name: s.priority } } : fields });
    } catch (e) {
      if (!s.priority) throw e;
      created = await call('POST', '/rest/api/3/issue', { fields }); // priority not on this project's screen
    }
    keys[id] = created.key;
    log(`created ${created.key}  ${s.summary}`);
    for (const c of s.comments || []) await call('POST', `/rest/api/3/issue/${created.key}/comment`, { body: adf(c) });
    for (const rl of s.remoteLinks || []) await call('POST', `/rest/api/3/issue/${created.key}/remotelink`, { object: rl });
  }

  // Links: the SDK upgrade blocks the victim, the security review blocks the SDK upgrade, the wrapper removal relates.
  const link = (type, inward, outward) => call('POST', '/rest/api/3/issueLink', { type: { name: type }, inwardIssue: { key: inward }, outwardIssue: { key: outward } });
  await link('Blocks', keys.sdkUpgrade, keys.victim);
  await link('Blocks', keys.securityReview, keys.sdkUpgrade);
  await link('Relates', keys.victim, keys.removeWrapper);
  log('linked the issues');

  if (space) {
    const spaces = await call('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(space)}`);
    const spaceId = spaces.results && spaces.results[0] && spaces.results[0].id;
    if (!spaceId) log(`  ! Confluence space ${space} not found; skipped pages`);
    else {
      for (const p of PAGES) {
        const page = await call('POST', '/wiki/api/v2/pages', {
          spaceId,
          status: 'current',
          title: p.title(keys),
          body: { representation: 'storage', value: p.body(keys) },
        });
        log(`created page "${p.title(keys)}"`);
        if (p.id === 'decision' && page && page._links) {
          const url = `https://${site.replace(/^https?:\/\//, '').replace(/\/$/, '')}/wiki${page._links.webui}`;
          await call('POST', `/rest/api/3/issue/${keys.victim}/remotelink`, { object: { url, title: p.title(keys) } });
        }
      }
    }
  }

  // Workflow: finish the solved ones, start the review, then close and reopen the victim.
  for (const [id, s] of Object.entries(STORY)) {
    if (s.done) await transitionTo(call, keys[id], 'done', log);
    if (s.inProgress) await transitionTo(call, keys[id], 'indeterminate', log);
  }
  if (await transitionTo(call, keys.victim, 'done', log)) {
    if (!(await transitionTo(call, keys.victim, 'indeterminate', log))) await transitionTo(call, keys.victim, 'new', log);
    log(`reopened ${keys.victim}: Argus on Watch should investigate it within a few minutes`);
  }

  // Check the link direction came out as intended.
  if (!dryRun) {
    const v = await call('GET', `/rest/api/3/issue/${keys.victim}?fields=issuelinks`);
    const blocked = (v.fields.issuelinks || []).some((l) => l.inwardIssue && l.inwardIssue.key === keys.sdkUpgrade && /block/i.test(l.type.inward));
    if (!blocked) log(`  ! check the link between ${keys.victim} and ${keys.sdkUpgrade}: expected "${keys.victim} is blocked by ${keys.sdkUpgrade}"`);
  }

  log(`\nDone. Open ${keys.victim} in Jira and look for the Argus panel.`);
  return keys;
}

if (require.main === module) {
  const env = process.env;
  seed({
    site: env.ATLASSIAN_SITE,
    email: env.ATLASSIAN_EMAIL,
    token: env.ATLASSIAN_API_TOKEN,
    project: env.JIRA_PROJECT,
    space: env.CONFLUENCE_SPACE,
    dryRun: process.argv.includes('--dry-run'),
  }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { seed, STORY };
