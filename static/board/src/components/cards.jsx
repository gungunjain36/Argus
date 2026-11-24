import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { motion } from 'framer-motion';

const PIN_COLORS = { victim: '#c62828', suspect: '#1e88e5', witness: '#f9a825', evidence: '#43a047', prior: '#8e24aa' };

function Pin({ kind }) {
  return <span className="pin" style={{ '--pin': PIN_COLORS[kind] || '#c62828' }} aria-hidden="true" />;
}

/** Shared wrapper: drop-in animation, tilt, pushpin, focus/dim state, and a hidden handle at the pin. */
function CardShell({ data, className, children, label }) {
  const { node, rot = 0, delay = 0, dimmed, focused, selected, agent } = data;
  return (
    <motion.div
      className={`card ${className} ${dimmed ? 'is-dimmed' : ''} ${focused ? 'is-focused' : ''} ${selected ? 'is-selected' : ''} ${agent ? 'is-agent' : ''}`}
      style={{ '--rot': `${rot}deg` }}
      initial={{ opacity: 0, scale: 1.25, y: -28, rotate: rot * 3 }}
      animate={{ opacity: 1, scale: 1, y: 0, rotate: rot }}
      transition={{ type: 'spring', stiffness: 260, damping: 18, delay }}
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
      <Handle type="target" position={Position.Top} className="pin-handle" isConnectable={false} />
      <Handle type="source" position={Position.Top} className="pin-handle" isConnectable={false} />
      <Pin kind={node.kind} />
      {children}
    </motion.div>
  );
}

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function hue(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export const VictimCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} className="card-victim" label={`The victim: ${n.key}, ${n.title}`}>
      <div className="victim-tag">Exhibit A · The victim</div>
      <div className="victim-key">{n.key}</div>
      <div className="victim-title">{n.title}</div>
      <div className="victim-meta">{n.subtitle}</div>
      {!!n.components?.length && (
        <div className="chips">
          {n.components.map((c) => (
            <span key={c} className="chip">{c}</span>
          ))}
        </div>
      )}
      {data.closed && <div className="mini-stamp">Case closed</div>}
    </CardShell>
  );
});

export const SuspectCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} className="card-polaroid" label={`Suspect: ${n.title}, ${n.subtitle}`}>
      <div className="photo" style={{ '--h': hue(n.id) }}>
        {n.avatar ? <img src={n.avatar} alt="" /> : <span>{initials(n.title)}</span>}
      </div>
      <div className="polaroid-caption">
        <div className="name">{n.title}</div>
        <div className="role">{n.subtitle}</div>
        {typeof n.share === 'number' && (
          <div className="share" title={`${n.share}% of activity on this issue`}>
            <span style={{ width: `${n.share}%` }} />
          </div>
        )}
      </div>
    </CardShell>
  );
});

export const WitnessCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} className={`card-index ${n.done ? 'is-done' : ''}`} label={`Witness: ${n.key}, ${n.title}`}>
      <div className="index-top">
        <span className="index-key">{n.key}</span>
        <span className="index-rel">{n.subtitle}</span>
      </div>
      <div className="index-title">{n.title}</div>
      <div className="lead-hint">{data.followed ? 'lead followed' : 'follow the lead →'}</div>
    </CardShell>
  );
});

const EVIDENCE_ICON = { 'pull request': '⑂', page: '¶', link: '↗' };

export const EvidenceCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} className="card-doc" label={`Evidence (${n.evidenceType}): ${n.title}`}>
      <div className="doc-type">
        <span className="doc-icon" aria-hidden="true">{EVIDENCE_ICON[n.evidenceType] || '↗'}</span>
        {n.evidenceType}
      </div>
      <div className="doc-title">{n.title}</div>
      {n.subtitle && n.subtitle !== n.evidenceType && <div className="doc-meta">{n.subtitle}</div>}
    </CardShell>
  );
});

export const PriorCard = memo(({ data }) => {
  const n = data.node;
  return (
    <CardShell data={data} className="card-folder" label={`Prior case: ${n.key}, ${n.title}`}>
      <div className="folder-tab">Prior · {n.resolved ? `solved ${n.resolved.slice(0, 10)}` : 'on file'}</div>
      <div className="folder-body">
        <div className="folder-key">{n.key}</div>
        <div className="folder-title">{n.title}</div>
        {!!n.sharedComponents?.length && <div className="folder-match">same {n.sharedComponents.join(', ')}</div>}
      </div>
    </CardShell>
  );
});

/** A card Argus used that this viewer isn't allowed to open: it holds its place on the board, nothing more. */
export const RestrictedCard = memo(({ data }) => (
  <CardShell data={data} className="card-doc is-restricted" label="Restricted: you don't have access to this">
    <div className="doc-type">
      <span className="doc-icon" aria-hidden="true">🔒</span>
      restricted
    </div>
    <div className="doc-title">{data.node.title}</div>
    <div className="doc-meta">{data.node.subtitle}</div>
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
