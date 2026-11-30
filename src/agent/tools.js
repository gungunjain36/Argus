'use strict';
// The tools Argus's investigator can use. Each tool reads real Jira/Confluence data, adds what it finds to the
// board, and records every piece of text it showed the model, so the harness can later check that each quote
// the model cites really exists.

const atl = require('../atlassian');
const { adfToText, priorNode, extractKeywords, issueUrl } = require('../evidence');
const { followLead } = require('../cases');
const { parsePrUrl, prText } = require('../pullrequests');

const MAX_OBSERVATION = 3500;

function clip(text, max = MAX_OBSERVATION) {
  const s = String(text || '');
  return s.length > max ? `${s.slice(0, max)}\n[...truncated]` : s;
}

/** Tool definitions in the shape Forge LLMs (and most chat APIs) expect. */
const TOOL_SPECS = [
  {
    name: 'read_issue',
    description:
      'Read the full text of a Jira issue that is on the board: description, every comment (numbered, with author and date) and recent field changes. Use it on the case itself first.',
    parameters: {
      type: 'object',
      properties: { issue_key: { type: 'string', description: 'An issue key that is on the board, e.g. PAY-311' } },
      required: ['issue_key'],
    },
  },
  {
    name: 'follow_lead',
    description:
      'Expand a related issue (a witness or prior card) onto the board: its people, links, pages and its own clues. Use it when a linked issue looks like part of the story.',
    parameters: {
      type: 'object',
      properties: { issue_key: { type: 'string', description: 'Key of a witness or prior card on the board' } },
      required: ['issue_key'],
    },
  },
  {
    name: 'read_page',
    description: 'Read a Confluence page that is on the board (a postmortem, decision record or runbook).',
    parameters: {
      type: 'object',
      properties: { card_id: { type: 'string', description: 'The card id of a page, e.g. page-901' } },
      required: ['card_id'],
    },
  },
  {
    name: 'read_pull_request',
    description:
      'Read a pull request that is on the board (Bitbucket or GitHub): its description, the files it changed with line counts, and the review comments. Use it when a code change could explain the case.',
    parameters: {
      type: 'object',
      properties: { card_id: { type: 'string', description: 'The card id of a pull request, e.g. link-10001' } },
      required: ['card_id'],
    },
  },
  {
    name: 'search_history',
    description:
      'Search this project for already-solved issues matching your own keywords. Found issues are pinned to the board as priors.',
    parameters: {
      type: 'object',
      properties: { keywords: { type: 'array', items: { type: 'string' }, description: '1 to 5 distinctive words' } },
      required: ['keywords'],
    },
  },
  {
    name: 'what_changed',
    description:
      'List work finished in this project recently (newest first), linked to the case or not. Use it to find the change that landed just before the problem started: unlinked changes that line up in time are strong leads.',
    parameters: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'How far back to look, in days (default 21, at most 90).' },
        keywords: { type: 'array', items: { type: 'string' }, description: 'Optional: words to look for in the changes, besides the words of the case itself.' },
      },
      required: [],
    },
  },
  {
    name: 'search_archive',
    description:
      "Search Argus's Cold Case Archive: cases this team already closed, with the verdict a human wrote. This is the team's memory.",
    parameters: {
      type: 'object',
      properties: { keywords: { type: 'array', items: { type: 'string' } } },
      required: [],
    },
  },
  {
    name: 'submit_findings',
    description:
      'Finish the investigation. Every theory must cite evidence: card ids that are on the board, and optionally an exact quote (copied word for word) from text you read with a tool. Uncited or misquoted theories are rejected.',
    parameters: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'One or two short plain sentences (at most 40 words): what most likely happened.' },
        theories: {
          type: 'array',
          description: 'At most 3, most likely first.',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'The theory as a short headline: one sentence, at most 20 words. Details belong in the evidence quotes.' },
              confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
              evidence: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    card: { type: 'string', description: 'A card id on the board' },
                    quote: { type: 'string', description: 'Optional exact quote from text you read' },
                  },
                  required: ['card'],
                },
              },
            },
            required: ['text', 'confidence', 'evidence'],
          },
        },
        next_step: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'One concrete action.' },
            owner_card: { type: 'string', description: 'Optional: the person card id of who should do it' },
          },
          required: ['text'],
        },
      },
      required: ['summary', 'theories', 'next_step'],
    },
  },
];

