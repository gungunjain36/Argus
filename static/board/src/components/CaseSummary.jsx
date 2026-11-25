import { motion } from 'framer-motion';
import { Icon, Lozenge } from './ui.jsx';

/**
 * The answer first: the top theory, how sure Argus is, and the next step, pinned to the top of the board.
 * With no investigation yet it shows the strongest rule hunch and offers to run Argus.
 */
export default function CaseSummary({ inv, caseData, onShow, onConfirm, onRun, onReplay, onHide, closed }) {
  const top = inv && inv.theories.find((t) => t.status !== 'ruled-out');
  const hunch = !top && caseData.theories[0];
  if (!top && !hunch) return null;

  const evidence = top ? top.evidence.map((e) => e.card) : hunch.focus;
  return (
    <motion.section
      className={`case-summary ${top ? 'is-agent' : 'is-hunch'}`}
      aria-label="Case summary"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
    >
      <div className="summary-head">
        <span className="summary-eyebrow">
          {top ? (
            <>
              <Icon name="sparkle" size={14} /> Argus's verdict
            </>
          ) : (
            <>
              <Icon name="search" size={14} /> Top hunch · from patterns, no AI yet
            </>
          )}
        </span>
        {top && top.status === 'confirmed' && <Lozenge appearance="success" bold>Confirmed</Lozenge>}
        {closed && <Lozenge appearance="success">Case closed</Lozenge>}
        <button className="btn btn-subtle btn-compact btn-icon summary-x" onClick={onHide} aria-label="Hide the summary">
          <Icon name="close" size={14} />
        </button>
      </div>

      <p className="summary-text">{top ? top.text : hunch.text}</p>

      <div className="confidence" aria-label={`Confidence ${(top || hunch).confidence} percent`}>
        <span className="confidence-bar"><span style={{ width: `${(top || hunch).confidence}%` }} /></span>
        <span className="confidence-num">{(top || hunch).confidence}% confidence</span>
      </div>

      {top && inv.nextStep && (
        <p className="summary-next">
          <b>Next step:</b> {inv.nextStep.text}
        </p>
      )}

      <div className="summary-actions">
        <button className="btn btn-primary btn-compact" onClick={() => onShow(top ? top.id : hunch.id, evidence)}>
          Show the evidence
        </button>
        {top && !closed && top.status !== 'confirmed' && (
          <button className="btn btn-default btn-compact" onClick={() => onConfirm(top.id)}>
            <Icon name="check" size={14} /> Confirm
          </button>
        )}
        {top ? (
          <button className="btn btn-subtle btn-compact" onClick={onReplay}>
            <Icon name="play" size={14} /> How Argus got here
          </button>
        ) : (
          !closed && (
            <button className="btn btn-default btn-compact" onClick={onRun}>
              <Icon name="sparkle" size={14} /> Run Argus
            </button>
          )
        )}
      </div>
    </motion.section>
  );
}
