import { AnimatePresence, motion } from 'framer-motion';
import Typewriter from './Typewriter.jsx';
import { Icon, Lozenge } from './ui.jsx';

/** The right-hand panel: Argus's findings, the clues, rule-based theories, and the main actions. */
export default function Notebook({ caseData, focusId, onFocus, pinnedId, onPin, onAsk, onClose, extraNotes, closed, findings, hasFindings, onHide }) {
  const notes = [...(extraNotes || []), ...caseData.notes];
  return (
    <aside className="notebook" aria-label="Detective's notebook">
      <div className="notebook-scroll">
        <header className="notebook-head">
          <div className="notebook-label">Detective's notebook</div>
          <span className="notebook-case">Case № {caseData.caseNumber}</span>
          {onHide && (
            <button className="btn btn-subtle btn-compact btn-icon notebook-hide" onClick={onHide} aria-label="Hide the notebook">
              <Icon name="close" size={14} />
            </button>
          )}
        </header>
        {!hasFindings && <Typewriter key={caseData.opening} className="opening" text={`“${caseData.opening}”`} />}

        {findings}

        <details className="panel-section" open={!hasFindings}>
          <summary><h3>Clues <span className="count">{notes.length}</span></h3></summary>
          {notes.length === 0 && <p className="empty">Nothing suspicious yet. Pull a thread on the board.</p>}
          <ul className="clues">
            <AnimatePresence initial={false}>
              {notes.map((n, i) => (
                <motion.li key={n.id + i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.04 }}>
                  <button
                    className={`clue ${focusId === n.id ? 'is-active' : ''}`}
                    onClick={() => onFocus(focusId === n.id ? null : n.id, n.focus)}
                    aria-pressed={focusId === n.id}
                  >
                    <Icon name="search" size={14} className="clue-icon" />
                    <span>{n.clue}</span>
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </details>

        <details className="panel-section" open={!hasFindings}>
          <summary>
            <h3 className="rule-heading">
              {hasFindings ? 'Rule hunches' : 'Theories'} <span className="count">{caseData.theories.length}</span>
              {hasFindings && <Lozenge>From patterns, no AI</Lozenge>}
            </h3>
          </summary>
          {caseData.theories.length === 0 && <p className="empty">No theory yet. Ask the Detective.</p>}
          <ol className="theories">
            {caseData.theories.map((t, i) => (
              <li key={t.id} className={`theory ${pinnedId === t.id ? 'is-pinned' : ''}`}>
                <span className="theory-rank" aria-hidden="true">{i + 1}</span>
                <div className="theory-text">{t.text}</div>
                <div className="confidence" aria-label={`Confidence ${t.confidence} percent`}>
                  <span className="confidence-bar"><span style={{ width: `${t.confidence}%` }} /></span>
                  <span className="confidence-num">{t.confidence}%</span>
                </div>
                <div className="theory-because">Because {t.because.charAt(0).toLowerCase() + t.because.slice(1)}</div>
                <div className="theory-actions">
                  <button className="btn btn-subtle btn-compact" onClick={() => onFocus(t.id, t.focus)}>Show me</button>
                  <button className={`btn btn-subtle btn-compact ${pinnedId === t.id ? 'is-on' : ''}`} onClick={() => onPin(pinnedId === t.id ? null : t.id)} aria-pressed={pinnedId === t.id}>
                    <Icon name="pin" size={14} /> {pinnedId === t.id ? 'Pinned' : 'Pin as verdict'}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </details>
      </div>

      <footer className="notebook-actions">
        <button className="btn btn-default" onClick={onAsk}>
          <Icon name="chat" /> Ask the Detective
        </button>
        <button className="btn btn-danger" onClick={onClose} disabled={!!closed}>
          {closed ? 'Case closed' : 'Close the case'}
        </button>
      </footer>
    </aside>
  );
}
