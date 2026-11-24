'use strict';
// Reads pull requests linked from Jira: what changed (diffstat) and what reviewers said (comments).
//
// Forge doesn't let one app call Bitbucket's API from a Jira installation (Bitbucket uses workspace scopes,
// Jira uses site scopes), so Argus reads pull requests over Bitbucket's and GitHub's public REST APIs, declared
// as egress in the manifest. Public repositories need no setup. For private ones, set a read-only token as a
// Forge environment variable: BITBUCKET_TOKEN (a repository or workspace access token) or GITHUB_TOKEN.

const MAX_FILES = 40;
const MAX_COMMENTS = 30;

/** { host, owner, repo, id, url } for a Bitbucket or GitHub pull request URL, else null. */
function parsePrUrl(url) {
  const s = String(url || '');
  let m = /^https?:\/\/(?:www\.)?bitbucket\.org\/([^/]+)\/([^/]+)\/pull-requests\/(\d+)/i.exec(s);
  if (m) return { host: 'bitbucket', owner: m[1], repo: m[2], id: Number(m[3]), url: s };
  m = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/i.exec(s);
  if (m) return { host: 'github', owner: m[1], repo: m[2], id: Number(m[3]), url: s };
  return null;
}

class PrError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function getJson(fetchFn, url, headers) {
  const res = await fetchFn(url, { headers: { Accept: 'application/json', ...headers } });
  if (res.status === 404 || res.status === 403 || res.status === 401) {
    throw new PrError('The pull request is private or no longer exists. Add a read-only token to let Argus read private repositories.', res.status);
  }
  if (!res.ok) throw new PrError(`The code host answered ${res.status}.`, res.status);
  return res.json();
}

