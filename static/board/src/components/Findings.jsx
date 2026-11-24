import { AnimatePresence, motion } from 'framer-motion';

const TRIGGER = { reopened: 'after it was reopened', stalled: 'because it went quiet', manual: 'on request' };
const MODE = { agent: null, 'agent+rules': 'partly from rules', rules: 'rules only, no AI model on this site' };

export function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

const NOW_DOING = {
  queued: 'Queued. Starting in a few seconds…',
  opening: 'Opening the case file…',
  thinking: 'Studying the board…',
  reading: 'Deciding what to read next…',
  checking: 'Checking every claim against the evidence…',
};

/** The run in flight, as a checklist that grows step by step. */
function LiveRun({ running }) {
  const steps = (running.steps || []).filter((st) => st.tool !== 'submit_findings');
  const checking = running.phase === 'checking';
  return (
    <div className="live-run" aria-live="polite">
      <div className="live-run-head">
        <span className="live-dot" aria-hidden="true" /> Argus is investigating
        <span className="live-run-count">{steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'}` : ''}</span>
      </div>
      <ol className="live-steps">
        <AnimatePresence initial={false}>
          {steps.map((st) => (
            <motion.li
              key={st.n}
              className={st.error ? 'is-wall' : ''}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <span className="tick" aria-hidden="true">{st.error ? '✕' : '✓'}</span>
              {st.note}
            </motion.li>
          ))}
        </AnimatePresence>
        <li className="is-now">
          <span className="spinner-lamp" aria-hidden="true" />
          {checking ? NOW_DOING.checking : NOW_DOING[running.phase || running.state] || NOW_DOING.reading}
        </li>
      </ol>
      <p className="live-run-hint">Watch the board: Argus lights up each card as it reads it.</p>
    </div>
  );
}

/** What Argus on Watch found: summary, cited theories, next step, and the controls around them. */
export default function Findings({ inv, running, onRun, onFocus, focusId, onMark, pinnedId, onPin, onReplay, replaying, label, closed }) {
  if (!inv) {
    return (
      <section className="findings findings-empty">
        <h2>Argus on Watch</h2>
        {running ? (
          <LiveRun running={running} />
        ) : (
          <>
            <p className="empty">Argus investigates reopened and stalled issues on its own. This one hasn't been investigated yet.</p>
            <button className="btn btn-ink btn-sm" onClick={onRun}>Run Argus on this case</button>
          </>
        )}
      </section>
    );
  }

  const readSteps = inv.steps.filter((s) => s.tool !== 'submit_findings').length;
  return (
    <section className="findings">
      <div className="findings-head">
        <h2>Argus investigated</h2>
        <span className="findings-meta">
          {TRIGGER[inv.trigger] || inv.trigger} · {ago(inv.finishedAt)} · {readSteps} steps
          {MODE[inv.mode] ? ` · ${MODE[inv.mode]}` : ''}
        </span>
      </div>
      {running && <LiveRun running={running} />}
      <p className="findings-summary">{inv.summary}</p>
      {inv.redacted > 0 && (
        <p className="findings-redacted">
          🔒 {inv.redacted} item{inv.redacted === 1 ? '' : 's'} Argus used {inv.redacted === 1 ? 'is' : 'are'} restricted for you, so {inv.redacted === 1 ? 'it is' : 'they are'} hidden here.
        </p>
      )}

      <ol className="theories agent-theories">
        {inv.theories.map((t) => (
          <motion.li
            key={t.id}
            layout
            className={`theory ${pinnedId === t.id ? 'is-pinned' : ''} ${t.status ? `is-${t.status}` : ''}`}
          >
            {t.status && <span className={`verdict-mark mark-${t.status}`}>{t.status === 'confirmed' ? 'Confirmed' : 'Ruled out'}</span>}
            <div className="theory-text">{t.text}</div>
            <div className="confidence" aria-label={`Confidence ${t.confidence} percent`}>
              <span style={{ width: `${t.confidence}%` }} />
              <em>{t.confidence}%</em>
            </div>
            <ul className="evidence-list">
              {t.evidence.map((e, i) => (
                <li key={i}>
                  {e.restricted ? (
                    <span className="ev-chip is-restricted" title="You don't have access to this">🔒 restricted</span>
                  ) : (
                    <button className="ev-chip" onClick={() => onFocus(`${t.id}-${i}`, [e.card])} title="Show on the board">
                      {label(e.card)}
                    </button>
                  )}
                  {e.quote && <q>{e.quote}</q>}
                  {e.quoteRestricted && <q className="is-restricted">quoted from something you can’t open</q>}
                </li>
              ))}
            </ul>
            <div className="theory-actions">
              <button className="link-btn" onClick={() => onFocus(t.id, t.evidence.map((e) => e.card))}>Show me</button>
              {!closed && (
                <>
                  <button className="link-btn" onClick={() => onMark(t.id, t.status === 'confirmed' ? null : 'confirmed')} aria-pressed={t.status === 'confirmed'}>
                    {t.status === 'confirmed' ? 'Undo' : 'Confirm'}
                  </button>
                  <button className="link-btn" onClick={() => onMark(t.id, t.status === 'ruled-out' ? null : 'ruled-out')} aria-pressed={t.status === 'ruled-out'}>
                    {t.status === 'ruled-out' ? 'Undo' : 'Rule out'}
                  </button>
                  <button className="link-btn" onClick={() => onPin(pinnedId === t.id ? null : t.id)} aria-pressed={pinnedId === t.id}>
                    {pinnedId === t.id ? '📌 Pinned' : 'Pin as verdict'}
                  </button>
                </>
              )}
            </div>
          </motion.li>
        ))}
      </ol>

      {inv.nextStep && (
        <div className="next-step">
          <span className="next-label">Next step</span>
          {inv.nextStep.text}
          {inv.nextStep.owner && (
            <button className="ev-chip" onClick={() => onFocus('next-owner', [inv.nextStep.owner])}>
              → {label(inv.nextStep.owner)}
            </button>
          )}
        </div>
      )}

      <div className="findings-actions">
        <button className="link-btn" onClick={onReplay} disabled={replaying}>
          {replaying ? 'Replaying…' : '▶ Replay the trail'}
        </button>
        {!running && !closed && <button className="link-btn" onClick={onRun}>Investigate again</button>}
      </div>
    </section>
  );
}
