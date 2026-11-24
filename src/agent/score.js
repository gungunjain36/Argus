'use strict';
// Did Argus call it? Compares the agent's theories with the verdict a human wrote when closing the case.
// The result is stored on the archive record, so the archive can show Argus's hit rate.

const { extractKeywords } = require('../evidence');

function words(text) {
  return new Set(extractKeywords(text, 30));
}

/** Share of the theory's distinctive words that also appear in the verdict. */
function overlap(theory, verdict) {
  const t = words(theory);
  const v = words(verdict);
  if (!t.size || !v.size) return 0;
  let shared = 0;
  for (const w of t) if (v.has(w)) shared += 1;
  return shared / Math.min(t.size, v.size);
}

/**
 * @param inv            the stored investigation, or null
 * @param verdict        the human verdict text
 * @param agentTheoryId  the agent theory the human pinned as the verdict, if any
 * @returns null when there was no investigation, else { hit, rank, how, mode, investigatedAt }
 */
function scoreVerdict(inv, verdict, agentTheoryId) {
  if (!inv || !Array.isArray(inv.theories) || !inv.theories.length) return null;
  const base = { mode: inv.mode, investigatedAt: inv.finishedAt || null, trigger: inv.trigger };
  const byId = (id) => inv.theories.find((t) => t.id === id);

  const pinned = agentTheoryId && byId(agentTheoryId);
  if (pinned) return { ...base, hit: true, rank: pinned.rank, how: 'pinned as the verdict' };

  const confirmed = inv.theories.find((t) => t.status === 'confirmed');
  if (confirmed) return { ...base, hit: true, rank: confirmed.rank, how: 'confirmed by a teammate' };

  let best = null;
  for (const t of inv.theories) {
    if (t.status === 'ruled-out') continue;
    const o = overlap(t.text, verdict);
    if (o >= 0.4 && (!best || o > best.o)) best = { t, o };
  }
  if (best) return { ...base, hit: true, rank: best.t.rank, how: 'the verdict matches it' };
  return { ...base, hit: false, rank: null, how: 'no theory matched the verdict' };
}

/** Hit rate over archive records that had an investigation. */
function hitRate(records) {
  const scored = records.filter((r) => r.agent);
  const hits = scored.filter((r) => r.agent.hit);
  return {
    investigated: scored.length,
    hits: hits.length,
    topHits: hits.filter((r) => r.agent.rank === 1).length,
  };
}

module.exports = { scoreVerdict, hitRate, overlap };
