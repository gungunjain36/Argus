import { useState } from 'react';
import { motion } from 'framer-motion';
import * as api from '../api.js';
import { KIND_LABEL } from './cards.jsx';
import { Avatar, Icon, IssueTypeIcon, Lozenge, Spinner, StatusLozenge } from './ui.jsx';

const PR_STATE = { merged: 'success', open: 'inprogress', declined: 'removed', closed: 'removed', superseded: 'default' };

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
        <Lozenge appearance={PR_STATE[pr.state] || 'default'} bold>{pr.state || 'open'}</Lozenge>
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
      initial={{ y: 12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 12, opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
    >
      <button className="btn btn-subtle btn-icon drawer-x" onClick={onClose} aria-label="Close details"><Icon name="close" /></button>
      <div className="eyebrow">{KIND_LABEL[node.kind]}</div>
      <div className="drawer-title">
        {node.kind === 'suspect' && <Avatar name={node.title} src={node.avatar} id={node.accountId || node.id} size={24} />}
        {node.key && <IssueTypeIcon type={node.issueType} iconUrl={node.issueTypeIcon} />}
        {node.key && <span className="drawer-key">{node.key}</span>}
        <span>{node.title}</span>
      </div>
      <div className="drawer-sub">
        {node.key && <StatusLozenge node={node} />}
        {node.subtitle && <span>{node.subtitle.charAt(0).toUpperCase() + node.subtitle.slice(1)}</span>}
      </div>
      {node.kind === 'suspect' && (
        <div className="drawer-note"><Icon name="info" size={14} /> Involved in this issue. Argus looks for what went wrong in the system, never for someone to blame.</div>
      )}
      {node.kind === 'prior' && !!node.sharedComponents?.length && (
        <div className="drawer-sub">Same component as this case: {node.sharedComponents.join(', ')}</div>
      )}
      {node.kind === 'suspect' && typeof node.share === 'number' && (
        <div className="drawer-sub">{node.share}% of the activity on this case{node.last ? ` · last seen ${node.last.slice(0, 10)}` : ''}</div>
      )}
      {read && read.pr && <PullRequest pr={read.pr} />}
      {read && read.error && (
        <div className="section-message tone-warning"><Icon name="warning" /><span>{read.error}</span></div>
      )}
      <div className="drawer-actions">
        {pr && !(read && read.pr) && (
          <button className="btn btn-primary" onClick={readPr} disabled={read && read.loading}>
            {read && read.loading ? <><Spinner size={14} /> Reading…</> : <><Icon name="branch" /> Read the PR</>}
          </button>
        )}
        {canFollow && (
          <button className="btn btn-primary" onClick={onFollow} disabled={following || followed}>
            {following ? <><Spinner size={14} /> Following…</> : followed ? 'Lead followed' : 'Follow the lead'}
          </button>
        )}
        <button className="btn btn-default" onClick={onAsk}><Icon name="chat" /> Ask about this</button>
        {node.url && (
          <button className="btn btn-subtle" onClick={onOpen}>Open <Icon name="external" /></button>
        )}
      </div>
    </motion.div>
  );
}
