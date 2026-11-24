'use strict';
// Case operations shared by the board (resolver) and the Rovo agent (actions).

const atl = require('./atlassian');
const { buildCase, caseBrief, extractKeywords } = require('./evidence');
const { scoreVerdict } = require('./agent/score');

const KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d+$/;

function normalizeKey(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!KEY_PATTERN.test(k)) throw new Error(`"${key}" is not a Jira issue key (like PAY-311).`);
  return k;
}

/** Opens (or reopens) the case file for an issue. */
async function openCase(client, issueKey, { store } = {}) {
  const key = normalizeKey(issueKey);
  const [siteUrl, issue, remoteLinks] = await Promise.all([
    atl.getSiteUrl(client),
    atl.getIssue(client, key),
    atl.getRemoteLinks(client, key),
  ]);
  const keywords = extractKeywords(`${issue.fields.summary} ${(issue.fields.labels || []).join(' ')}`);
  const projectKey = issue.fields.project ? issue.fields.project.key : key.split('-')[0];
  const [priors, pages] = await Promise.all([
    atl.findPriors(client, { projectKey, issueKey: key, keywords }),
    atl.findPages(client, { keywords, siteUrl }),
  ]);
  const c = buildCase({ issue, remoteLinks, priors, pages, siteUrl });
  c.keywords = keywords;
  c.siteUrl = siteUrl;
  if (store) {
    const closed = await store.get(`case:${key}`);
    if (closed) c.closed = closed;
  }
  return c;
}

/** Expands one lead: opens a mini case for a related issue and returns its new cards. */
async function followLead(client, issueKey, fromNodeId) {
  const lead = await openCase(client, issueKey);
  const prefix = `lead-${lead.caseNumber}-`;
  const nodes = lead.nodes
    .filter((n) => n.id !== 'victim')
    .slice(0, 6)
    .map((n) => ({ ...n, id: prefix + n.id }));
  const edges = lead.edges
    .filter((e) => nodes.some((n) => n.id === prefix + e.target))
    .map((e) => ({ ...e, id: prefix + e.id, source: fromNodeId, target: prefix + e.target }));
  return { from: fromNodeId, nodes, edges, notes: lead.notes.slice(0, 2), opening: lead.opening };
}

/** Closes a case: comment on the issue, optional follow-ups, and a record in the archive. */
async function closeCase(client, store, { issueKey, verdict, followUps = [], closedBy, agentTheoryId = null }) {
  const key = normalizeKey(issueKey);
  if (!verdict || !String(verdict).trim()) throw new Error('A verdict is required to close a case.');
  const issue = await atl.getIssue(client, key);
  const projectKey = issue.fields.project ? issue.fields.project.key : key.split('-')[0];

  const created = [];
  const wanted = followUps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5);
  if (wanted.length) {
    const issueTypeId = await atl.pickIssueType(client, projectKey);
    for (const summary of wanted) {
      created.push(
        await atl.createFollowUp(client, {
          projectKey,
          issueTypeId,
          summary,
          description: `Follow-up from Argus investigation of ${key}. Verdict: ${verdict}`,
          linkTo: key,
        })
      );
    }
  }

  await atl.addComment(client, key, [
    '🔎 CASE CLOSED (Argus)',
    `Verdict: ${verdict}`,
    created.length ? `Follow-ups opened: ${created.join(', ')}` : 'No follow-ups opened.',
  ]);

  const record = {
    key,
    title: issue.fields.summary,
    verdict: String(verdict).slice(0, 2000),
    followUps: created,
    closedAt: new Date().toISOString(),
    closedBy: closedBy || null,
    components: (issue.fields.components || []).map((c) => c.name),
    keywords: extractKeywords(issue.fields.summary),
  };
  const agent = scoreVerdict(await store.get(`inv:${key}`), verdict, agentTheoryId);
  if (agent) record.agent = agent;
  await store.set(`case:${key}`, record);
  return record;
}

async function listArchive(store, limit = 50) {
  const { WhereConditions } = require('@forge/kvs');
  const res = await store.query().where('key', WhereConditions.beginsWith('case:')).limit(limit).getMany();
  return (res.results || []).map((r) => r.value).sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || ''));
}

module.exports = { openCase, followLead, closeCase, listArchive, caseBrief, normalizeKey };
