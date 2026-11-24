'use strict';
// Forge entry points: the board's resolver, the Rovo agent's actions, and Argus on Watch
// (the background investigator: Jira trigger, nightly sweep and queue consumer).

const Resolver = require('@forge/resolver').default;
const api = require('@forge/api');
const { kvs } = require('@forge/kvs');
const { Queue } = require('@forge/events');
const cases = require('./cases');
const inv = require('./investigations');
const atl = require('./atlassian');
const { createForgeLlm } = require('./agent/llm');

const queue = new Queue({ key: 'argus-investigations' });

async function enqueue(issueKey, trigger) {
  const key = cases.normalizeKey(issueKey);
  if (!(await inv.shouldRun(kvs, key, trigger))) return false;
  await inv.markQueued(kvs, key, trigger);
  await queue.push({ body: { issueKey: key, trigger } });
  return true;
}

// ---- Board (Custom UI) ----------------------------------------------------------------------

const resolver = new Resolver();

function issueKeyFrom(req) {
  const ext = (req.context && req.context.extension) || {};
  return (req.payload && req.payload.issueKey) || (ext.modal && ext.modal.issueKey) || (ext.issue && ext.issue.key);
}

resolver.define('openCase', async (req) => cases.openCase(api.asUser(), issueKeyFrom(req), { store: kvs }));

resolver.define('followLead', async (req) =>
  cases.followLead(api.asUser(), req.payload.issueKey, req.payload.fromNodeId)
);

resolver.define('closeCase', async (req) =>
  cases.closeCase(api.asUser(), kvs, { ...req.payload, closedBy: req.context.accountId })
);

resolver.define('listArchive', async () => cases.listArchive(kvs));

resolver.define('getInvestigation', async (req) => inv.getInvestigation(kvs, issueKeyFrom(req)));

resolver.define('startInvestigation', async (req) => {
  const queued = await enqueue(issueKeyFrom(req), 'manual');
  return { queued };
});

resolver.define('markTheory', async (req) =>
  inv.markTheory(kvs, issueKeyFrom(req), req.payload.theoryId, req.payload.status || null, req.context.accountId)
);

exports.handler = resolver.getDefinitions();

// ---- Argus on Watch -------------------------------------------------------------------------

/** Jira trigger: an issue was updated. Investigate when it was reopened. */
exports.onIssueUpdated = async (event) => {
  const key = event && event.issue && event.issue.key;
  if (!key || !inv.isReopen(event.changelog)) return;
  await enqueue(key, 'reopened');
};

/** Scheduled trigger: once a day, investigate a few important issues that have gone quiet. */
exports.nightlySweep = async () => {
  const keys = await atl.findStalled(api.asApp(), { days: 14, max: 5 });
  for (const key of keys) await enqueue(key, 'stalled');
};

/** Queue consumer: runs one investigation. Long-running (see timeoutSeconds in the manifest). */
const consumer = new Resolver();
consumer.define('investigate', async ({ payload }) => {
  const { issueKey, trigger } = payload || {};
  await inv.runInvestigation(
    { client: api.asApp(), store: kvs, llm: createForgeLlm(), listArchive: () => cases.listArchive(kvs) },
    issueKey,
    trigger
  );
});
exports.consumer = consumer.getDefinitions();

// ---- Rovo actions (some also exposed as MCP tools) ------------------------------------------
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

exports.getInvestigation = async (payload) => {
  try {
    const key = cases.normalizeKey(payload.issueKey);
    const { investigation, running } = await inv.getInvestigation(kvs, key);
    if (!investigation) {
      return running
        ? `Argus is investigating ${key} right now (${running.trigger}). Gather evidence meanwhile, or check back in a minute.`
        : `Argus hasn't investigated ${key} yet. Call gather-evidence, or start-investigation to run a full investigation.`;
    }
    const board = await cases.openCase(api.asUser(), key);
    return inv.investigationBrief(investigation, board) + (running ? '\n\n(A newer investigation is running now.)' : '');
  } catch (e) {
    return actionError(e);
  }
};

exports.startInvestigation = async (payload) => {
  try {
    const key = cases.normalizeKey(payload.issueKey);
    await enqueue(key, 'manual');
    return `Argus is on it: investigating ${key} in the background. It usually takes under a minute. Ask me for the findings then.`;
  } catch (e) {
    return actionError(e);
  }
};

exports.markTheoryAction = async (payload) => {
  try {
    const status = /rule|wrong|no|out/i.test(payload.status || '') ? 'ruled-out' : 'confirmed';
    const updated = await inv.markTheory(kvs, payload.issueKey, String(payload.theory), status, payload.context && payload.context.accountId);
    const t = updated.theories.find((x) => x.status && String(x.rank) === String(payload.theory)) || updated.theories.find((x) => x.id === payload.theory);
    return `Marked theory ${t ? t.rank : payload.theory} as ${status} on ${updated.issueKey}. The board shows it now.`;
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
      (r) =>
        r.key !== c.caseNumber &&
        ((r.keywords || []).some((k) => c.keywords.includes(k)) ||
          (r.components || []).some((x) => c.victim.components.includes(x)))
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
