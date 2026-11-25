import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { motion } from 'framer-motion';
import { Avatar, Icon, IssueTypeIcon, StatusLozenge } from './ui.jsx';

export const KIND_LABEL = {
  victim: 'Exhibit A',
  suspect: 'Suspect',
  witness: 'Witness',
  evidence: 'Evidence',
  prior: 'Prior case',
  restricted: 'Restricted',
};

const KIND_ICON = { suspect: null, witness: 'link', evidence: 'page', prior: 'archive', restricted: 'lock' };

/** Shared wrapper: entrance animation, focus/dim state, keyboard access, and the glowing port the string ties to. */
function CardShell({ data, className, children, label, pill }) {
  const { node, delay = 0, dimmed, focused, selected, agent } = data;
  const kind = node.kind;
  return (
    <motion.div
      className={`card card-${kind} ${className || ''} ${dimmed ? 'is-dimmed' : ''} ${focused ? 'is-focused' : ''} ${selected ? 'is-selected' : ''}`}
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26, delay }}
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
      <span className="port" aria-hidden="true" />
      <div className="card-top">
        <span className="kind-pill">
          {KIND_ICON[kind] && <Icon name={KIND_ICON[kind]} size={12} />}
          {pill || KIND_LABEL[kind]}
        </span>
        {agent && (
          <span className="found-by" title="Found by Argus while investigating" aria-label="Found by Argus">
            <Icon name="sparkle" size={12} />
          </span>
        )}
      </div>
      {children}
    </motion.div>
  );
}

function IssueHead({ node }) {
  return (
    <div className="issue-head">
      <IssueTypeIcon type={node.issueType} iconUrl={node.issueTypeIcon} size={16} />
      <span className="case-key">{node.key}</span>
      <StatusLozenge node={node} />
    </div>
  );
}

/** How long the case has been open, in the words Jira uses. */
function openFor(n) {
  if (n.statusCategory === 'done') return 'Resolved';
  const days = n.created ? Math.floor((Date.now() - Date.parse(n.created)) / 86400000) : null;
  if (days == null || Number.isNaN(days)) return null;
  return days < 1 ? 'Opened today' : `Open ${days} day${days === 1 ? '' : 's'}`;
}

/** The case itself: the hero of the board, with who owns it and how long it has been open. */
export const VictimCard = memo(({ data }) => {
  const n = data.node;
  const age = openFor(n);
  return (
    <CardShell data={data} label={`The case: ${n.key}, ${n.title}`}>
      <IssueHead node={n} />
      <div className="card-title is-large">{n.title}</div>
      <div className="hero-meta">
        {n.assignee ? (
          <span className="hero-person">
            <Avatar name={n.assignee.name} src={n.assignee.avatar} id={n.assignee.accountId} size={24} />
            {n.assignee.name}
          </span>
        ) : (
          <span className="hero-person is-empty">Unassigned</span>
        )}
        {age && <span className="hero-chip"><Icon name="clock" size={12} /> {age}</span>}
        {n.priority && <span className="hero-chip">{n.priority}</span>}
      </div>
      {data.closed && <div className="mini-stamp"><Icon name="check" size={12} /> Case closed</div>}
    </CardShell>
  );
});

/** People involved. */
export const SuspectCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Suspect: ${n.title}, ${n.subtitle}`}>
      <div className="person">
        <span className="avatar-ring"><Avatar name={n.title} src={n.avatar} id={n.accountId || n.id} size={40} /></span>
        <div className="person-text">
          <div className="card-title">{n.title}</div>
        </div>
      </div>
    </CardShell>
  );
});

/** Related issues. */
export const WitnessCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Witness: ${n.key}, ${n.title}`}>
      <IssueHead node={n} />
      <div className="card-title">{n.title}</div>
    </CardShell>
  );
});

const EVIDENCE_LOOK = {
  'pull request': { icon: 'branch', label: 'Pull request', tone: 'teal' },
  page: { icon: 'page', label: 'Confluence page', tone: 'blue' },
  link: { icon: 'link', label: 'Link', tone: 'gray' },
};

/** Pages, pull requests and links. */
export const EvidenceCard = memo(({ data }) => {
  const n = data.node;
  const look = EVIDENCE_LOOK[n.evidenceType] || EVIDENCE_LOOK.link;
  return (
    <CardShell data={data} label={`Evidence (${look.label}): ${n.title}`} >
      <div className="doc">
        <span className={`doc-tile tone-${look.tone}`}><Icon name={look.icon} /></span>
        <div className="doc-text">
          <div className="card-title">{n.title}</div>
        </div>
      </div>
    </CardShell>
  );
});

/** Similar issues the team already solved. */
export const PriorCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Prior case: ${n.key}, ${n.title}`} >
      <IssueHead node={{ ...n, status: n.status || 'Done', statusCategory: n.statusCategory || 'done' }} />
      <div className="card-title">{n.title}</div>
    </CardShell>
  );
});

/** A card Argus used that this viewer isn't allowed to open: it holds its place on the board, nothing more. */
export const RestrictedCard = memo(({ data }) => (
  <CardShell data={{ ...data, node: { ...data.node, kind: 'restricted' } }} label="Restricted: you don't have access to this">
    <div className="card-title">{data.node.title}</div>
    <div className="card-sub">{data.node.subtitle}</div>
  </CardShell>
));

/** The labelled frame behind a zone of cards. Purely visual: clicks pass through to the board. */
export const ZoneFrame = memo(({ data }) => (
  <div className={`zone zone-${data.kind}`} aria-hidden="true">
    <div className="zone-head">
      <span className="zone-dot" />
      {data.label}
      <span className="zone-count">{data.count}</span>
    </div>
  </div>
));

export const nodeTypes = {
  zone: ZoneFrame,
  restricted: RestrictedCard,
  victim: VictimCard,
  suspect: SuspectCard,
  witness: WitnessCard,
  evidence: EvidenceCard,
  prior: PriorCard,
};
