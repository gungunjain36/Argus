#!/usr/bin/env node
'use strict';
// Seeds a Jira project (and optionally a Confluence space) with the "checkout timeouts" story, so a fresh
// developer site or a judge's site shows Argus at its best. Run it from your own machine:
//
//   ATLASSIAN_SITE=your-site.atlassian.net ATLASSIAN_EMAIL=you@example.com ATLASSIAN_API_TOKEN=... \
//   JIRA_PROJECT=PAY CONFLUENCE_SPACE=PAY node scripts/seed-demo.js
//
// Add --dry-run to print the plan without calling anything, --all to seed every evaluation scenario. The project (and space) must already exist.
// The last step reopens the main issue, which makes Argus on Watch investigate it on its own.

const { SCENARIOS, DEMO_SCENARIO } = require('../src/scenarios');
const { seedScenario } = require('../src/seeding');

const STORY = SCENARIOS[DEMO_SCENARIO].issues;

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

async function seed({ site, email, token, project, space, dryRun = false, fetchImpl, log = console.log, scenarios = [DEMO_SCENARIO] }) {
  if (!site || !email || !token || !project) {
    throw new Error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL, ATLASSIAN_API_TOKEN and JIRA_PROJECT (and optionally CONFLUENCE_SPACE).');
  }
  const call = makeApi({ site, email, token, dryRun, fetchImpl, log });
  const siteUrl = `https://${site.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
  const all = {};
  for (const id of scenarios) {
    const scenario = SCENARIOS[id];
    if (!scenario) throw new Error(`No scenario "${id}". Choose from: ${Object.keys(SCENARIOS).join(', ')}`);
    log(`
== ${scenario.title}`);
    const { keys } = await seedScenario(call, scenario, { project, space, siteUrl, label: `argus-${id}`, log });
    all[id] = keys;
  }
  const keys = all[scenarios[0]];

  // Check the demo's link direction came out as intended.
  if (!dryRun && scenarios[0] === DEMO_SCENARIO) {
    const v = await call('GET', `/rest/api/3/issue/${keys.victim}?fields=issuelinks`);
    const blocked = (v.fields.issuelinks || []).some((l) => l.inwardIssue && l.inwardIssue.key === keys.sdkUpgrade && /block/i.test(l.type.inward));
    if (!blocked) log(`  ! check the link between ${keys.victim} and ${keys.sdkUpgrade}: expected "${keys.victim} is blocked by ${keys.sdkUpgrade}"`);
  }

  log(`
Done. Open ${keys.victim} in Jira and look for the Argus panel.`);
  return scenarios.length === 1 ? keys : all;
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
    scenarios: process.argv.includes('--all') ? Object.keys(SCENARIOS) : [DEMO_SCENARIO],
  }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { seed, STORY };
