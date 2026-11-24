'use strict';
// Forge entry points: the board's resolver and the Rovo agent's actions.

const Resolver = require('@forge/resolver').default;
const api = require('@forge/api');
const { kvs } = require('@forge/kvs');
const cases = require('./cases');

const resolver = new Resolver();

function issueKeyFrom(req) {
  const ext = (req.context && req.context.extension) || {};
  return (req.payload && req.payload.issueKey) || (ext.issue && ext.issue.key);
}

resolver.define('openCase', async (req) => cases.openCase(api.asUser(), issueKeyFrom(req), { store: kvs }));

resolver.define('followLead', async (req) =>
  cases.followLead(api.asUser(), req.payload.issueKey, req.payload.fromNodeId)
);

resolver.define('closeCase', async (req) =>
  cases.closeCase(api.asUser(), kvs, { ...req.payload, closedBy: req.context.accountId })
);

resolver.define('listArchive', async () => cases.listArchive(kvs));

exports.handler = resolver.getDefinitions();

// ---- Rovo actions (also exposed as MCP tools) -----------------------------------------------
// Rovo passes action inputs as top-level properties of the payload, with `context` alongside.

function actionError(e) {
  return `The detective hit a wall: ${e.message}`;
}

exports.gatherEvidence = async (payload) => {
  try {
    const c = await cases.openCase(api.asUser(), payload.issueKey, { store: kvs });
    const closed = c.closed ? `\n\nNOTE: this case was already closed on ${c.closed.closedAt.slice(0, 10)}. Verdict: ${c.closed.verdict}` : '';
    return cases.caseBrief(c) + closed;
  } catch (e) {
    return actionError(e);
  }
};

exports.findPriors = async (payload) => {
  try {
    const c = await cases.openCase(api.asUser(), payload.issueKey);
    const priors = c.nodes.filter((n) => n.kind === 'prior');
    const archive = await cases.listArchive(kvs);
    const related = archive.filter(
      (r) => r.key !== c.caseNumber &&
        (r.keywords || []).some((k) => c.keywords.includes(k) || r.components.some((x) => c.victim.components.includes(x)))
    );
    const lines = [
      `Priors for ${c.caseNumber}:`,
      ...(priors.length ? priors.map((p) => `- ${p.key} ${p.title} (${p.subtitle}) ${p.url || ''}`) : ['- No similar solved issues found in Jira.']),
      '',
      'Closed Argus cases with matching clues:',
      ...(related.length ? related.slice(0, 5).map((r) => `- ${r.key} "${r.title}". Verdict: ${r.verdict}`) : ['- None in the archive.']),
    ];
    return lines.join('\n');
  } catch (e) {
    return actionError(e);
  }
};

exports.closeCaseAction = async (payload) => {
  try {
    const followUps = String(payload.followUps || '')
      .split(/\n|;/)
      .map((s) => s.replace(/^[-*\d.)\s]+/, '').trim())
      .filter(Boolean);
    const record = await cases.closeCase(api.asUser(), kvs, {
      issueKey: payload.issueKey,
      verdict: payload.verdict,
      followUps,
      closedBy: payload.context && payload.context.accountId,
    });
    return `Case ${record.key} closed. Verdict recorded and posted as a comment.` +
      (record.followUps.length ? ` Follow-ups opened: ${record.followUps.join(', ')}.` : '');
  } catch (e) {
    return actionError(e);
  }
};