async function readBitbucket(fetchFn, ref, env) {
  const base = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/pullrequests/${ref.id}`;
  const headers = env.BITBUCKET_TOKEN ? { Authorization: `Bearer ${env.BITBUCKET_TOKEN}` } : {};
  const pr = await getJson(fetchFn, base, headers);
  const [diffstat, comments] = await Promise.all([
    getJson(fetchFn, `${base}/diffstat?pagelen=${MAX_FILES}`, headers).catch(() => ({ values: [] })),
    getJson(fetchFn, `${base}/comments?pagelen=${MAX_COMMENTS}`, headers).catch(() => ({ values: [] })),
  ]);
  return {
    host: 'bitbucket',
    url: ref.url,
    id: ref.id,
    repo: `${ref.owner}/${ref.repo}`,
    title: pr.title || '',
    state: String(pr.state || '').toLowerCase(),
    author: (pr.author && pr.author.display_name) || null,
    from: pr.source && pr.source.branch && pr.source.branch.name,
    to: pr.destination && pr.destination.branch && pr.destination.branch.name,
    created: pr.created_on || null,
    updated: pr.updated_on || null,
    description: pr.description || (pr.summary && pr.summary.raw) || '',
    files: (diffstat.values || []).map((f) => ({
      path: (f.new && f.new.path) || (f.old && f.old.path) || '?',
      status: f.status || 'modified',
      added: f.lines_added || 0,
      removed: f.lines_removed || 0,
    })),
    comments: (comments.values || [])
      .filter((c) => !c.deleted && c.content && c.content.raw)
      .map((c) => ({
        author: (c.user && c.user.display_name) || 'Someone',
        text: c.content.raw,
        path: c.inline ? c.inline.path : null,
        line: c.inline ? c.inline.to || c.inline.from || null : null,
        at: c.created_on || null,
      })),
  };
}

async function readGithub(fetchFn, ref, env) {
  const base = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
  const headers = { 'User-Agent': 'argus-forge-app', ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}) };
  const pr = await getJson(fetchFn, `${base}/pulls/${ref.id}`, headers);
  const [files, review, discussion] = await Promise.all([
    getJson(fetchFn, `${base}/pulls/${ref.id}/files?per_page=${MAX_FILES}`, headers).catch(() => []),
    getJson(fetchFn, `${base}/pulls/${ref.id}/comments?per_page=${MAX_COMMENTS}`, headers).catch(() => []),
    getJson(fetchFn, `${base}/issues/${ref.id}/comments?per_page=${MAX_COMMENTS}`, headers).catch(() => []),
  ]);
  const comment = (c, inline) => ({
    author: (c.user && c.user.login) || 'Someone',
    text: c.body || '',
    path: inline ? c.path : null,
    line: inline ? c.line || c.original_line || null : null,
    at: c.created_at || null,
  });
  return {
    host: 'github',
    url: ref.url,
    id: ref.id,
    repo: `${ref.owner}/${ref.repo}`,
    title: pr.title || '',
    state: pr.merged_at ? 'merged' : String(pr.state || '').toLowerCase(),
    author: (pr.user && pr.user.login) || null,
    from: pr.head && pr.head.ref,
    to: pr.base && pr.base.ref,
    created: pr.created_at || null,
    updated: pr.updated_at || null,
    description: pr.body || '',
    files: (Array.isArray(files) ? files : []).map((f) => ({
      path: f.filename,
      status: f.status || 'modified',
      added: f.additions || 0,
      removed: f.deletions || 0,
    })),
    comments: [...(Array.isArray(review) ? review : []).map((c) => comment(c, true)), ...(Array.isArray(discussion) ? discussion : []).map((c) => comment(c, false))]
      .filter((c) => c.text.trim())
      .sort((a, b) => String(a.at).localeCompare(String(b.at)))
      .slice(0, MAX_COMMENTS),
  };
}

/**
 * Reads one pull request.
 * @param {string} url      the pull request link from Jira
 * @param {object} opts     { fetch, env } fetch is @forge/api's fetch (or a fake in tests); env holds optional tokens
 */
async function readPullRequest(url, { fetch: fetchFn, env = {} } = {}) {
  const ref = parsePrUrl(url);
  if (!ref) throw new PrError('Argus can read Bitbucket and GitHub pull requests. This link is neither.', 400);
  const pr = ref.host === 'bitbucket' ? await readBitbucket(fetchFn, ref, env) : await readGithub(fetchFn, ref, env);
  pr.totals = pr.files.reduce((t, f) => ({ files: t.files + 1, added: t.added + f.added, removed: t.removed + f.removed }), { files: 0, added: 0, removed: 0 });
  return pr;
}

/** Same link, ignoring a trailing slash, query or fragment. */
function sameLink(a, b) {
  const clean = (u) => String(u || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  return clean(a) !== '' && clean(a) === clean(b);
}

/**
 * Reads a pull request for a person on the board, but only if it is linked from an issue they can open.
 * `client` must act as that person (api.asUser()), so Jira's own permissions decide. With a code-host token set,
 * this is what stops anyone with the app from reading any pull request the token can reach.
 */
async function readLinkedPullRequest(client, issueKey, url, opts) {
  const { getRemoteLinks } = require('./atlassian');
  const key = String(issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) throw new PrError('Say which issue this pull request is linked from.', 400);
  const links = await getRemoteLinks(client, key); // [] when the person can't open the issue
  if (!links.some((l) => l.object && sameLink(l.object.url, url))) {
    throw new PrError(`This pull request isn't linked from ${key}, or you can't open ${key}.`, 403);
  }
  return readPullRequest(url, opts);
}

/** The pull request as text for the agent, with every comment numbered so it can be quoted exactly. */
function prText(pr) {
  const t = pr.totals || { files: pr.files.length, added: 0, removed: 0 };
  const lines = [
    `PR #${pr.id} in ${pr.repo}: ${pr.title}`,
    `State: ${pr.state || '?'}${pr.author ? ` | author: ${pr.author}` : ''}${pr.from ? ` | ${pr.from} -> ${pr.to}` : ''}${pr.updated ? ` | updated ${String(pr.updated).slice(0, 10)}` : ''}`,
    '',
    'DESCRIPTION:',
    pr.description.trim() || '(none)',
    '',
    `FILES CHANGED (${t.files}, +${t.added} -${t.removed}):`,
    ...pr.files.slice(0, 25).map((f) => `- ${f.status} ${f.path} (+${f.added} -${f.removed})`),
    ...(pr.files.length > 25 ? [`- ...and ${pr.files.length - 25} more`] : []),
    '',
    `REVIEW COMMENTS (${pr.comments.length}):`,
    ...(pr.comments.length
      ? pr.comments.map((c, i) => `#${i + 1} ${c.author}${c.path ? ` on ${c.path}${c.line ? `:${c.line}` : ''}` : ''}: ${c.text.trim()}`)
      : ['(none)']),
  ];
  return lines.join('\n');
}

/** A short, safe summary for the board's drawer. */
function prSummary(pr) {
  return {
    host: pr.host,
    repo: pr.repo,
    id: pr.id,
    title: pr.title,
    state: pr.state,
    author: pr.author,
    from: pr.from,
    to: pr.to,
    updated: pr.updated,
    totals: pr.totals,
    files: pr.files.slice(0, 12),
    comments: pr.comments.slice(0, 8).map((c) => ({ ...c, text: c.text.length > 400 ? `${c.text.slice(0, 397)}...` : c.text })),
  };
}

module.exports = { parsePrUrl, readPullRequest, readLinkedPullRequest, sameLink, prText, prSummary, PrError };
