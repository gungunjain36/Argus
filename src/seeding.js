'use strict';
// Creates a scenario (src/scenarios.js) in a Jira project and, optionally, a Confluence space.
// Works with any `call(method, path, body)` that returns parsed JSON: basic auth from scripts/seed-demo.js,
// the app's own credentials (appCall), or the person clicking "Load a demo case" (userCall).
//
// Seeding is a list of small steps (plan + runStep), so the board can run them one request at a time, inside
// Forge's function time limit, and show progress. seedScenario runs them all in one go.

function adf(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

/** Marks the scenario's main issue, so a loaded demo can be found again. */
const CASE_LABEL = 'argus-demo-case';

async function transitionTo(call, key, wantCategory, log) {
  const { transitions = [] } = (await call('GET', `/rest/api/3/issue/${key}/transitions`)) || {};
  const t = transitions.find((x) => x.to && x.to.statusCategory && x.to.statusCategory.key === wantCategory);
  if (!t) {
    log(`  ! no transition from ${key} to a "${wantCategory}" status; skipped`);
    return false;
  }
  await call('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: t.id } });
  return true;
}

/** The steps that seed `scenario`, each small enough for one function call. */
function plan(scenario, { space } = {}) {
  const steps = [{ op: 'types', label: 'Checking the project' }];
  for (const [id, s] of Object.entries(scenario.issues)) steps.push({ op: 'issue', id, label: `Filing “${s.summary}”` });
  if ((scenario.links || []).length) steps.push({ op: 'links', label: 'Tying the issues together' });
  if (space) for (const p of scenario.pages || []) steps.push({ op: 'page', id: p.id, label: 'Writing a Confluence page' });
  steps.push({ op: 'statuses', label: 'Closing the solved cases' });
  if (scenario.reopen) steps.push({ op: 'reopen', label: 'Reopening the case' });
  return steps;
}

/**
 * Runs one step. `state` carries what earlier steps made: { types, keys, pages, spaceId, reopened }.
 * opts: { project, space?, siteUrl, label?, log? }
 */
async function runStep(call, scenario, step, state, { project, space, siteUrl, label, log = () => {} }) {
  const s = { types: [], keys: {}, pages: {}, ...state };
  if (step.op === 'types') {
    const meta = await call('GET', `/rest/api/3/issue/createmeta/${project}/issuetypes`);
    s.types = ((meta && (meta.issueTypes || meta.values)) || []).filter((t) => !t.subtask).map((t) => ({ id: t.id, name: t.name }));
    if (!s.types.length) throw new Error(`No issue types found in project ${project}. Does it exist, and can you create issues there?`);
    return s;
  }
  if (step.op === 'issue') {
    const it = scenario.issues[step.id];
    const typeId = (name) => (s.types.find((t) => t.name.toLowerCase() === name.toLowerCase()) || s.types.find((t) => /task/i.test(t.name)) || s.types[0]).id;
    const labels = [...(it.labels || []), ...(label ? [label] : []), ...(label && step.id === 'victim' ? [CASE_LABEL] : [])];
    const fields = { project: { key: project }, issuetype: { id: typeId(it.type) }, summary: it.summary, description: adf(it.description), labels };
    let created;
    try {
      created = await call('POST', '/rest/api/3/issue', { fields: it.priority ? { ...fields, priority: { name: it.priority } } : fields });
    } catch (e) {
      if (!it.priority) throw e;
      created = await call('POST', '/rest/api/3/issue', { fields }); // priority isn't on this project's screen
    }
    s.keys = { ...s.keys, [step.id]: created.key };
    log(`created ${created.key}  ${it.summary}`);
    for (const c of it.comments || []) await call('POST', `/rest/api/3/issue/${created.key}/comment`, { body: adf(c) });
    for (const rl of it.remoteLinks || []) await call('POST', `/rest/api/3/issue/${created.key}/remotelink`, { object: rl });
    return s;
  }
  if (step.op === 'links') {
    for (const [type, inward, outward] of scenario.links || []) {
      await call('POST', '/rest/api/3/issueLink', { type: { name: type }, inwardIssue: { key: s.keys[inward] }, outwardIssue: { key: s.keys[outward] } });
    }
    return s;
  }
  if (step.op === 'page') {
    if (!s.spaceId) {
      const spaces = await call('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(space)}`);
      s.spaceId = (spaces && spaces.results && spaces.results[0] && spaces.results[0].id) || null;
      if (!s.spaceId) {
        log(`  ! Confluence space ${space} not found; skipped pages`);
        s.spaceId = 'missing';
      }
    }
    if (s.spaceId === 'missing') return s;
    const p = scenario.pages.find((x) => x.id === step.id);
    const page = await call('POST', '/wiki/api/v2/pages', {
      spaceId: s.spaceId,
      status: 'current',
      title: p.title(s.keys),
      body: { representation: 'storage', value: p.body(s.keys) },
    });
    s.pages = { ...s.pages, [p.id]: page && page.id };
    log(`created page "${p.title(s.keys)}"`);
    if (p.linkFrom && page && page._links && siteUrl) {
      const url = `${siteUrl.replace(/\/$/, '')}/wiki${page._links.webui}`;
      await call('POST', `/rest/api/3/issue/${s.keys[p.linkFrom]}/remotelink`, { object: { url, title: p.title(s.keys) } });
    }
    return s;
  }
  if (step.op === 'statuses') {
    for (const [id, it] of Object.entries(scenario.issues)) {
      if (it.done) await transitionTo(call, s.keys[id], 'done', log);
      if (it.inProgress) await transitionTo(call, s.keys[id], 'indeterminate', log);
    }
    return s;
  }
  if (step.op === 'reopen') {
    s.reopened = false;
    if (await transitionTo(call, s.keys.victim, 'done', log)) {
      if (!(await transitionTo(call, s.keys.victim, 'indeterminate', log))) await transitionTo(call, s.keys.victim, 'new', log);
      s.reopened = true;
      log(`reopened ${s.keys.victim}`);
    }
    return s;
  }
  throw new Error(`Unknown seeding step "${step.op}".`);
}

/**
 * Seeds one scenario in one go. Returns { keys: {issueId: KEY}, pages: {pageId: confluenceId}, victim }.
 * opts: { project, space?, siteUrl, label?, log? }
 */
async function seedScenario(call, scenario, opts) {
  let state = {};
  for (const step of plan(scenario, opts)) state = await runStep(call, scenario, step, state, opts);
  return { keys: state.keys, pages: state.pages, victim: state.keys.victim };
}

function makeCall(request) {
  const { assumeTrustedRoute } = require('@forge/api');
  return async (method, path, body) => {
    const res = await request(path.startsWith('/wiki/') ? 'confluence' : 'jira', assumeTrustedRoute(path), {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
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

const viaClient = (client) => (product, r, opts) => (product === 'confluence' ? client.requestConfluence(r, opts) : client.requestJira(r, opts));

/** A `call` that uses the app's own credentials inside Forge. */
const appCall = (api) => makeCall((product, r, opts) => viaClient(api.asApp())(product, r, opts));

/** A `call` that acts as the person using the app, so Jira's and Confluence's own permissions apply. */
const userCall = (api) => makeCall((product, r, opts) => viaClient(api.asUser())(product, r, opts));

module.exports = { seedScenario, plan, runStep, appCall, userCall, adf, CASE_LABEL };
