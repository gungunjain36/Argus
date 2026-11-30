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
const prs = require('./pullrequests');
const { redactFor, visibleTo } = require('./visibility');
const { closeCheck } = require('./closecheck');
const { makeEvalHandler, runSeedJob } = require('./evaluation');

/** An investigation as this viewer may see it: issues and pages they can't open are redacted. */
async function forViewer(found, issueKey) {
  const victimKey = cases.normalizeKey(issueKey);
  const client = api.asUser();
  return {
    investigation: withoutRawError(await redactFor(client, found.investigation, { victimKey })),
    running: await redactFor(client, found.running, { victimKey }),
  };
}

/** The raw error can quote text from issues or pages (failed evidence checks do), so viewers get only the reason. */
function withoutRawError(investigation) {
  if (!investigation || !investigation.error) return investigation;
  const { error, ...rest } = investigation;
  return { ...rest, fallback: rest.fallback || require('./agent/harness').fallbackReason(rest.mode, error, true) };
}

/** Reads a linked pull request over the code host's REST API (see src/pullrequests.js). */
const readPr = (url) => prs.readPullRequest(url, { fetch: api.fetch, env: process.env });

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

// ---- Close check (issue panel) ----
// Archive verdicts are stored by the app, so viewers only get those about issues they can open.
async function archiveFor(client) {
  const all = await cases.listArchive(kvs);
  if (!all.length) return all;
  const { issues } = await visibleTo(client, { issueKeys: all.map((r) => r.key) });
  return all.filter((r) => issues.has(r.key));
}

resolver.define('closeCheck', async (req) => {
  const client = api.asUser();
  return closeCheck(client, issueKeyFrom(req), { store: kvs, listArchive: () => archiveFor(client) });
});

// ---- Load a demo case (Cold Case Archive page) ----
// The project always comes from where the page is open, never from the request.
const demo = require('./demo');
const { userCall } = require('./seeding');
const projectOf = (req) => {
  const ext = (req.context && req.context.extension) || {};
  return ext.project && ext.project.key;
};

resolver.define('demoInfo', async (req) => {
  const client = api.asUser();
  const project = projectOf(req);
  const [existing, spaces] = await Promise.all([demo.findDemo(client, project), demo.listSpaces(client)]);
  return { project, existing, spaces, plan: demo.describe({ space: spaces.length ? spaces[0].key : null }) };
});

resolver.define('demoStep', async (req) => {
  const { index, state, space } = req.payload || {};
  const project = projectOf(req);
  const siteUrl = (state && state.siteUrl) || (await atl.getSiteUrl(api.asUser()));
  const out = await demo.demoStep(userCall(api), { project, space: space || null, index, state, siteUrl });
  out.state = { ...out.state, siteUrl };
  // The story ends with the case reopened, which Argus on Watch picks up. If the project's workflow couldn't
  // reopen it, start the investigation directly so the demo still shows Argus at work.
  if (out.done && out.victim) out.investigating = await enqueue(out.victim, out.reopened ? 'reopened' : 'manual').catch(() => false);
  return out;
});

resolver.define('readPullRequest', async (req) => {
  try {
    const { url, issueKey } = req.payload || {};
    const pr = await prs.readLinkedPullRequest(api.asUser(), issueKey, url, { fetch: api.fetch, env: process.env });
    return { pr: prs.prSummary(pr) };
  } catch (e) {
    return { error: e.message || String(e) };
  }
});

resolver.define('getInvestigation', async (req) => {
  const key = issueKeyFrom(req);
  return forViewer(await inv.getInvestigation(kvs, key), key);
});

resolver.define('startInvestigation', async (req) => {
  const queued = await enqueue(issueKeyFrom(req), 'manual');
  return { queued };
});

resolver.define('markTheory', async (req) => {
  const key = issueKeyFrom(req);
  const updated = await inv.markTheory(kvs, key, req.payload.theoryId, req.payload.status || null, req.context.accountId);
  return (await forViewer({ investigation: updated, running: null }, key)).investigation;
});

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

/** Queue consumer: runs one investigation (or, for the eval endpoint, seeds scenarios). Long-running (see timeoutSeconds). */
// @forge/events v2+ calls the consumer as a plain function with the pushed event; its payload is event.body.
exports.consumer = async (event) => {
  const payload = (event && event.body) || {};
  if (payload.job === 'seed') {
    const { seedScenario, appCall } = require('./seeding');
    const siteUrl = await atl.getSiteUrl(api.asApp());
    await runSeedJob({ store: kvs, call: appCall(api), siteUrl, seedScenario, log: console.log }, payload);
    return;
  }
  const { issueKey, trigger } = payload || {};
  await inv.runInvestigation(
    { client: api.asApp(), store: kvs, llm: createForgeLlm(), listArchive: () => cases.listArchive(kvs), readPr },
    issueKey,
    trigger
  );
};

// ---- Evaluation (development only; see src/evaluation.js) -------------------------------------

exports.evalTrigger = makeEvalHandler({
  env: process.env,
  store: kvs,
  enqueueSeed: (job) => queue.push({ body: { job: 'seed', ...job } }),
  enqueueRun: async (key) => {
    await inv.markQueued(kvs, key, 'manual');
    await queue.push({ body: { issueKey: cases.normalizeKey(key), trigger: 'manual' } });
  },
  getInvestigation: (key) => inv.getInvestigation(kvs, key),
  listModels: async () => {
    try {
      return await require('@forge/llm').list();
    } catch (e) {
      return { error: e.message };
    }
  },
});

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
    const { investigation, running } = await forViewer(await inv.getInvestigation(kvs, key), key);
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

/** Rovo action and MCP tool: what argues against closing this issue right now. */
exports.checkBeforeClose = async (payload) => {
  try {
    const client = api.asUser();
    const check = await closeCheck(client, payload.issueKey, { store: kvs, listArchive: () => archiveFor(client) });
    const c = check.checked;
    const scope = `Checked ${c.pages} pages, ${c.issues} similar solved issues and ${c.archive} closed cases.`;
    if (check.verdict === 'clear') return `CLOSE CHECK for ${check.issueKey}: nothing the team already knows argues against closing it. ${scope}`;
    return [
      `CLOSE CHECK for ${check.issueKey}: ${check.risks.length} thing(s) to check before closing.`,
      ...check.risks.map((r, i) => {
        if (r.kind !== 'warning') return `${i + 1}. ${r.text}`;
        const from = r.source ? ` (from ${r.source.title}${r.source.url ? `, ${r.source.url}` : ''})` : '';
        const waiting = r.waitingOn ? ` And ${r.waitingOn.key} "${r.waitingOn.title}" is still ${r.waitingOn.status || 'open'}.` : '';
        return `${i + 1}. Warning: "${r.text}"${from}.${waiting}`;
      }),
      scope,
    ].join('\n');
  } catch (e) {
    return actionError(e);
  }
};

exports.findPriors = async (payload) => {
  try {
    const client = api.asUser();
    const c = await cases.openCase(client, payload.issueKey);
    const priors = c.nodes.filter((n) => n.kind === 'prior');
    const archive = await archiveFor(client);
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
