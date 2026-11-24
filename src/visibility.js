'use strict';
// Permission safety for Argus on Watch.
//
// Background investigations run as the app, which can read issues and pages a given teammate can't. Before an
// investigation (or a run in flight) reaches anyone, it passes through here: we ask Jira and Confluence, as that
// viewer, which of the referenced issues and pages they can open, and redact the rest. Redacted cards keep their
// place on the board so the trail still makes sense, but lose their key, title, link and any quoted text.

const { route } = require('@forge/api');

const KEY_IN_ID = /([A-Z][A-Z0-9_]+-\d+)$/;
const PAGE_IN_ID = /^(?:lead-.+-)?page-(\d+)$/;
const PAGE_IN_URL = /\/pages\/(\d+)/;

/** What a card points to: { issueKey } or { pageId }, or {} for people, PRs and other links. */
function refOf(card) {
  if (!card) return {};
  if (card.kind === 'suspect') return {};
  if (card.key && /^[A-Z][A-Z0-9_]+-\d+$/.test(card.key)) return { issueKey: card.key };
  const page = PAGE_IN_ID.exec(card.id || '') || PAGE_IN_URL.exec(card.url || '');
  if (page && card.kind === 'evidence') return { pageId: page[1] };
  return {};
}

/** Every card an investigation mentions, by id, from what it stored about them (or from the id itself). */
function cardsOf(inv) {
  const out = new Map();
  for (const [id, c] of Object.entries(inv.cards || {})) out.set(id, { id, ...c });
  for (const n of inv.addedNodes || []) out.set(n.id, n);
  const mention = (id) => {
    if (!id || out.has(id) || id === 'victim') return;
    if (/^person-|-person-/.test(id)) return;
    const key = KEY_IN_ID.exec(id);
    if (key) return void out.set(id, { id, kind: 'witness', key: key[1] });
    const page = PAGE_IN_ID.exec(id);
    if (page) out.set(id, { id, kind: 'evidence', url: `/pages/${page[1]}` });
  };
  for (const s of inv.steps || []) (s.cards || []).forEach(mention);
  for (const t of inv.theories || []) (t.evidence || []).forEach((e) => (mention(e.card), mention(e.from)));
  return out;
}

