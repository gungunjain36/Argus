'use strict';
// Developer-only evaluation endpoint (a Forge web trigger), used by scripts/eval.js to seed scenarios and run the
// real model against them. It answers only when the ARGUS_EVAL_TOKEN environment variable is set (we set it in the
// development environment only) and the request carries the same token. Everywhere else it returns 404.

const crypto = require('crypto');
const { SCENARIOS } = require('./scenarios');

function reply(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': ['application/json'] }, body: JSON.stringify(body) };
}

function header(req, name) {
  const h = (req && req.headers) || {};
  const v = h[name] || h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

/**
 * deps: { env, store, enqueueSeed(job), enqueueRun(key), getInvestigation(key), listModels() }
 */
function makeEvalHandler(deps) {
  return async (req) => {
    const expected = deps.env.ARGUS_EVAL_TOKEN;
    if (!expected || !sameToken(header(req, 'x-argus-eval'), expected)) return reply(404, { error: 'Not found' });
    let body;
    try {
      body = JSON.parse(req.body || '{}');
    } catch (e) {
      return reply(400, { error: 'Body must be JSON.' });
    }
    try {
      switch (body.action) {
        case 'scenarios':
          return reply(200, Object.fromEntries(Object.entries(SCENARIOS).map(([id, s]) => [id, s.title])));
        case 'seed': {
          const ids = body.scenarios && body.scenarios.length ? body.scenarios : Object.keys(SCENARIOS);
          const unknown = ids.filter((id) => !SCENARIOS[id]);
          if (unknown.length) return reply(400, { error: `Unknown scenarios: ${unknown.join(', ')}` });
          if (!body.project) return reply(400, { error: 'Give a Jira project key.' });
          await deps.store.set('eval:seed', { state: 'queued', at: new Date().toISOString(), scenarios: ids });
          await deps.enqueueSeed({ project: body.project, space: body.space || null, scenarios: ids });
          return reply(202, { queued: ids });
        }
        case 'status':
          return reply(200, (await deps.store.get('eval:seed')) || { state: 'none' });
        case 'run': {
          const keys = (body.keys || []).slice(0, 20);
          for (const k of keys) await deps.enqueueRun(k);
          return reply(202, { queued: keys });
        }
        case 'report': {
          const out = {};
          for (const k of (body.keys || []).slice(0, 20)) out[k] = await deps.getInvestigation(k);
          return reply(200, out);
        }
        case 'models':
          return reply(200, await deps.listModels());
        default:
          return reply(400, { error: 'Unknown action. Use scenarios, seed, status, run, report or models.' });
      }
    } catch (e) {
      return reply(500, { error: e.message || String(e) });
    }
  };
}

/** Seeds scenarios one by one, recording progress so `status` can report it. */
async function runSeedJob({ store, call, siteUrl, seedScenario, log = () => {} }, { project, space, scenarios }) {
  const result = { state: 'running', at: new Date().toISOString(), scenarios, seeded: {}, errors: {} };
  await store.set('eval:seed', result);
  for (const id of scenarios) {
    try {
      result.seeded[id] = await seedScenario(call, SCENARIOS[id], { project, space, siteUrl, label: `argus-${id}`, log });
    } catch (e) {
      result.errors[id] = e.message || String(e);
    }
    await store.set('eval:seed', result);
  }
  result.state = 'done';
  result.finishedAt = new Date().toISOString();
  await store.set('eval:seed', result);
  return result;
}

module.exports = { makeEvalHandler, runSeedJob };
