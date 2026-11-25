import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { motion } from 'framer-motion';
import { Avatar, Icon, IssueTypeIcon, Lozenge, StatusLozenge } from './ui.jsx';

export const KIND_LABEL = {
  victim: 'Exhibit A · The case',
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
          <span className="found-by" title="Found by Argus while investigating">
            <Icon name="sparkle" size={12} /> Argus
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

/** The case itself: Exhibit A. */
export const VictimCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`The case: ${n.key}, ${n.title}`}>
      <IssueHead node={n} />
      <div className="card-title is-large">{n.title}</div>
      <div className="card-meta">
        {n.priority && <span className="meta-priority">{n.priority} priority</span>}
        {(n.components || []).map((c) => (
          <span key={c} className="tag">{c}</span>
        ))}
      </div>
      {data.closed && <div className="mini-stamp">Case closed</div>}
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
          <div className="card-sub">{n.subtitle}</div>
        </div>
      </div>
      {typeof n.share === 'number' && (
        <div className="share" title={`${n.share}% of the activity on this issue`}>
          <span className="share-bar"><span style={{ width: `${n.share}%` }} /></span>
          <span className="share-num">{n.share}%</span>
        </div>
      )}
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
      <div className="card-foot">
        <span className="relation">{n.relation || (n.subtitle || '').split(' · ')[0]}</span>
        <span className={`lead-hint ${data.followed ? 'is-done' : ''}`}>{data.followed ? 'Lead followed' : 'Follow the lead →'}</span>
      </div>
    </CardShell>
  );
});

const EVIDENCE_LOOK = {
  'pull request': { icon: 'branch', label: 'Pull request', tone: 'purple' },
  page: { icon: 'page', label: 'Confluence page', tone: 'blue' },
  link: { icon: 'link', label: 'Link', tone: 'gray' },
};

/** Pages, pull requests and links. */
export const EvidenceCard = memo(({ data }) => {
  const n = data.node;
  const look = EVIDENCE_LOOK[n.evidenceType] || EVIDENCE_LOOK.link;
  return (
    <CardShell data={data} label={`Evidence (${look.label}): ${n.title}`} pill={`Evidence · ${look.label}`}>
      <div className="doc">
        <span className={`doc-tile tone-${look.tone}`}><Icon name={look.icon} /></span>
        <div className="doc-text">
          <div className="card-title">{n.title}</div>
          {n.subtitle && n.subtitle !== n.evidenceType && <div className="card-sub">{n.subtitle.replace(/^page · /, '')}</div>}
        </div>
      </div>
    </CardShell>
  );
});

/** Similar issues the team already solved. */
export const PriorCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} label={`Prior case: ${n.key}, ${n.title}`} pill={n.resolved ? `Prior · solved ${n.resolved.slice(0, 10)}` : 'Prior case'}>
      <IssueHead node={{ ...n, status: n.status || 'Done', statusCategory: n.statusCategory || 'done' }} />
      <div className="card-title">{n.title}</div>
      {!!n.sharedComponents?.length && (
        <div className="card-foot"><Lozenge appearance="new">Same {n.sharedComponents.join(', ')}</Lozenge></div>
      )}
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

export const nodeTypes = {
  restricted: RestrictedCard,
  victim: VictimCard,
  suspect: SuspectCard,
  witness: WitnessCard,
  evidence: EvidenceCard,
  prior: PriorCard,
};
