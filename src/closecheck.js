'use strict';
// The close check: before an issue is closed, does anything the team already knows argue against it?
//
// It looks, as the person viewing the issue (so it only uses what they can open), for:
//   - blockers that are still open
//   - subtasks that are still open
//   - a history of coming back (the issue was reopened before)
//   - warnings in the team's memory ("never remove the wrapper before SDK v5") that match this issue, from linked
//     and related Confluence pages, similar solved issues, and verdicts in the Cold Case Archive. When a warning
//     says "before X" or "until X", it also checks whether X is still open.
// Plain rules, no AI, so it works on every site and gives the same answer every time.

const { route } = require('@forge/api');
const cases = require('./cases');
const atl = require('./atlassian');
const { extractKeywords, adfToText } = require('./evidence');

// Sentences that tell someone not to do something, or to wait for something.
const WARNING = /\b(never|do not|don't|must not|mustn't|must|only after|not before|before|until|always|avoid|warning|careful)\b/i;
const CONDITION = /\b(?:before|until|only after)\s+([A-Za-z0-9][\w .-]{1,40}?)(?=[.,;:!?)]|$|\s(?:is|are|ships?|lands?|goes|has|have)\b)/i;

const MAX_SOURCES = 6;
const MAX_WARNINGS = 3;

function sentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 12 && s.length <= 300);
}

/** Warnings in `text` that share at least two meaningful words with the issue. */
function matchingWarnings(text, issueWords) {
  const out = [];
  for (const s of sentences(text)) {
    if (!WARNING.test(s)) continue;
    const words = extractKeywords(s, 15);
    const shared = words.filter((w) => issueWords.has(w) || issueWords.has(w.replace(/s$/, '')));
    if (shared.length >= 2) out.push({ text: s, shared });
  }
  return out;
}

/** An open issue in the project that a "before X" / "until X" condition is waiting for, if any. */
async function stillOpen(client, projectKey, condition) {
  const phrase = condition.replace(/["\\]/g, '').trim();
  if (phrase.length < 3) return null;
  try {
    const res = await client.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jql: `project = ${atl.jqlString(projectKey)} AND statusCategory != Done AND text ~ ${atl.jqlString(phrase)} ORDER BY updated DESC`,
        maxResults: 1,
        fields: ['summary', 'status'],
      }),
    });
    if (!res.ok) return null;
    const i = ((await res.json()).issues || [])[0];
    return i ? { key: i.key, title: i.fields.summary, status: i.fields.status && i.fields.status.name } : null;
  } catch (e) {
    return null;
  }
}

/**
 * Runs the check. `client` acts as the viewer (api.asUser()).
 * deps: { store?, listArchive?() }
 * Returns { issueKey, verdict: 'clear' | 'caution', risks: [...], checked: { pages, issues, archive } }.
 */
async function closeCheck(client, issueKey, { store, listArchive } = {}) {
  const board = await cases.openCase(client, issueKey, { store });
  const victim = board.victim;
  const projectKey = victim.key.split('-')[0];
  const risks = [];

  // Open blockers and subtasks.
  for (const n of board.nodes) {
    if (n.kind !== 'witness' || n.statusCategory === 'done' || n.done) continue;
    if (/blocked by|depends on/i.test(n.relation || '')) {
      risks.push({ kind: 'blocker', text: `Still blocked by ${n.key}: ${n.title}${n.status ? ` (${n.status})` : ''}.`, cards: [n.id], key: n.key, url: n.url });
    }
  }
  const openSubtasks = board.nodes.filter((n) => n.kind === 'witness' && n.relation === 'subtask' && n.statusCategory !== 'done' && !n.done);
  if (openSubtasks.length) {
    risks.push({
      kind: 'subtasks',
      text: `${openSubtasks.length} subtask${openSubtasks.length === 1 ? ' is' : 's are'} still open: ${openSubtasks.map((n) => n.key).join(', ')}.`,
      cards: openSubtasks.map((n) => n.id),
    });
  }

  // It came back before.
  if (board.notes.some((n) => n.id === 'reopened')) {
    risks.push({ kind: 'reopened', text: 'This issue already came back once. Make sure this fix deals with the cause, not the symptom.', cards: ['victim'] });
  }

  // Warnings in the team's memory.
  const issue = await atl.getIssue(client, victim.key);
  const f = issue.fields || {};
  const ownText = `${f.summary || ''} ${adfToText(f.description)} ${((f.comment && f.comment.comments) || []).map((c) => adfToText(c.body)).join(' ')}`;
  const issueWords = new Set(extractKeywords(`${f.summary || ''} ${f.summary || ''} ${ownText}`, 14));

  const sources = [];
  const pageCards = board.nodes.filter((n) => n.kind === 'evidence' && /\/pages\/(\d+)/.test(n.url || '')).slice(0, MAX_SOURCES);
  for (const n of pageCards) {
    try {
      const page = await atl.getPageText(client, /\/pages\/(\d+)/.exec(n.url)[1]);
      sources.push({ card: n.id, title: page.title, url: n.url, text: page.text });
    } catch (e) {
      /* can't open it: skip */
    }
  }
  const priorCards = board.nodes.filter((n) => n.kind === 'prior').slice(0, 4);
  for (const n of priorCards) {
    try {
      const p = await atl.getIssue(client, n.key);
      const pf = p.fields || {};
      const text = [adfToText(pf.description), ...((pf.comment && pf.comment.comments) || []).map((c) => adfToText(c.body))].join('\n');
      sources.push({ card: n.id, title: `${n.key} ${n.title}`, key: n.key, url: n.url, text });
    } catch (e) {
      /* skip */
    }
  }
  let archive = [];
  if (listArchive) {
    try {
      archive = (await listArchive()).filter((r) => r.key !== victim.key);
    } catch (e) {
      archive = [];
    }
    for (const r of archive.slice(0, 20)) sources.push({ card: null, title: `Closed case ${r.key}: ${r.title}`, key: r.key, text: r.verdict });
  }

  const warnings = [];
  const seen = new Set();
  for (const src of sources) {
    for (const w of matchingWarnings(src.text, issueWords)) {
      const k = w.text.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      warnings.push({ ...w, src });
    }
  }
  warnings.sort((a, b) => b.shared.length - a.shared.length);
  for (const w of warnings.slice(0, MAX_WARNINGS)) {
    const cond = CONDITION.exec(w.text);
    const waitingOn = cond ? await stillOpen(client, projectKey, cond[1]) : null;
    risks.push({
      kind: 'warning',
      text: w.text,
      source: { title: w.src.title, key: w.src.key || null, url: w.src.url || null },
      cards: w.src.card ? [w.src.card] : [],
      waitingOn: waitingOn && waitingOn.key !== victim.key ? waitingOn : null,
    });
  }

  return {
    issueKey: victim.key,
    verdict: risks.length ? 'caution' : 'clear',
    risks,
    checked: { pages: pageCards.length, issues: priorCards.length, archive: archive.length },
    checkedAt: new Date().toISOString(),
  };
}

module.exports = { closeCheck, matchingWarnings, sentences, CONDITION };