/**
 * Investigation workspace: the board as it grows, plus everything the model has been shown.
 * deps: { client, store?, listArchive?(): Promise<record[]> }
 */
class Workspace {
  constructor(board, deps) {
    this.board = board;
    this.deps = deps;
    this.addedNodes = [];
    this.addedEdges = [];
    this.notes = [];
    this.readTexts = []; // { card, text } shown to the model, for quote checks
    this.followed = new Set();
  }

  node(id) {
    return this.board.nodes.find((n) => n.id === id) || this.addedNodes.find((n) => n.id === id) || null;
  }

  allNodes() {
    return [...this.board.nodes, ...this.addedNodes];
  }

  cardForKey(key) {
    const k = String(key || '').trim().toUpperCase();
    return this.allNodes().find((n) => n.key === k) || null;
  }

  /** Adds new cards. Someone or something already on the board gets a new string instead of a duplicate card. */
  addNodes(nodes, edges) {
    const fresh = [];
    const identity = (n) => (n.accountId ? `p:${n.accountId}` : n.key ? `k:${n.key}` : n.url ? `u:${n.url}` : `t:${n.kind}:${n.title}`);
    const existing = new Map(this.allNodes().map((n) => [identity(n), n.id]));
    for (const n of nodes) {
      if (this.node(n.id)) continue;
      const same = existing.get(identity(n));
      if (same) {
        const e = edges.find((x) => x.target === n.id);
        if (e && e.source !== same) {
          const id = `${e.source}->${same}`;
          if (!this.addedEdges.some((x) => x.id === id)) this.addedEdges.push({ ...e, id, target: same });
        }
        continue;
      }
      existing.set(identity(n), n.id);
      this.addedNodes.push(n);
      fresh.push(n);
    }
    for (const e of edges) {
      if (fresh.some((n) => n.id === e.target) && !this.addedEdges.some((x) => x.id === e.id)) this.addedEdges.push(e);
    }
    return fresh;
  }

  remember(card, text) {
    this.readTexts.push({ card, text: String(text || '') });
  }

  /** A short listing of the board for the model. */
  boardListing() {
    return this.allNodes()
      .map((n) => {
        const label = n.key ? `${n.key} ${n.title}` : n.title;
        return `- [${n.id}] ${n.kind}${n.evidenceType ? ` (${n.evidenceType})` : ''}: ${label}${n.subtitle ? ` | ${n.subtitle}` : ''}`;
      })
      .join('\n');
  }
}

function issueText(issue) {
  const f = issue.fields || {};
  const lines = [`${issue.key}: ${f.summary || ''}`, `Status: ${(f.status && f.status.name) || '?'}`];
  const desc = adfToText(f.description).trim();
  lines.push('', 'DESCRIPTION:', desc || '(none)');
  const comments = (f.comment && f.comment.comments) || [];
  lines.push('', `COMMENTS (${comments.length}):`);
  comments.slice(-15).forEach((c, i) => {
    const who = (c.author && c.author.displayName) || 'Someone';
    lines.push(`#${i + 1} ${who}, ${String(c.created || '').slice(0, 10)}: ${adfToText(c.body).trim()}`);
  });
  const histories = (issue.changelog && issue.changelog.histories) || [];
  if (histories.length) {
    lines.push('', 'CHANGES:');
    for (const h of histories.slice(-12)) {
      for (const it of h.items || []) {
        lines.push(
          `- ${String(h.created || '').slice(0, 10)} ${(h.author && h.author.displayName) || 'Someone'} changed ${it.field}: ${it.fromString || '(empty)'} -> ${it.toString || '(empty)'}`
        );
      }
    }
  }
  return lines.join('\n');
}

function lastComment(fields) {
  const list = (fields.comment && fields.comment.comments) || [];
  const last = list[list.length - 1];
  return last ? adfToText(last.body).replace(/\s+/g, ' ').trim() : '';
}

