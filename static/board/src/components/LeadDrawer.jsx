import { useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';

/** The issue a link card hangs off: the lead it was found through (lead-DEV-88-link-7), else the case itself. */
const linkedFrom = (node, caseNumber) => {
  const m = /^lead-([A-Z][A-Z0-9_]+-\d+)-/.exec(node.id || '');
  return m ? m[1] : caseNumber;
};

const isPr = (url) => /bitbucket\.org\/[^/]+\/[^/]+\/pull-requests\/\d+|github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(url || '');

/** The pull request, read: what changed and what reviewers said. */
function PullRequest({ pr }) {
  const t = pr.totals || {};
  return (
    <div className="pr-read">
      <div className="pr-meta">
        <span className={`pr-state pr-${pr.state}`}>{pr.state || 'open'}</span>
        {pr.author && <span>by {pr.author}</span>}
        {pr.from && <span className="pr-branch">{pr.from} → {pr.to}</span>}
      </div>
      <div className="pr-section">
        {t.files} file{t.files === 1 ? '' : 's'} changed <b className="plus">+{t.added}</b> <b className="minus">−{t.removed}</b>
      </div>
      <ul className="pr-files">
        {pr.files.map((f) => (
          <li key={f.path} className={`pr-file is-${f.status}`}>
            <span className="pr-path" title={f.path}>{f.path}</span>
            <span className="plus">+{f.added}</span>
            <span className="minus">−{f.removed}</span>
          </li>
        ))}
      </ul>
      <div className="pr-section">{pr.comments.length ? 'Review comments' : 'No review comments'}</div>
      <ul className="pr-comments">
        {pr.comments.map((c, i) => (
          <li key={i}>
            <b>{c.author}</b>
            {c.path && <span className="pr-where"> on {c.path}{c.line ? `:${c.line}` : ''}</span>}
            <q>{c.text}</q>
          </li>
        ))}
      </ul>
    </div>
  );
}

const KIND_LABEL = {
  victim: 'The victim',
  suspect: 'Suspect',
  witness: 'Witness',
  evidence: 'Evidence',
  prior: 'Prior case',
};

/** Details for the selected card, with what you can do next. */
export default function LeadDrawer({ node, caseNumber, onClose, onFollow, onAsk, onOpen, following, followed }) {
  const canFollow = (node.kind === 'witness' || node.kind === 'prior') && node.key;
  const pr = node.kind === 'evidence' && isPr(node.url);
  const [read, setRead] = useState(null); // { loading } | { pr } | { error }
  const readPr = async () => {
    setRead({ loading: true });
    try {
      setRead(await api.readPullRequest(node.url, linkedFrom(node, caseNumber)));
    } catch (e) {
      setRead({ error: e.message || String(e) });
    }
  };
  return (
    <motion.div
      className={`drawer ${read && read.pr ? 'is-wide' : ''}`}
      role="dialog"
      aria-label={`${KIND_LABEL[node.kind]}: ${node.title}`}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
    >
      <button className="drawer-x" onClick={onClose} aria-label="Close details">×</button>
      <div className="drawer-kind">{KIND_LABEL[node.kind]}</div>
      <div className="drawer-title">
        {node.key && <span className="drawer-key">{node.key}</span>}
        {node.title}
      </div>
      {node.subtitle && <div className="drawer-sub">{node.subtitle}</div>}
      {node.kind === 'suspect' && typeof node.share === 'number' && (
        <div className="drawer-sub">{node.share}% of the activity on this case{node.last ? ` · last seen ${node.last.slice(0, 10)}` : ''}</div>
      )}
      {read && read.pr && <PullRequest pr={read.pr} />}
      {read && read.error && <div className="drawer-sub pr-error">{read.error}</div>}
      <div className="drawer-actions">
        {pr && !(read && read.pr) && (
          <button className="btn btn-red btn-sm" onClick={readPr} disabled={read && read.loading}>
            {read && read.loading ? 'Reading…' : 'Read the PR'}
          </button>
        )}
        {canFollow && (
          <button className="btn btn-red btn-sm" onClick={onFollow} disabled={following || followed}>
            {following ? 'Following…' : followed ? 'Lead followed' : 'Follow the lead'}
          </button>
        )}
        <button className="btn btn-ink btn-sm" onClick={onAsk}>Ask about this</button>
        {node.url && (
          <button className="btn btn-ghost btn-sm" onClick={onOpen}>Open ↗</button>
        )}
      </div>
    </motion.div>
  );
}