/** Issues and pages a viewer can open, asked as that viewer. Unknown means hidden: we fail closed. */
async function visibleTo(client, { issueKeys = [], pageIds = [] }) {
  const issues = new Set();
  const pages = new Set();
  if (issueKeys.length) {
    try {
      const res = await client.requestJira(route`/rest/api/3/issue/bulkfetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ issueIdsOrKeys: issueKeys.slice(0, 100), fields: ['summary'] }),
      });
      if (res.ok) for (const i of (await res.json()).issues || []) issues.add(i.key);
    } catch (e) {
      /* fail closed */
    }
  }
  if (pageIds.length) {
    try {
      const params = new URLSearchParams();
      pageIds.slice(0, 100).forEach((id) => params.append('id', id));
      params.set('limit', '100');
      const res = await client.requestConfluence(route`/wiki/api/v2/pages?${params}`, { headers: { Accept: 'application/json' } });
      if (res.ok) for (const p of (await res.json()).results || []) pages.add(String(p.id));
    } catch (e) {
      /* fail closed */
    }
  }
  return { issues, pages };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Returns a copy of an investigation (or a live run snapshot) that is safe to show to this viewer.
 * The victim issue is never redacted: whoever can see its panel can open it.
 */
async function redactFor(client, inv, { victimKey } = {}) {
  if (!inv) return inv;
  const cards = cardsOf(inv);
  const refs = new Map([...cards].map(([id, c]) => [id, refOf(c)]));
  const issueKeys = [...new Set([...refs.values()].map((r) => r.issueKey).filter((k) => k && k !== victimKey))];
  const pageIds = [...new Set([...refs.values()].map((r) => r.pageId).filter(Boolean))];
  if (!issueKeys.length && !pageIds.length) return inv;

  const { issues, pages } = await visibleTo(client, { issueKeys, pageIds });
  const hidden = new Set(
    [...refs].filter(([, r]) => (r.issueKey && r.issueKey !== victimKey && !issues.has(r.issueKey)) || (r.pageId && !pages.has(r.pageId))).map(([id]) => id)
  );
  if (!hidden.size) return inv;

  // Anything Argus only reached through a hidden card (people and issues found by following it) is hidden too:
  // even a person's card would reveal that they work on something this viewer can't see.
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of inv.addedEdges || []) {
      if (hidden.has(e.source) && !hidden.has(e.target) && (inv.addedNodes || []).some((n) => n.id === e.target)) {
        const reachable = (inv.addedEdges || []).some((x) => x.target === e.target && !hidden.has(x.source));
        if (!reachable) {
          hidden.add(e.target);
          grew = true;
        }
      }
    }
  }

  // Words that would leak a hidden card: its issue key and its title.
  const leaks = [];
  const labelOf = (id) => {
    const r = refs.get(id) || {};
    return r.pageId ? 'a restricted page' : r.issueKey ? 'a restricted issue' : 'a restricted item';
  };
  for (const id of hidden) {
    const c = cards.get(id) || (inv.addedNodes || []).find((n) => n.id === id) || {};
    const r = refs.get(id) || {};
    if (r.issueKey) leaks.push([new RegExp(`\\b${escapeRe(r.issueKey)}\\b`, 'g'), labelOf(id)]);
    if (c.title && c.title.length >= 6) leaks.push([new RegExp(escapeRe(c.title), 'gi'), labelOf(id)]);
  }
  const scrub = (s) => (typeof s === 'string' ? leaks.reduce((t, [re, label]) => t.replace(re, label), s) : s);

  const out = structuredClone(inv);
  const restrictedCard = (n) => ({
    id: n.id,
    kind: n.kind,
    title: { 'a restricted page': 'Restricted page', 'a restricted issue': 'Restricted issue' }[labelOf(n.id)] || 'Restricted',
    subtitle: "You don't have access to this",
    restricted: true,
  });
  if (out.addedNodes) out.addedNodes = out.addedNodes.map((n) => (hidden.has(n.id) ? restrictedCard(n) : n));
  if (out.cards) for (const id of Object.keys(out.cards)) if (hidden.has(id)) out.cards[id] = restrictedCard({ id, ...out.cards[id] });
  if (out.addedEdges) out.addedEdges = out.addedEdges.map((e) => (hidden.has(e.target) || hidden.has(e.source) ? { ...e, relation: 'restricted' } : e));

  if (out.theories) {
    out.theories = out.theories.map((t) => {
      const evidence = (t.evidence || []).map((e) => {
        if (hidden.has(e.card)) return { card: e.card, restricted: true };
        // A visible card can carry a quote taken from something hidden: drop the quote, keep the card.
        if (e.quote && e.from && hidden.has(e.from)) return { card: e.card, quoteRestricted: true };
        return e;
      });
      if (evidence.length && evidence.every((e) => e.restricted)) {
        return { ...t, text: 'Argus has a theory here, but all its evidence is in issues or pages you can’t open.', evidence, because: undefined, restricted: true };
      }
      return { ...t, text: scrub(t.text), because: scrub(t.because), evidence };
    });
  }
  out.summary = scrub(out.summary);
  if (out.nextStep) out.nextStep = { ...out.nextStep, text: scrub(out.nextStep.text) };
  if (out.notes) out.notes = out.notes.map((n) => ({ ...n, clue: scrub(n.clue), theory: scrub(n.theory) }));
  if (out.steps) out.steps = out.steps.map((s) => ({ ...s, note: scrub(s.note), thought: scrub(s.thought), args: undefined }));
  if (out.steps) out.steps = out.steps.map((s) => ({ ...s, cards: (s.cards || []).filter((id) => !hidden.has(id) || refs.has(id)) }));
  out.redacted = [...hidden].filter((id) => refs.get(id) && (refs.get(id).issueKey || refs.get(id).pageId)).length || hidden.size;

  // Last pass, over everything: card ids, edge ids and note ids can carry a hidden key or page id
  // (issue-DEV-88, lead-DEV-88-person-x, page-901). Give each hidden key and page an opaque alias, consistently,
  // so the board's strings still connect; and remove any hidden title that survived.
  let json = JSON.stringify(out);
  let n = 0;
  const hiddenKeys = new Set();
  const hiddenPages = new Set();
  for (const id of hidden) {
    const r = refs.get(id) || {};
    if (r.issueKey) hiddenKeys.add(r.issueKey);
    if (r.pageId) hiddenPages.add(r.pageId);
    const key = KEY_IN_ID.exec(id);
    if (key && key[1] !== victimKey) hiddenKeys.add(key[1]);
  }
  for (const k of hiddenKeys) json = json.replace(new RegExp(`\\b${escapeRe(k)}\\b`, 'g'), `restricted${++n}`);
  for (const p of hiddenPages) json = json.replace(new RegExp(`page-${p}\\b`, 'g'), `page-restricted${++n}`);
  for (const [re, label] of leaks) json = json.replace(new RegExp(re.source.replace(/"/g, '\\\\"'), re.flags), label);
  return JSON.parse(json);
}

module.exports = { redactFor, visibleTo, cardsOf, refOf };