const HANDLERS = {
  async read_issue(ws, { issue_key }) {
    const card = ws.cardForKey(issue_key);
    if (!card) return { error: `${issue_key} is not on the board. Only read issues that are on the board.` };
    const issue = await atl.getIssue(ws.deps.client, card.key);
    const text = issueText(issue);
    ws.remember(card.id, text);
    return { text: clip(text), cards: [card.id], note: `Read ${card.key}` };
  },

  async follow_lead(ws, { issue_key }) {
    const card = ws.cardForKey(issue_key);
    if (!card || !['witness', 'prior'].includes(card.kind)) {
      return { error: `${issue_key} is not a witness or prior card on the board.` };
    }
    if (ws.followed.has(card.id)) return { error: `Already followed ${card.key}.` };
    ws.followed.add(card.id);
    const lead = await followLead(ws.deps.client, card.key, card.id);
    const fresh = ws.addNodes(lead.nodes, lead.edges);
    ws.notes.push(...lead.notes.map((n) => ({ ...n, id: `${card.key}-${n.id}`, clue: `${card.key}: ${n.clue}`, focus: [card.id] })));
    const text = [
      `Followed ${card.key}. ${lead.opening}`,
      fresh.length ? 'New cards on the board:' : 'No new cards: everything it points to is already on the board.',
      ...fresh.map((n) => `- [${n.id}] ${n.kind}: ${n.key ? `${n.key} ` : ''}${n.title}${n.subtitle ? ` | ${n.subtitle}` : ''}`),
      ...lead.notes.map((n) => `Clue: ${n.clue}`),
    ].join('\n');
    ws.remember(card.id, text);
    return { text: clip(text), cards: [card.id, ...fresh.map((n) => n.id)], note: `Followed the lead on ${card.key}` };
  },

  async read_page(ws, { card_id }) {
    const card = ws.node(card_id);
    const pageId = card && (/^page-(\d+)$/.exec(card.id) || /\/pages\/(\d+)/.exec(card.url || ''));
    if (!card || card.kind !== 'evidence' || !pageId) return { error: `${card_id} is not a Confluence page card on the board.` };
    const page = await atl.getPageText(ws.deps.client, pageId[1]);
    const text = `${page.title}\n\n${page.text}`;
    ws.remember(card.id, text);
    return { text: clip(text), cards: [card.id], note: `Read "${page.title}"` };
  },

  async read_pull_request(ws, { card_id }) {
    const card = ws.node(card_id);
    if (!card || card.kind !== 'evidence' || !parsePrUrl(card.url)) {
      return { error: `${card_id} is not a Bitbucket or GitHub pull request card on the board.` };
    }
    if (!ws.deps.readPr) return { error: 'Reading pull requests is not available here.' };
    const pr = await ws.deps.readPr(card.url);
    const text = prText(pr);
    ws.remember(card.id, text);
    const t = pr.totals || { files: pr.files.length, added: 0, removed: 0 };
    return {
      text: clip(text),
      cards: [card.id],
      note: `Read PR #${pr.id}: ${t.files} file${t.files === 1 ? '' : 's'} changed, ${pr.comments.length} review comment${pr.comments.length === 1 ? '' : 's'}`,
    };
  },

  async search_history(ws, { keywords }) {
    const words = (Array.isArray(keywords) ? keywords : [keywords]).map((k) => String(k).toLowerCase().trim()).filter(Boolean).slice(0, 5);
    if (!words.length) return { error: 'Give at least one keyword.' };
    const victim = ws.board.victim;
    const projectKey = victim.key.split('-')[0];
    const found = await atl.findPriors(ws.deps.client, { projectKey, issueKey: victim.key, keywords: words });
    const nodes = found.filter((p) => p.key !== victim.key).map((p) => priorNode(p, victim, ws.board.siteUrl));
    const fresh = ws.addNodes(
      nodes,
      nodes.map((n) => ({ id: `e-${n.id}`, source: 'victim', target: n.id, relation: 'looks like' }))
    );
    const text = nodes.length
      ? [`Solved issues matching ${words.join(', ')}:`, ...nodes.map((n) => `- [${n.id}] ${n.key} ${n.title} | ${n.subtitle}`)].join('\n')
      : `No solved issues match ${words.join(', ')}.`;
    ws.remember('victim', text);
    return { text, cards: fresh.map((n) => n.id), note: `Searched history for ${words.join(', ')}` };
  },

  async what_changed(ws, { days, keywords } = {}) {
    const victim = ws.board.victim;
    const projectKey = victim.key.split('-')[0];
    const window = Number(days) > 0 ? Number(days) : 21;
    const words = [...(Array.isArray(keywords) ? keywords : []), ...(ws.board.keywords || [])].map((k) => String(k).toLowerCase().trim()).filter(Boolean);
    const found = await atl.findRecentChanges(ws.deps.client, { projectKey, issueKey: victim.key, days: window, keywords: [...new Set(words)] });
    if (!found.length) {
      ws.remember('victim', `No work was finished in ${projectKey} in the last ${window} days.`);
      return { text: `No work was finished in ${projectKey} in the last ${window} days.`, cards: [], note: 'Checked what changed recently' };
    }
    const nodes = found.map((i) => {
      const f = i.fields || {};
      const when = f.resolutiondate ? f.resolutiondate.slice(0, 10) : null;
      return {
        id: `change-${i.key}`,
        kind: 'witness',
        key: i.key,
        title: f.summary || i.key,
        subtitle: ['changed recently', when && `done ${when}`].filter(Boolean).join(' · '),
        relation: 'changed recently',
        status: f.status && f.status.name,
        statusCategory: 'done',
        issueType: (f.issuetype && f.issuetype.name) || null,
        issueTypeIcon: (f.issuetype && f.issuetype.iconUrl) || null,
        done: true,
        url: issueUrl(ws.board.siteUrl, i.key),
        _what: adfToText(f.description).replace(/\s+/g, ' ').trim().slice(0, 160),
        // What was actually done usually lives in the last comment ("paused the indexer with a flag").
        _did: lastComment(f).slice(0, 200),
        _when: when,
        _related: !!i.related,
      };
    });
    // Cards already on the board under another id keep their place; only new ones are pinned.
    const fresh = ws.addNodes(
      nodes.map(({ _what, _when, _did, _related, ...n }) => n),
      nodes.map((n) => ({ id: `e-${n.id}`, source: 'victim', target: n.id, relation: 'changed recently' }))
    );
    const cardOf = (n) => (fresh.find((x) => x.id === n.id) || ws.cardForKey(n.key) || n).id;
    const text = [
      `Work finished in ${projectKey} in the last ${window} days, newest first:`,
      ...nodes.map((n) => `- [${cardOf(n)}] ${n._related ? '(mentions words from this case) ' : ''}${n.key} ${n.title}${n._when ? ` | done ${n._when}` : ''}${n._what ? ` | ${n._what}` : ''}${n._did ? ` | last comment: ${n._did}` : ''}`),
    ].join('\n');
    ws.remember('victim', text);
    return { text, cards: nodes.map(cardOf), note: `Checked what changed in the last ${window} days` };
  },

  async search_archive(ws, { keywords } = {}) {
    const records = ws.deps.listArchive ? await ws.deps.listArchive() : [];
    const words = new Set(
      [...((Array.isArray(keywords) && keywords) || []), ...(ws.board.keywords || [])].map((k) => String(k).toLowerCase())
    );
    const comps = new Set(ws.board.victim.components || []);
    const scored = records
      .filter((r) => r.key !== ws.board.victim.key)
      .map((r) => {
        const kw = new Set([...(r.keywords || []), ...extractKeywords(`${r.title} ${r.verdict}`, 12)]);
        let score = 0;
        for (const w of words) if (kw.has(w)) score += 1;
        for (const c of r.components || []) if (comps.has(c)) score += 1;
        return { r, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    const lines = scored.length
      ? ['Closed cases with a human verdict:', ...scored.map(({ r }) => `- ${r.key} "${r.title}". Verdict: ${r.verdict}`)]
      : ['No closed case in the archive matches.'];
    // Archived cases that are also on the board can be cited through their card.
    const cards = scored.map(({ r }) => ws.cardForKey(r.key)).filter(Boolean).map((n) => n.id);
    const text = lines.join('\n');
    for (const { r } of scored) {
      const card = ws.cardForKey(r.key);
      ws.remember(card ? card.id : 'victim', `${r.key} verdict: ${r.verdict}`);
    }
    return { text, cards, note: 'Checked the Cold Case Archive' };
  },
};

async function runTool(ws, name, args) {
  const handler = HANDLERS[name];
  if (!handler) return { error: `Unknown tool "${name}".` };
  try {
    return await handler(ws, args || {});
  } catch (e) {
    return { error: `${name} failed: ${e.message}` };
  }
}

module.exports = { TOOL_SPECS, Workspace, runTool, issueText, clip };
