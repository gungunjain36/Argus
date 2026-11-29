'use strict';
// Pure case-building logic: turns raw Jira/Confluence data into an evidence board.
// No Forge imports here, so it runs (and is tested) anywhere.

const DAY = 24 * 60 * 60 * 1000;

const STOPWORDS = new Set(
  ('a an and are as at be been but by can could did do does for from had has have how if in into is it its ' +
    'not of on or our should so than that the their then there these this to too was we were what when where ' +
    'which while who why will with would you your after before during when issue bug error fails failing ' +
    'failed fix broken problem please need needs new add update')
    .split(' ')
);

/** Words worth searching on, most distinctive first. */
function extractKeywords(text, max = 5) {
  const counts = new Map();
  for (const raw of String(text || '').toLowerCase().split(/[^a-z0-9_-]+/)) {
    const w = raw.replace(/^-+|-+$/g, '');
    if (w.length < 3 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

/** Plain text from Atlassian Document Format (or a plain string). */
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem', 'codeBlock'].includes(node.type) ? inner + '\n' : inner;
}

function person(user) {
  if (!user || !user.accountId) return null;
  return {
    accountId: user.accountId,
    name: user.displayName || 'Unknown',
    avatar: (user.avatarUrls && (user.avatarUrls['48x48'] || user.avatarUrls['32x32'])) || null,
  };
}

function issueUrl(siteUrl, key) {
  return siteUrl ? `${siteUrl.replace(/\/$/, '')}/browse/${key}` : null;
}

function isPullRequestUrl(url) {
  return /\/pull-requests?\/\d+|\/pull\/\d+|\/merge_requests\/\d+/.test(url || '');
}

function isConfluenceUrl(url) {
  return /\/wiki\//.test(url || '');
}

/**
 * Builds the evidence board.
 * @param {object} input
 *   issue        - Jira issue JSON (fields + changelog)
 *   remoteLinks  - Jira remote links for the issue
 *   priors       - similar resolved issues (Jira search results)
 *   pages        - related Confluence pages ({id,title,url,lastModified,author})
 *   siteUrl      - e.g. https://acme.atlassian.net
 *   now          - Date.now() override for tests
 */
function buildCase({ issue, remoteLinks = [], priors = [], pages = [], siteUrl = '', now = Date.now() }) {
  const f = issue.fields || {};
  const nodes = [];
  const edges = [];
  const seen = new Set();
  const add = (node, relation) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    nodes.push(node);
    if (node.id !== 'victim') edges.push({ id: `e-${node.id}`, source: 'victim', target: node.id, relation });
  };

  const victim = {
    id: 'victim',
    kind: 'victim',
    key: issue.key,
    title: f.summary || issue.key,
    subtitle: [f.issuetype && f.issuetype.name, f.status && f.status.name, f.priority && f.priority.name]
      .filter(Boolean)
      .join(' · '),
    status: f.status && f.status.name,
    statusCategory: f.status && f.status.statusCategory && f.status.statusCategory.key,
    ...issueLook(f),
    priority: f.priority && f.priority.name,
    assignee: f.assignee
      ? { name: f.assignee.displayName, accountId: f.assignee.accountId, avatar: (f.assignee.avatarUrls || {})['48x48'] || null }
      : null,
    created: f.created,
    updated: f.updated,
    url: issueUrl(siteUrl, issue.key),
    components: (f.components || []).map((c) => c.name),
    labels: f.labels || [],
  };
  add(victim);

  // --- Suspects: people with a hand in this issue -------------------------------------------
  const people = new Map();
  const touch = (user, role, when) => {
    const p = person(user);
    if (!p) return;
    const entry = people.get(p.accountId) || { ...p, roles: new Set(), actions: 0, last: null };
    entry.roles.add(role);
    entry.actions += 1;
    if (when && (!entry.last || when > entry.last)) entry.last = when;
    people.set(p.accountId, entry);
  };
  touch(f.assignee, 'assignee');
  touch(f.reporter, 'reporter', f.created);
  const comments = (f.comment && f.comment.comments) || [];
  for (const c of comments) touch(c.author, 'commenter', c.created);
  const histories = (issue.changelog && issue.changelog.histories) || [];
  for (const h of histories) touch(h.author, 'changed things', h.created);

  // --- Changelog facts the detective cares about --------------------------------------------
  let reassignments = 0;
  let reopened = null;
  for (const h of histories) {
    for (const item of h.items || []) {
      if (item.field === 'assignee') reassignments += 1;
      if (item.field === 'status' && /done|closed|resolved/i.test(item.fromString || '') &&
          !/done|closed|resolved/i.test(item.toString || '')) {
        reopened = { when: h.created, by: h.author && h.author.displayName };
      }
    }
  }

  const ranked = [...people.values()].sort((a, b) => b.actions - a.actions);
  const totalActions = ranked.reduce((s, p) => s + p.actions, 0) || 1;
  for (const p of ranked.slice(0, 6)) {
    add(
      {
        id: `person-${p.accountId}`,
        kind: 'suspect',
        title: p.name,
        subtitle: [...p.roles].join(', '),
        avatar: p.avatar,
        accountId: p.accountId,
        share: Math.round((p.actions / totalActions) * 100),
        last: p.last,
      },
      p.roles.has('assignee') ? 'owns it' : p.roles.has('reporter') ? 'reported it' : 'involved'
    );
  }

  // --- Witnesses: linked issues, parent, subtasks --------------------------------------------
  const witnesses = [];
  for (const link of f.issuelinks || []) {
    const other = link.outwardIssue || link.inwardIssue;
    if (!other) continue;
    const relation = link.outwardIssue ? link.type.outward : link.type.inward;
    witnesses.push({ issue: other, relation });
  }
  if (f.parent) witnesses.push({ issue: f.parent, relation: 'child of' });
  for (const st of f.subtasks || []) witnesses.push({ issue: st, relation: 'subtask' });

  const openBlockers = [];
  for (const w of witnesses.slice(0, 8)) {
    const wf = w.issue.fields || {};
    const done = wf.status && wf.status.statusCategory && wf.status.statusCategory.key === 'done';
    if (/blocked by|depends on/i.test(w.relation) && !done) openBlockers.push(w.issue.key);
    add(
      {
        id: `issue-${w.issue.key}`,
        kind: 'witness',
        key: w.issue.key,
        title: wf.summary || w.issue.key,
        subtitle: [w.relation, wf.status && wf.status.name].filter(Boolean).join(' · '),
        relation: w.relation,
        status: wf.status && wf.status.name,
        statusCategory: wf.status && wf.status.statusCategory && wf.status.statusCategory.key,
        ...issueLook(wf),
        done,
        url: issueUrl(siteUrl, w.issue.key),
      },
      w.relation
    );
  }

  // --- Evidence: remote links (PRs, pages) and related Confluence pages -----------------------
  let hasPaperTrail = false;
  for (const rl of remoteLinks.slice(0, 8)) {
    const obj = rl.object || {};
    const url = obj.url;
    const kind = isPullRequestUrl(url) ? 'pull request' : isConfluenceUrl(url) ? 'page' : 'link';
    if (kind === 'page') hasPaperTrail = true;
    add(
      {
        id: `link-${rl.id}`,
        kind: 'evidence',
        evidenceType: kind,
        title: obj.title || url || 'Linked item',
        subtitle: kind,
        url,
      },
      kind === 'pull request' ? 'changed by' : 'documented in'
    );
  }
  for (const page of pages.slice(0, 5)) {
    hasPaperTrail = true;
    add(
      {
        id: `page-${page.id}`,
        kind: 'evidence',
        evidenceType: 'page',
        title: page.title,
        subtitle: page.lastModified ? `page · edited ${page.lastModified.slice(0, 10)}` : 'page',
        url: page.url,
      },
      'discussed in'
    );
  }

  // --- Priors: similar issues that were already solved ---------------------------------------
  const priorNodes = [];
  for (const p of priors) {
    if (p.key === issue.key) continue;
    const node = priorNode(p, victim, siteUrl);
    priorNodes.push(node);
    if (priorNodes.length <= 4) add(node, 'looks like');
  }

  // --- Detective's notes (rules, no AI needed) ----------------------------------------------
  const notes = [];
  const createdAt = f.created ? Date.parse(f.created) : null;
  const updatedAt = f.updated ? Date.parse(f.updated) : null;

  if (reopened) {
    notes.push({
      id: 'reopened',
      weight: 0.8,
      clue: `Came back from the dead: reopened${reopened.by ? ` by ${reopened.by}` : ''} on ${reopened.when.slice(0, 10)}.`,
      theory: 'The first fix treated a symptom, not the cause.',
      focus: ['victim'],
    });
  }
  if (openBlockers.length) {
    notes.push({
      id: 'blocked',
      weight: 0.9,
      clue: `Held hostage by ${openBlockers.join(', ')}, still unresolved.`,
      theory: `Nothing moves until ${openBlockers[0]} does. Lean on its owner.`,
      focus: openBlockers.map((k) => `issue-${k}`),
    });
  }
  if (reassignments >= 3) {
    notes.push({
      id: 'hot-potato',
      weight: 0.6,
      clue: `Hot potato: reassigned ${reassignments} times.`,
      theory: 'Nobody clearly owns this area. Ownership is the real bug.',
      focus: nodes.filter((n) => n.kind === 'suspect').map((n) => n.id),
    });
  }
  const top = ranked[0];
  if (top && ranked.length >= 2 && top.actions / totalActions >= 0.6) {
    notes.push({
      id: 'lone-expert',
      weight: 0.5,
      clue: `${top.name} has done ${Math.round((top.actions / totalActions) * 100)}% of the work here.`,
      theory: `If ${top.name} is out, this case goes cold. Spread the knowledge.`,
      focus: [`person-${top.accountId}`],
    });
  }
  const recentPrior = priorNodes.find((p) => p.resolved);
  if (recentPrior) {
    notes.push({
      id: 'deja-vu',
      weight: recentPrior.sharedComponents.length ? 0.95 : 0.7,
      clue: `Déjà vu: ${recentPrior.key} looked just like this and was solved on ${recentPrior.resolved.slice(0, 10)}.`,
      theory: `Start with how ${recentPrior.key} was fixed. Check whether that fix still holds.`,
      focus: [recentPrior.id],
    });
  }
  if (!hasPaperTrail) {
    notes.push({
      id: 'no-paper-trail',
      weight: 0.3,
      clue: 'No paper trail: no design page or decision linked anywhere.',
      theory: 'Write down what you learn here, or the next detective starts from zero.',
      focus: ['victim'],
    });
  }
  if (updatedAt && victim.statusCategory !== 'done' && now - updatedAt > 14 * DAY) {
    notes.push({
      id: 'cold',
      weight: 0.4,
      clue: `Gone cold: no movement for ${Math.floor((now - updatedAt) / DAY)} days.`,
      theory: 'Decide: revive it with an owner and a date, or close it honestly.',
      focus: ['victim'],
    });
  }
  if (createdAt && victim.statusCategory !== 'done' && now - createdAt < 2 * DAY) {
    notes.push({
      id: 'fresh',
      weight: 0.2,
      clue: 'Fresh case: opened in the last 48 hours. The trail is still warm.',
      theory: 'Look at what changed right before it was opened.',
      focus: ['victim'],
    });
  }

  notes.sort((a, b) => b.weight - a.weight);
  const theories = notes.slice(0, 3).map((n, i) => ({
    id: `theory-${n.id}`,
    rank: i + 1,
    confidence: Math.round(n.weight * 100),
    text: n.theory,
    because: n.clue,
    focus: n.focus,
  }));

  return {
    caseNumber: issue.key,
    victim,
    nodes,
    edges,
    notes: notes.map(({ id, clue, focus }) => ({ id, clue, focus })),
    theories,
    opening: openingLine(victim, notes, nodes),
    stats: {
      suspects: nodes.filter((n) => n.kind === 'suspect').length,
      witnesses: nodes.filter((n) => n.kind === 'witness').length,
      evidence: nodes.filter((n) => n.kind === 'evidence').length,
      priors: nodes.filter((n) => n.kind === 'prior').length,
    },
  };
}

/** Issue type name and icon, so the board can draw cards the way Jira does. */
function issueLook(fields) {
  const t = (fields && fields.issuetype) || {};
  return { issueType: t.name || null, issueTypeIcon: t.iconUrl || null };
}

/** A card for a similar issue that was already solved. */
function priorNode(p, victim, siteUrl) {
  const pf = p.fields || {};
  const sharedComponents = (pf.components || []).map((c) => c.name).filter((n) => (victim.components || []).includes(n));
  return {
    id: `prior-${p.key}`,
    kind: 'prior',
    key: p.key,
    title: pf.summary || p.key,
    subtitle: [pf.status && pf.status.name, pf.resolutiondate && `solved ${pf.resolutiondate.slice(0, 10)}`]
      .filter(Boolean)
      .join(' · '),
    resolved: pf.resolutiondate || null,
    status: pf.status && pf.status.name,
    statusCategory: (pf.status && pf.status.statusCategory && pf.status.statusCategory.key) || 'done',
    ...issueLook(pf),
    sharedComponents,
    url: issueUrl(siteUrl, p.key),
  };
}

/** The detective's first line when the board opens. */
function openingLine(victim, notes, nodes) {
  const lead = notes[0];
  const count = nodes.length - 1;
  if (!count) return `${victim.key}. No witnesses, no evidence, no suspects. Either it's simple, or someone's hiding something.`;
  if (lead && lead.id === 'deja-vu') return `${victim.key}. I've seen this one before. ${lead.clue}`;
  if (lead && lead.id === 'blocked') return `${victim.key}. Somebody's got this case tied up. ${lead.clue}`;
  if (lead) return `${victim.key}. ${count} leads on the board. First thing that bothers me: ${lead.clue}`;
  return `${victim.key}. ${count} leads on the board. Nothing jumps out yet. Let's pull some threads.`;
}

/** Text the Rovo agent reads: a compact case brief. */
function caseBrief(c) {
  const lines = [
    `CASE ${c.caseNumber}: ${c.victim.title} (${c.victim.subtitle})`,
    '',
    'SUSPECTS (people):',
    ...c.nodes.filter((n) => n.kind === 'suspect').map((n) => `- ${n.title}: ${n.subtitle}, ${n.share}% of activity`),
    '',
    'WITNESSES (related issues):',
    ...c.nodes.filter((n) => n.kind === 'witness').map((n) => `- ${n.key} ${n.title} (${n.subtitle})`),
    '',
    'EVIDENCE (pages, PRs, links):',
    ...c.nodes.filter((n) => n.kind === 'evidence').map((n) => `- [${n.evidenceType}] ${n.title}${n.url ? ` <${n.url}>` : ''}`),
    '',
    'PRIORS (similar solved issues):',
    ...c.nodes.filter((n) => n.kind === 'prior').map((n) => `- ${n.key} ${n.title} (${n.subtitle})`),
    '',
    'CLUES:',
    ...c.notes.map((n) => `- ${n.clue}`),
    '',
    'RULE-BASED THEORIES (confidence):',
    ...c.theories.map((t) => `${t.rank}. ${t.text} (${t.confidence}%) because: ${t.because}`),
  ];
  return lines.join('\n');
}

module.exports = { buildCase, caseBrief, extractKeywords, adfToText, isPullRequestUrl, priorNode, issueUrl };
