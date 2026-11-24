import { motion } from 'framer-motion';

const KIND_LABEL = {
  victim: 'The victim',
  suspect: 'Suspect',
  witness: 'Witness',
  evidence: 'Evidence',
  prior: 'Prior case',
};

/** Details for the selected card, with what you can do next. */
export default function LeadDrawer({ node, onClose, onFollow, onAsk, onOpen, following, followed }) {
  const canFollow = (node.kind === 'witness' || node.kind === 'prior') && node.key;
  return (
    <motion.div
      className="drawer"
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
      <div className="drawer-actions">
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
