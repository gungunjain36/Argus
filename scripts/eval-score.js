'use strict';
// Scores one Argus investigation against a scenario's known answer (see src/scenarios.js).

const KEY = /([A-Z][A-Z0-9_]+-\d+)$/;
const PAGE = /page-(\d+)$/;

const lower = (s) => String(s || '').toLowerCase();
const groupsHit = (groups, text) => (groups || []).every((alts) => alts.some((a) => text.includes(lower(a))));

/** What a card id points to: an issue key or a Confluence page id. */
function target(cardId) {
  const k = KEY.exec(cardId || '');
  if (k) return k[1];
  const p = PAGE.exec(cardId || '');
  return p ? `page:${p[1]}` : null;
}

/**
 * @param inv       the stored investigation
 * @param scenario  the scenario (with .answer)
 * @param seeded    { keys: {id: KEY}, pages: {id: pageId} } from seeding
 */
// The same document can exist twice in one project (the demo case is a copy of the checkout scenario), so a
// citation also counts when the cited card has the same title as an expected one, ignoring issue keys.
const sameTitle = (t) => lower(t).replace(/[a-z][a-z0-9_]+-\d+/g, '#').replace(/\s+/g, ' ').trim();

function scoreInvestigation(inv, scenario, seeded) {
  const a = scenario.answer;
  if (!inv) return { ran: false };
  const expected = new Set(
    a.citeAny.map((id) => (seeded.keys && seeded.keys[id]) || (seeded.pages && seeded.pages[id] && `page:${seeded.pages[id]}`)).filter(Boolean)
  );
  const fakeKeys = new Proxy({}, { get: () => 'KEY-1' });
  const expectedTitles = new Set(
    a.citeAny
      .map((id) => (scenario.issues[id] ? scenario.issues[id].summary : ((scenario.pages || []).find((p) => p.id === id) || { title: () => '' }).title(fakeKeys)))
      .filter(Boolean)
      .map(sameTitle)
  );
  const titleOf = (card) => {
    const n = (inv.cards && inv.cards[card]) || (inv.addedNodes || []).find((x) => x.id === card);
    return n && n.title ? sameTitle(n.title) : null;
  };
  const theories = inv.theories || [];
  const top = theories[0];
  const topText = lower(`${top ? top.text : ''} ${inv.summary}`);
  const cites = (t) => (t.evidence || []).some((e) => expected.has(target(e.card)) || expectedTitles.has(titleOf(e.card)));
  const causeRank = theories.findIndex((t) => groupsHit(a.causeTerms, lower(t.text)));
  const tools = (inv.steps || []).map((s) => s.tool).filter((t) => t !== 'submit_findings');
  return {
    ran: true,
    mode: inv.mode,
    error: inv.error || null,
    cause: groupsHit(a.causeTerms, topText),
    causeRank: causeRank >= 0 ? causeRank + 1 : null,
    cited: !!top && cites(top),
    next: a.nextTerms ? groupsHit(a.nextTerms, lower(inv.nextStep && inv.nextStep.text)) : null,
    quotes: theories.reduce((n, t) => n + (t.evidence || []).filter((e) => e.quote).length, 0),
    rejected: (inv.steps || []).filter((s) => s.tool === 'submit_findings' && (s.problems || []).length).length,
    steps: tools.length,
    tools,
    tokens: inv.usage ? (inv.usage.input_tokens || 0) + (inv.usage.output_tokens || 0) : 0,
    top: top ? top.text : null,
    next_step: inv.nextStep ? inv.nextStep.text : null,
  };
}

/** Totals over many scored runs. */
function summarize(rows) {
  const ran = rows.filter((r) => r.ran);
  const pct = (f) => (ran.length ? Math.round((100 * ran.filter(f).length) / ran.length) : 0);
  return {
    runs: ran.length,
    causeTop1: pct((r) => r.cause),
    causeTop3: pct((r) => r.causeRank),
    citedRight: pct((r) => r.cited),
    nextStep: pct((r) => r.next !== false),
    agentMode: pct((r) => r.mode === 'agent'),
    avgSteps: ran.length ? +(ran.reduce((n, r) => n + r.steps, 0) / ran.length).toFixed(1) : 0,
    avgTokens: ran.length ? Math.round(ran.reduce((n, r) => n + r.tokens, 0) / ran.length) : 0,
  };
}

module.exports = { scoreInvestigation, summarize, target };
