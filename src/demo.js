'use strict';
// "Load a demo case": seeds the demo story into the project the person is looking at, as that person, one small
// step per call so each stays inside Forge's function time limit and the page can show progress.

const { route } = require('@forge/api');
const { SCENARIOS, DEMO_SCENARIO } = require('./scenarios');
const { plan, runStep, CASE_LABEL } = require('./seeding');

const scenario = SCENARIOS[DEMO_SCENARIO];
const LABEL = `argus-${DEMO_SCENARIO}`;

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;
const SPACE_KEY = /^[A-Za-z0-9~_-]{1,255}$/;

/** The demo case already loaded in this project, if any: { key, summary } or null. */
async function findDemo(client, projectKey) {
  if (!PROJECT_KEY.test(projectKey || '')) return null;
  try {
    const res = await client.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jql: `project = "${projectKey}" AND labels = "${CASE_LABEL}" ORDER BY created DESC`,
        maxResults: 1,
        fields: ['summary'],
      }),
    });
    if (!res.ok) return null;
    const issue = ((await res.json()).issues || [])[0];
    return issue ? { key: issue.key, summary: issue.fields && issue.fields.summary } : null;
  } catch (e) {
    return null;
  }
}

/** Confluence spaces this person can see, for the demo's pages. Empty when Confluence isn't there. */
async function listSpaces(client) {
  try {
    const res = await client.requestConfluence(route`/wiki/api/v2/spaces?limit=50&status=current&sort=name`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    return ((await res.json()).results || []).map((s) => ({ key: s.key, name: s.name, type: s.type }));
  } catch (e) {
    return [];
  }
}

/** What loading the demo will do, for the page to describe it before anyone clicks. */
function describe({ space } = {}) {
  const steps = plan(scenario, { space });
  return {
    title: scenario.title,
    issues: Object.keys(scenario.issues).length,
    pages: space ? (scenario.pages || []).length : 0,
    total: steps.length,
  };
}

/**
 * Runs step `index` of the demo. Returns { state, next, total, label, done, victim }.
 * `call` must act as the person loading the demo (seeding.userCall).
 */
async function demoStep(call, { project, space, index, state, siteUrl }) {
  if (!PROJECT_KEY.test(project || '')) throw new Error('Open Argus from a Jira project to load the demo case there.');
  if (space && !SPACE_KEY.test(space)) throw new Error('That Confluence space key looks wrong.');
  const steps = plan(scenario, { space });
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= steps.length) throw new Error('That demo step is out of range.');
  const next = await runStep(call, scenario, steps[i], state || {}, { project, space, siteUrl, label: LABEL });
  const done = i === steps.length - 1;
  return {
    state: next,
    next: done ? null : i + 1,
    total: steps.length,
    label: done ? 'Done' : steps[i + 1].label,
    done,
    victim: done ? next.keys.victim : null,
    reopened: done ? !!next.reopened : undefined,
  };
}

module.exports = { findDemo, listSpaces, describe, demoStep, LABEL };
