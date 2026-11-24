'use strict';
// Creates a scenario (src/scenarios.js) in a Jira project and, optionally, a Confluence space.
// Works with any `call(method, path, body)` that returns parsed JSON: basic auth from scripts/seed-demo.js,
// or the app's own credentials (see appCall below).

function adf(text) {
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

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

/**
 * Seeds one scenario. Returns { keys: {issueId: KEY}, pages: {pageId: confluenceId}, victim }.
 * opts: { project, space?, siteUrl, label?, dryRun?, log? }
 */
async function seedScenario(call, scenario, { project, space, siteUrl, label, log = () => {} }) {
  const meta = await call('GET', `/rest/api/3/issue/createmeta/${project}/issuetypes`);
  const types = ((meta && (meta.issueTypes || meta.values)) || []).filter((t) => !t.subtask);
  if (!types.length) throw new Error(`No issue types found in project ${project}. Does it exist, and can the app create issues there?`);
  const typeId = (name) => (types.find((t) => t.name.toLowerCase() === name.toLowerCase()) || types.find((t) => /task/i.test(t.name)) || types[0]).id;

  const keys = {};
  for (const [id, s] of Object.entries(scenario.issues)) {
    const fields = {
      project: { key: project },
      issuetype: { id: typeId(s.type) },
      summary: s.summary,
      description: adf(s.description),
      labels: [...(s.labels || []), ...(label ? [label] : [])],
    };
    let created;
    try {
      created = await call('POST', '/rest/api/3/issue', { fields: s.priority ? { ...fields, priority: { name: s.priority } } : fields });
    } catch (e) {
      if (!s.priority) throw e;
      created = await call('POST', '/rest/api/3/issue', { fields }); // priority isn't on this project's screen
    }
    keys[id] = created.key;
    log(`created ${created.key}  ${s.summary}`);
    for (const c of s.comments || []) await call('POST', `/rest/api/3/issue/${created.key}/comment`, { body: adf(c) });
    for (const rl of s.remoteLinks || []) await call('POST', `/rest/api/3/issue/${created.key}/remotelink`, { object: rl });
  }

  for (const [type, inward, outward] of scenario.links || []) {
    await call('POST', '/rest/api/3/issueLink', { type: { name: type }, inwardIssue: { key: keys[inward] }, outwardIssue: { key: keys[outward] } });
  }

  const pages = {};
  if (space && (scenario.pages || []).length) {
    const spaces = await call('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(space)}`);
    const spaceId = spaces && spaces.results && spaces.results[0] && spaces.results[0].id;
    if (!spaceId) log(`  ! Confluence space ${space} not found; skipped pages`);
    else {
      for (const p of scenario.pages) {
        const page = await call('POST', '/wiki/api/v2/pages', {
          spaceId,
          status: 'current',
          title: p.title(keys),
          body: { representation: 'storage', value: p.body(keys) },
        });
        pages[p.id] = page && page.id;
        log(`created page "${p.title(keys)}"`);
        if (p.linkFrom && page && page._links && siteUrl) {
          const url = `${siteUrl.replace(/\/$/, '')}/wiki${page._links.webui}`;
          await call('POST', `/rest/api/3/issue/${keys[p.linkFrom]}/remotelink`, { object: { url, title: p.title(keys) } });
        }
      }
    }
  }

  for (const [id, s] of Object.entries(scenario.issues)) {
    if (s.done) await transitionTo(call, keys[id], 'done', log);
    if (s.inProgress) await transitionTo(call, keys[id], 'indeterminate', log);
  }
  if (scenario.reopen && (await transitionTo(call, keys.victim, 'done', log))) {
    if (!(await transitionTo(call, keys.victim, 'indeterminate', log))) await transitionTo(call, keys.victim, 'new', log);
    log(`reopened ${keys.victim}`);
  }
  return { keys, pages, victim: keys.victim };
}

/** A `call` that uses the app's own credentials inside Forge. */
function appCall(api) {
  const { assumeTrustedRoute } = require('@forge/api');
  return async (method, path, body) => {
    const client = api.asApp();
    const request = path.startsWith('/wiki/') ? client.requestConfluence.bind(client) : client.requestJira.bind(client);
    const res = await request(assumeTrustedRoute(path), {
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

module.exports = { seedScenario, appCall, adf };
