'use strict';
// Thin data-access layer over Jira and Confluence REST APIs.
// Every function takes a `client` with requestJira/requestConfluence (api.asUser() or api.asApp()),
// so tests can pass a fake client.

const { route } = require('@forge/api');

const ISSUE_FIELDS = [
  'summary', 'status', 'priority', 'issuetype', 'assignee', 'reporter', 'comment', 'issuelinks',
  'parent', 'subtasks', 'components', 'labels', 'created', 'updated', 'resolutiondate', 'project',
];

async function json(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`${what} failed: ${res.status} ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

async function getSiteUrl(client) {
  const info = await json(await client.requestJira(route`/rest/api/3/serverInfo`), 'serverInfo');
  return info.baseUrl;
}

async function getIssue(client, key) {
  const fields = ISSUE_FIELDS.join(',');
  return json(
    await client.requestJira(route`/rest/api/3/issue/${key}?fields=${fields}&expand=changelog`),
    `issue ${key}`
  );
}

async function getRemoteLinks(client, key) {
  try {
    return (await json(await client.requestJira(route`/rest/api/3/issue/${key}/remotelink`), 'remote links')) || [];
  } catch (e) {
    return [];
  }
}

/** JQL string literal: quotes and backslashes escaped. */
function jqlString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Resolved issues in the same project that share keywords with the victim. */
async function findPriors(client, { projectKey, issueKey, keywords, max = 6 }) {
  if (!keywords.length) return [];
  const textClause = keywords.map((k) => `text ~ ${jqlString(k)}`).join(' OR ');
  const jql =
    `project = ${jqlString(projectKey)} AND key != ${jqlString(issueKey)} AND statusCategory = Done ` +
    `AND (${textClause}) ORDER BY resolved DESC`;
  try {
    const res = await client.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jql,
        maxResults: max,
        fields: ['summary', 'status', 'resolutiondate', 'components', 'assignee'],
      }),
    });
    return (await json(res, 'search priors')).issues || [];
  } catch (e) {
    return [];
  }
}

/** Confluence pages mentioning the keywords. Returns [] if Confluence is absent or not permitted. */
async function findPages(client, { keywords, siteUrl, max = 5 }) {
  if (!keywords.length || !client.requestConfluence) return [];
  const cql = `type = page AND (${keywords.map((k) => `text ~ ${jqlString(k)}`).join(' OR ')}) ORDER BY lastmodified DESC`;
  try {
    const data = await json(
      await client.requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${max}`),
      'confluence search'
    );
    return (data.results || [])
      .filter((r) => r.content && r.content.id)
      .map((r) => ({
        id: r.content.id,
        title: r.content.title || r.title,
        url: r.url ? `${siteUrl.replace(/\/$/, '')}/wiki${r.url}` : null,
        lastModified: r.lastModified || null,
      }));
  } catch (e) {
    return [];
  }
}

function adfParagraphs(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) =>
      typeof line === 'string'
        ? { type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] }
        : line
    ),
  };
}

async function addComment(client, key, lines) {
  return json(
    await client.requestJira(route`/rest/api/3/issue/${key}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: adfParagraphs(lines) }),
    }),
    'add comment'
  );
}

/** A standard (non-subtask) issue type id for the project, preferring "Task". */
async function pickIssueType(client, projectKey) {
  const data = await json(
    await client.requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`),
    'issue types'
  );
  const types = (data.issueTypes || data.values || []).filter((t) => !t.subtask);
  const preferred = types.find((t) => /^task$/i.test(t.name)) || types.find((t) => !/epic/i.test(t.name)) || types[0];
  if (!preferred) throw new Error(`No usable issue type in project ${projectKey}`);
  return preferred.id;
}

async function createFollowUp(client, { projectKey, issueTypeId, summary, description, linkTo }) {
  const created = await json(
    await client.requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          issuetype: { id: issueTypeId },
          summary: summary.slice(0, 250),
          description: adfParagraphs([description || `Follow-up from case ${linkTo}.`]),
        },
      }),
    }),
    'create follow-up'
  );
  await json(
    await client.requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: linkTo }, outwardIssue: { key: created.key } }),
    }),
    'link follow-up'
  ).catch(() => null);
  return created.key;
}

module.exports = {
  getSiteUrl, getIssue, getRemoteLinks, findPriors, findPages, addComment, pickIssueType, createFollowUp, jqlString,
};
