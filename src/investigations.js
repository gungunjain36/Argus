'use strict';
// Running, storing and reviewing Argus investigations.
//
// Storage (Forge KVS):
//   inv:<KEY>  the latest investigation of an issue
//   run:<KEY>  { state: 'queued' | 'running', trigger, at, phase?, steps?, addedNodes?, addedEdges? } while one is
//              in flight. The steps so far are copied in as they happen, so the board can show the run live.

const cases = require('./cases');
const { investigate, investigationBrief } = require('./agent/harness');

const RECENT_MS = 20 * 60 * 60 * 1000; // don't re-run the same trigger within 20 hours
const STALE_RUN_MS = 20 * 60 * 1000; // a run marker older than this is treated as dead

async function getInvestigation(store, issueKey) {
  const key = cases.normalizeKey(issueKey);
  const [inv, run] = await Promise.all([store.get(`inv:${key}`), store.get(`run:${key}`)]);
  const live = run && Date.now() - Date.parse(run.at) < STALE_RUN_MS ? run : null;
  return { investigation: inv || null, running: live };
}

/** Whether an automatic trigger should start a new investigation now. Manual runs always go. */
async function shouldRun(store, issueKey, trigger, now = Date.now()) {
  if (trigger === 'manual') return true;
  const { investigation, running } = await getInvestigation(store, issueKey);
  if (running) return false;
  if (investigation && investigation.trigger === trigger && now - Date.parse(investigation.finishedAt) < RECENT_MS) return false;
  return true;
}

async function markQueued(store, issueKey, trigger) {
  await store.set(`run:${cases.normalizeKey(issueKey)}`, { state: 'queued', trigger, at: new Date().toISOString() });
}

/**
 * Opens the case, runs the agent, stores the result.
 * deps: { client, store, llm, listArchive? , maxSteps? }
 */
async function runInvestigation({ client, store, llm, listArchive, readPr, maxSteps }, issueKey, trigger = 'manual') {
  const key = cases.normalizeKey(issueKey);
  const at = new Date().toISOString();
  await store.set(`run:${key}`, { state: 'running', phase: 'opening', trigger, at, steps: [] });
  try {
    const board = await cases.openCase(client, key, { store });
    const onProgress = ({ phase, steps, addedNodes, addedEdges }) =>
      store.set(`run:${key}`, {
        state: 'running',
        phase,
        trigger,
        at,
        steps: steps.map(liveStep),
        addedNodes,
        addedEdges,
      });
    const inv = await investigate({ board, llm, deps: { client, listArchive, readPr }, trigger, maxSteps, onProgress });
    const previous = await store.get(`inv:${key}`);
    inv.runs = ((previous && previous.runs) || 0) + 1;
    await store.set(`inv:${key}`, inv);
    return inv;
  } finally {
    await store.delete(`run:${key}`);
  }
}

/** A step as the live view needs it, kept small for storage. */
function liveStep(s) {
  return {
    n: s.n,
    tool: s.tool,
    note: s.note,
    cards: s.cards || [],
    thought: s.thought ? String(s.thought).slice(0, 280) : '',
    error: s.error || undefined,
  };
}

/** A teammate confirms or rules out one of the agent's theories (status null clears it). */
async function markTheory(store, issueKey, theoryId, status, by) {
  const key = cases.normalizeKey(issueKey);
  if (![null, 'confirmed', 'ruled-out'].includes(status)) throw new Error('Status must be "confirmed", "ruled-out" or empty.');
  const inv = await store.get(`inv:${key}`);
  if (!inv) throw new Error(`Argus hasn't investigated ${key} yet.`);
  const t = inv.theories.find((x) => x.id === theoryId || String(x.rank) === String(theoryId));
  if (!t) throw new Error(`No theory "${theoryId}" in the ${key} investigation.`);
  if (status) {
    t.status = status;
    t.markedBy = by || null;
    t.markedAt = new Date().toISOString();
  } else {
    delete t.status;
    delete t.markedBy;
    delete t.markedAt;
  }
  await store.set(`inv:${key}`, inv);
  return inv;
}

/** Did a reopen just happen? Looks at a Jira changelog for a status leaving a done-like status. */
function isReopen(changelog) {
  const items = (changelog && changelog.items) || [];
  return items.some(
    (it) =>
      it.field === 'status' &&
      /done|closed|resolved|complete/i.test(it.fromString || '') &&
      !/done|closed|resolved|complete/i.test(it.toString || '')
  );
}

module.exports = { getInvestigation, shouldRun, markQueued, runInvestigation, markTheory, isReopen, investigationBrief };
