import { AnimatePresence, motion } from 'framer-motion';
import Typewriter from './Typewriter.jsx';

/** The right-hand panel: the detective's opening line, clues, ranked theories, and the big buttons. */
export default function Notebook({ caseData, focusId, onFocus, pinnedId, onPin, onAsk, onClose, extraNotes, closed, findings, hasFindings }) {
  const notes = [...(extraNotes || []), ...caseData.notes];
  return (
    <aside className="notebook" aria-label="Detective's notebook">
      <div className="notebook-paper">
        <header className="notebook-head">
          <span className="notebook-label">Detective's notebook</span>
          <span className="notebook-case">Case № {caseData.caseNumber}</span>
        </header>

        <Typewriter key={caseData.opening} className="opening" text={`“${caseData.opening}”`} />

        {findings}

        <section>
          <h2>Clues</h2>
          {notes.length === 0 && <p className="empty">Nothing suspicious yet. Pull a thread on the board.</p>}
          <ul className="clues">
            <AnimatePresence initial={false}>
              {notes.map((n, i) => (
                <motion.li
                  key={n.id + i}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.4 + i * 0.08 }}
                >
                  <button
                    className={`clue ${focusId === n.id ? 'is-active' : ''}`}
                    onClick={() => onFocus(focusId === n.id ? null : n.id, n.focus)}
                    aria-pressed={focusId === n.id}
                  >
                    <span className="clue-mark" aria-hidden="true">⌕</span>
                    {n.clue}
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>

        <section>
          <h2 className="rule-heading">{hasFindings ? 'Rule hunches' : 'Theories'} {hasFindings && <small>from patterns, no AI</small>}</h2>
          {caseData.theories.length === 0 && <p className="empty">No theory yet. Ask the Detective.</p>}
          <ol className="theories">
            {caseData.theories.map((t) => (
              <li key={t.id} className={`theory ${pinnedId === t.id ? 'is-pinned' : ''}`}>
                <div className="theory-text">{t.text}</div>
                <div className="confidence" aria-label={`Confidence ${t.confidence} percent`}>
                  <span style={{ width: `${t.confidence}%` }} />
                  <em>{t.confidence}%</em>
                </div>
                <div className="theory-because">because {t.because.charAt(0).toLowerCase() + t.because.slice(1)}</div>
                <div className="theory-actions">
                  <button className="link-btn" onClick={() => onFocus(t.id, t.focus)}>Show me</button>
                  <button className="link-btn" onClick={() => onPin(pinnedId === t.id ? null : t.id)} aria-pressed={pinnedId === t.id}>
                    {pinnedId === t.id ? '📌 Pinned' : 'Pin as verdict'}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <footer className="notebook-actions">
        <button className="btn btn-ink" onClick={onAsk}>
          <span aria-hidden="true">🕵️</span> Ask the Detective
        </button>
        <button className="btn btn-red" onClick={onClose} disabled={!!closed}>
          {closed ? 'Case closed' : 'Close the case'}
        </button>
      </footer>
    </aside>
  );
}
