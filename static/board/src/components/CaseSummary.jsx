import { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Icon, Lozenge } from './ui.jsx';

/** How sure Argus is, as a small ring with the number inside. */
function ConfidenceRing({ value, size = 44 }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="confidence-ring" role="img" aria-label={`Confidence ${value} percent`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} />
        <motion.circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 0.9, ease: [0.2, 0, 0, 1], delay: 0.2 }}
        />
      </svg>
      <b>{value}%</b>
    </span>
  );
}

/** The verdict in at most two lines, with the rest one click away when the AI wrote a long one. */
function VerdictText({ text }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <p ref={ref} className={`summary-text ${open ? 'is-open' : ''}`} title={long && !open ? text : undefined}>{text}</p>
      {(long || open) && (
        <button className="summary-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Less' : 'More'}
        </button>
      )}
    </>
  );
}

/**
 * The answer first: the top theory and how sure Argus is, pinned to the top of the board.
 * With no investigation yet it shows the strongest rule hunch and offers to run Argus.
 */
export default function CaseSummary({ inv, caseData, onShow, onConfirm, onRun, onReplay, onHide, closed }) {
  const top = inv && inv.theories.find((t) => t.status !== 'ruled-out');
  const hunch = !top && caseData.theories[0];
  if (!top && !hunch) return null;

  const evidence = top ? top.evidence.map((e) => e.card) : hunch.focus;
  const text = top ? top.text : hunch.text;
  return (
    <motion.section
      className={`case-summary ${top ? 'is-agent' : 'is-hunch'}`}
      aria-label="Case summary"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
    >
      <ConfidenceRing value={(top || hunch).confidence} />

      <div className="summary-body">
        <div className="summary-head">
          <span className="summary-eyebrow">
            {top ? (
              <>
                <Icon name="sparkle" size={14} /> Argus's verdict
              </>
            ) : (
              <>
                <Icon name="search" size={14} /> Top hunch, from patterns
              </>
            )}
          </span>
          {top && top.status === 'confirmed' && <Lozenge appearance="success" bold>Confirmed</Lozenge>}
          {closed && <Lozenge appearance="success">Case closed</Lozenge>}
        </div>
        <VerdictText text={text} />
      </div>

      <div className="summary-actions">
        <button className="btn btn-primary btn-compact" onClick={() => onShow(top ? top.id : hunch.id, evidence)}>
          Show the evidence
        </button>
        {top && !closed && top.status !== 'confirmed' && (
          <button className="btn btn-default btn-compact" onClick={() => onConfirm(top.id)}>
            <Icon name="check" size={14} /> Confirm
          </button>
        )}
        {top && (
          <button className="btn btn-default btn-compact" onClick={onReplay} title="Watch Argus's investigation again, step by step">
            <Icon name="play" size={14} /> Replay
          </button>
        )}
        {!top && !closed && (
          <button className="btn btn-default btn-compact" onClick={onRun}>
            <Icon name="sparkle" size={14} /> Run Argus
          </button>
        )}
      </div>

      <button className="btn btn-subtle btn-compact btn-icon summary-x" onClick={onHide} aria-label="Hide the summary">
        <Icon name="close" size={14} />
      </button>
    </motion.section>
  );
}
