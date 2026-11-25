import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { motion } from 'framer-motion';
import { Avatar, Icon, IssueTypeIcon, Lozenge, StatusLozenge, colorFor } from './ui.jsx';

export const KIND_LABEL = {
  victim: 'Exhibit A · The victim',
  suspect: 'Suspect',
  witness: 'Witness',
  evidence: 'Evidence',
  prior: 'Prior case',
  restricted: 'Restricted',
};

/** A pushpin in the card's Atlassian accent color. */
function Pin() {
  return <span className="pin" aria-hidden="true" />;
}

/** A strip of tape, for paper evidence. */
function Tape() {
  return <span className="tape" aria-hidden="true" />;
}

/** Shared wrapper: pinned to the board at a slight tilt, with focus/dim state and hidden handles for the string. */
function CardShell({ data, className, children, label }) {
  const { node, rot = 0, delay = 0, dimmed, focused, selected, agent } = data;
  return (
    <motion.div
      className={`card card-${node.kind} ${className || ''} ${dimmed ? 'is-dimmed' : ''} ${focused ? 'is-focused' : ''} ${selected ? 'is-selected' : ''}`}
      initial={{ opacity: 0, scale: 1.15, y: -18, rotate: rot * 3 }}
      animate={{ opacity: 1, scale: 1, y: 0, rotate: rot }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay }}
      role="button"
      tabIndex={0}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
    >
      <Handle type="target" position={Position.Top} className="card-handle" isConnectable={false} />
      <Handle type="source" position={Position.Top} className="card-handle" isConnectable={false} />
      {node.kind === 'evidence' || node.kind === 'restricted' ? <Tape /> : <Pin />}
      {agent && (
        <span className="found-by" title="Found by Argus while investigating">
          <Icon name="sparkle" size={12} /> Found by Argus
        </span>
      )}
      {children}
    </motion.div>
  );
}

function IssueHead({ node }) {
  return (
    <div className="issue-head">
      <IssueTypeIcon type={node.issueType} iconUrl={node.issueTypeIcon} size={14} />
      <span className="case-key">{node.key}</span>
      <StatusLozenge node={node} />
    </div>
  );
}

/** The case itself: a case file with an evidence label. */
export const VictimCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`The victim: ${n.key}, ${n.title}`}>
      <div className="exhibit">{KIND_LABEL.victim}</div>
      <IssueHead node={n} />
      <div className="card-title is-large">{n.title}</div>
      <div className="card-meta">
        {n.priority && <span>{n.priority} priority</span>}
        {(n.components || []).map((c) => (
          <span key={c} className="tag">{c}</span>
        ))}
      </div>
      {data.closed && <div className="mini-stamp">Case closed</div>}
    </CardShell>
  );
});

/** People: a polaroid. */
export const SuspectCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Suspect: ${n.title}, ${n.subtitle}`}>
      <div className={`photo photo-${colorFor(n.accountId || n.id)}`}>
        <Avatar name={n.title} src={n.avatar} id={n.accountId || n.id} size={64} />
      </div>
      <div className="polaroid-caption">
        <div className="card-title">{n.title}</div>
        <div className="card-sub">{n.subtitle}</div>
        {typeof n.share === 'number' && (
          <div className="share" title={`${n.share}% of the activity on this issue`}>
            <span className="share-bar"><span style={{ width: `${n.share}%` }} /></span>
            <span className="share-num">{n.share}%</span>
          </div>
        )}
      </div>
    </CardShell>
  );
});

/** Related issues: a ruled index card. */
export const WitnessCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Witness: ${n.key}, ${n.title}`}>
      <div className="index-lines">
        <IssueHead node={n} />
        <div className="card-title">{n.title}</div>
        <div className="card-foot">
          <span className="relation">{n.relation || (n.subtitle || '').split(' · ')[0]}</span>
          <span className={`lead-hint ${data.followed ? 'is-done' : ''}`}>{data.followed ? 'lead followed' : 'follow the lead →'}</span>
        </div>
      </div>
    </CardShell>
  );
});

const EVIDENCE_LOOK = {
  'pull request': { icon: 'branch', label: 'Pull request' },
  page: { icon: 'page', label: 'Page' },
  link: { icon: 'link', label: 'Link' },
};

/** Pages, pull requests and links: a sheet of paper with a folded corner. */
export const EvidenceCard = memo(({ data }) => {
  const n = data.node;
  const look = EVIDENCE_LOOK[n.evidenceType] || EVIDENCE_LOOK.link;
  return (
    <CardShell data={data} label={`Evidence (${look.label}): ${n.title}`}>
      <div className="doc-type">
        <Icon name={look.icon} size={14} /> {look.label}
      </div>
      <div className="card-title">{n.title}</div>
      {n.subtitle && n.subtitle !== n.evidenceType && <div className="card-sub">{n.subtitle.replace(/^page · /, '')}</div>}
    </CardShell>
  );
});

/** Similar solved issues: a manila case folder. */
export const PriorCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Prior case: ${n.key}, ${n.title}`}>
      <div className="folder-tab">Prior · {n.resolved ? `solved ${n.resolved.slice(0, 10)}` : 'on file'}</div>
      <div className="folder-body">
        <IssueHead node={{ ...n, status: n.status || 'Done', statusCategory: n.statusCategory || 'done' }} />
        <div className="card-title">{n.title}</div>
        {!!n.sharedComponents?.length && (
          <div className="card-foot"><Lozenge appearance="new">Same {n.sharedComponents.join(', ')}</Lozenge></div>
        )}
      </div>
    </CardShell>
  );
});

/** A card Argus used that this viewer isn't allowed to open: it holds its place on the board, nothing more. */
export const RestrictedCard = memo(({ data }) => (
  <CardShell data={{ ...data, node: { ...data.node, kind: 'restricted' } }} label="Restricted: you don't have access to this">
    <div className="doc-type"><Icon name="lock" size={14} /> Restricted</div>
    <div className="card-title">{data.node.title}</div>
    <div className="card-sub">{data.node.subtitle}</div>
  </CardShell>
));

export const nodeTypes = {
  restricted: RestrictedCard,
  victim: VictimCard,
  suspect: SuspectCard,
  witness: WitnessCard,
  evidence: EvidenceCard,
  prior: PriorCard,
};
