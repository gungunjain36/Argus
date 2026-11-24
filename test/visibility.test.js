'use strict';
const test = require('node:test');
const assert = require('node:assert');
const cases = require('../src/cases');
const { investigate, investigationBrief } = require('../src/agent/harness');
const { redactFor, cardsOf } = require('../src/visibility');
const { fakeClient, fakeStore, scriptedLlm, call } = require('./fakes');

/** A viewer's client: answers permission checks with only what this viewer may open. */
function viewer({ issues = [], pages = [] }) {
  const calls = [];
  const respond = (body) => ({ ok: true, status: 200, json: async () => body });
  const handle = async (r, opts = {}) => {
    const url = r.value || String(r);
    calls.push({ url, body: opts.body && JSON.parse(opts.body) });
    if (url.startsWith('/rest/api/3/issue/bulkfetch')) {
      const asked = JSON.parse(opts.body).issueIdsOrKeys;
      return respond({ issues: asked.filter((k) => issues.includes(k)).map((key) => ({ key })) });
    }
    if (url.startsWith('/wiki/api/v2/pages')) {
      const asked = new URLSearchParams(url.split('?')[1]).getAll('id');
      return respond({ results: asked.filter((id) => pages.includes(id)).map((id) => ({ id })) });
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { calls, requestJira: handle, requestConfluence: handle };
}

async function anInvestigation() {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const llm = scriptedLlm([
    call('read_page', { card_id: 'page-901' }),
    call('follow_lead', { issue_key: 'DEV-88' }),
    call('submit_findings', {
      summary: 'Upgrade gateway SDK to v5 (DEV-88) is stuck, and Postmortem: PAY-212 gateway timeouts warned about this.',
      theories: [
        { text: 'DEV-88 is blocking the real fix.', confidence: 'high', evidence: [{ card: 'issue-DEV-88' }] },
        { text: 'The postmortem said to keep the wrapper.', confidence: 'medium', evidence: [{ card: 'page-901', quote: 'never remove the wrapper before SDK v5' }, { card: 'link-1' }] },
      ],
      next_step: { text: 'Chase DEV-88 with its owner.' },
    }),
  ]);
  return { inv: await investigate({ board, llm, deps: { client } }), board };
}

test('an investigation remembers what each card it used points to', async () => {
  const { inv } = await anInvestigation();
  assert.strictEqual(inv.cards['issue-DEV-88'].key, 'DEV-88');
  assert.strictEqual(inv.cards['page-901'].kind, 'evidence');
  assert.ok(cardsOf(inv).has('lead-DEV-88-issue-SEC-14'), 'cards found by following a lead are known too');
});

test('a viewer who can open everything sees the investigation unchanged', async () => {
  const { inv } = await anInvestigation();
  const keys = ['DEV-88', 'SEC-14', 'PAY-212', 'PAY-305'];
  const out = await redactFor(viewer({ issues: keys, pages: ['901', '902', '903'] }), inv, { victimKey: 'PAY-311' });
  assert.strictEqual(out, inv);
});

test('issues and pages a viewer cannot open are redacted everywhere, with no trace of key, title or quote', async () => {
  const { inv, board } = await anInvestigation();
  const out = await redactFor(viewer({ issues: ['PAY-212', 'PAY-305'], pages: ['902'] }), inv, { victimKey: 'PAY-311' });
  assert.ok(out.redacted >= 2);

  const t1 = out.theories[0];
  assert.ok(t1.restricted, 'a theory resting only on hidden evidence is withheld');
  assert.doesNotMatch(t1.text, /DEV-88/);
  const t2 = out.theories[1];
  assert.match(t2.evidence[0].card, /^page-restricted\d+$/, 'the page id is aliased');
  assert.deepStrictEqual(Object.keys(t2.evidence[0]).sort(), ['card', 'restricted'], 'the quote is gone');
  assert.ok(t2.evidence.find((e) => e.card === 'link-1').card, 'visible evidence stays');

  assert.ok(out.addedNodes.length >= 2 && out.addedNodes.every((n) => n.restricted), 'everything found through DEV-88 is hidden, people too');
  assert.ok(out.addedEdges.every((e) => out.addedNodes.some((n) => n.id === e.target) || e.source.startsWith('issue-restricted')), 'strings still connect');

  // Nothing anywhere in what the viewer receives mentions the hidden things.
  const brief = investigationBrief(out, { nodes: board.nodes.filter((n) => !['issue-DEV-88', 'page-901'].includes(n.id)) });
  for (const leak of [/DEV-88/, /SEC-14/, /Upgrade gateway SDK to v5/i, /Postmortem: PAY-212 gateway timeouts/i, /never remove the wrapper/]) {
    assert.doesNotMatch(JSON.stringify(out), leak);
    assert.doesNotMatch(brief, leak);
  }
  assert.match(brief, /redacted/);
});

test('the case itself is never redacted, and a failed permission check hides everything (fail closed)', async () => {
  const { inv } = await anInvestigation();
  const broken = { requestJira: async () => { throw new Error('network'); }, requestConfluence: async () => { throw new Error('network'); } };
  const out = await redactFor(broken, inv, { victimKey: 'PAY-311' });
  assert.ok(out.theories.every((t) => t.evidence.every((e) => e.restricted || e.card === 'link-1')));
  assert.doesNotMatch(JSON.stringify(out), /DEV-88/);
});

test('a run in flight is redacted the same way', async () => {
  const running = {
    state: 'running',
    phase: 'reading',
    steps: [{ n: 1, tool: 'follow_lead', note: 'Followed the lead on DEV-88', cards: ['issue-DEV-88', 'lead-DEV-88-issue-SEC-14'] }],
    addedNodes: [{ id: 'lead-DEV-88-issue-SEC-14', kind: 'witness', key: 'SEC-14', title: 'Vendor security review for SDK v5' }],
    addedEdges: [{ id: 'e1', source: 'issue-DEV-88', target: 'lead-DEV-88-issue-SEC-14', relation: 'is blocked by' }],
  };
  const out = await redactFor(viewer({ issues: [] }), running, { victimKey: 'PAY-311' });
  assert.strictEqual(out.steps[0].note, 'Followed the lead on a restricted issue');
  assert.doesNotMatch(JSON.stringify(out), /SEC-14|DEV-88|Vendor security review/);
});

test('a quote taken from a hidden page is dropped even when cited against a visible card', async () => {
  const client = fakeClient();
  const board = await cases.openCase(client, 'PAY-311', { store: fakeStore() });
  const secret = 'never remove the wrapper before SDK v5';
  const llm = scriptedLlm([
    call('read_page', { card_id: 'page-901' }),
    call('read_issue', { issue_key: 'PAY-311' }),
    call('submit_findings', {
      summary: 'x',
      theories: [
        {
          text: 'A theory.',
          confidence: 'high',
          evidence: [
            { card: 'victim', quote: secret }, // misattributed: really from page 901
            { card: 'victim', quote: 'Started right after PR #482 merged.' }, // really from the case
          ],
        },
      ],
      next_step: { text: 'y' },
    }),
  ]);
  const inv = await investigate({ board, llm, deps: { client } });
  assert.strictEqual(inv.theories[0].evidence[0].from, 'page-901', 'the harness records the true source');
  assert.strictEqual(inv.theories[0].evidence[1].from, 'victim');

  const shown = await redactFor(viewer({ issues: ['PAY-311', 'DEV-88', 'PAY-212', 'PAY-305', 'PAY-190'], pages: [] }), inv, { victimKey: 'PAY-311' });
  assert.ok(!JSON.stringify(shown).includes(secret), 'the hidden page never reaches the viewer');
  assert.deepStrictEqual(shown.theories[0].evidence[0], { card: 'victim', quoteRestricted: true });
  assert.strictEqual(shown.theories[0].evidence[1].quote, 'Started right after PR #482 merged.', 'visible quotes stay');

  const everyone = await redactFor(viewer({ issues: ['PAY-311', 'DEV-88', 'PAY-212', 'PAY-305', 'PAY-190'], pages: ['901', '902'] }), inv, { victimKey: 'PAY-311' });
  assert.strictEqual(everyone.theories[0].evidence[0].quote, secret, 'someone who can open the page still sees it');
});
